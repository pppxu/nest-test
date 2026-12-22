import { HttpStatus, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ERROR_CODES, ROLE_PERMISSIONS, type Permission, type UserRole } from '@admin-lab/shared';
import * as bcrypt from 'bcryptjs';
import type { Request } from 'express';
import type { User as UserRow } from '../generated/prisma/client';
import { ApiException } from '../common/api-exception';
import { AuditService } from '../audit/audit.service';
import type { AuditActor } from '../audit/audit.model';
import { PrismaService } from '../prisma/prisma.service';
import type { PublicUser } from '../users/user.model';
import { UsersService } from '../users/users.service';
import { AUTH_SESSION_MAX_AGE_MS, REFRESH_COOKIE_NAME } from './auth.constants';
import { hashRefreshToken, newRefreshToken, readAccessToken, readCookie } from './auth.tokens';
import { isJwtPayload, type JwtPayload } from './jwt-payload';
import { LoginDto } from './login.dto';
import { UpdateProfileDto } from './update-profile.dto';
import { ChangePasswordDto } from './change-password.dto';
import type { LoginSessionDto } from '../contracts/api.dto';

export interface CurrentUser extends PublicUser {
  permissions: Permission[];
}

// 凭据仅在服务与控制器之间传递，控制器响应必须只返回 { user }。
interface SessionResult {
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
  user: CurrentUser;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async login(dto: LoginDto): Promise<SessionResult> {
    const user = await this.usersService.findByUsername(dto.username);
    if (!user || !bcrypt.compareSync(dto.password, user.passwordHash)) {
      throw new ApiException(ERROR_CODES.INVALID_CREDENTIALS, '用户名或密码错误', HttpStatus.UNAUTHORIZED);
    }
    const expiresAt = new Date(Date.now() + AUTH_SESSION_MAX_AGE_MS);
    const refreshToken = newRefreshToken();
    const result = await this.prisma.$transaction(async (tx) => {
      // 条件写先取得锁并确认密码未变，不能在改密撤销之后凭旧校验创建新会话。
      const confirmed = await tx.user.updateMany({
        where: { id: user.id, passwordHash: user.passwordHash },
        data: { passwordHash: user.passwordHash },
      });
      if (confirmed.count !== 1) return null;
      const currentUser = await tx.user.findUniqueOrThrow({ where: { id: user.id } });
      const session = await tx.authSession.create({
        data: {
          userId: user.id,
          expiresAt,
          refreshTokens: { create: { hash: hashRefreshToken(refreshToken), expiresAt } },
        },
      });
      return { session, user: currentUser };
    });
    if (!result) {
      throw new ApiException(ERROR_CODES.INVALID_CREDENTIALS, '用户名或密码错误', HttpStatus.UNAUTHORIZED);
    }
    return this.sessionResult(result.user, result.session.id, refreshToken, expiresAt);
  }

  async refresh(token: string | undefined): Promise<SessionResult> {
    if (!token) throw this.invalidRefresh();
    const hash = hashRefreshToken(token);
    const result = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      // 先条件更新获得写锁，SQLite 并发刷新不会在读后升级锁时竞争。
      const consumed = await tx.refreshToken.updateMany({
        where: {
          hash,
          usedAt: null,
          expiresAt: { gt: now },
          session: { revokedAt: null, expiresAt: { gt: now } },
        },
        data: { usedAt: now },
      });
      const old = await tx.refreshToken.findUnique({
        where: { hash },
        include: { session: { include: { user: true } } },
      });
      if (!old || consumed.count !== 1) {
        if (old?.usedAt) {
          // 重放必须提交撤销：这里返回失败标记，不能 throw 使事务回滚。
          await tx.authSession.updateMany({
            where: { id: old.sessionId, revokedAt: null },
            data: { revokedAt: now },
          });
        }
        return null;
      }
      const refreshToken = newRefreshToken();
      await tx.refreshToken.create({
        data: { hash: hashRefreshToken(refreshToken), sessionId: old.sessionId, expiresAt: old.session.expiresAt },
      });
      return { user: old.session.user, sessionId: old.sessionId, refreshToken, expiresAt: old.session.expiresAt };
    });
    if (!result) throw this.invalidRefresh();
    return this.sessionResult(result.user, result.sessionId, result.refreshToken, result.expiresAt);
  }

  async logout(request: Request): Promise<void> {
    const access = readAccessToken(request);
    let sessionId: string | undefined;
    let userId: number | undefined;
    if (access) {
      let payload: unknown;
      try {
        // 过期但验签有效的 access 也可登出；绝不使用未经验签的 decode。
        payload = await this.jwtService.verifyAsync(access, { ignoreExpiration: true });
      } catch {
        // 无效 access 不妨碍用 refresh 定位会话，也不影响幂等登出。
      }
      if (isJwtPayload(payload)) {
        sessionId = payload.sessionId;
        userId = payload.sub;
      }
    }
    if (!sessionId) {
      const refresh = readCookie(request.headers.cookie, REFRESH_COOKIE_NAME);
      if (refresh) {
        const token = await this.prisma.refreshToken.findUnique({ where: { hash: hashRefreshToken(refresh) } });
        sessionId = token?.sessionId;
      }
    }
    if (sessionId) {
      await this.prisma.authSession.updateMany({
        where: { id: sessionId, ...(userId !== undefined ? { userId } : {}), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  }

  async getProfile(userId: number): Promise<CurrentUser> {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new ApiException(ERROR_CODES.TOKEN_INVALID, '登录已过期，请重新登录', HttpStatus.UNAUTHORIZED);
    }
    return this.toCurrent(user);
  }

  async updateProfile(actor: AuditActor, dto: UpdateProfileDto): Promise<CurrentUser> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.user.findUnique({ where: { id: actor.id } });
      if (!current) throw this.invalidToken();
      // 明确挑选唯一可修改字段，不把请求的 id、角色或用户名交给数据库。
      const updated = await tx.user.updateMany({ where: { id: actor.id }, data: { name: dto.name } });
      if (updated.count !== 1) throw this.invalidToken();
      const next = await tx.user.findUniqueOrThrow({ where: { id: actor.id } });
      // 姓名未变化时不产生审计记录；只记录修改前后值，不包含其他字段
      if (current.name !== next.name) {
        await this.audit.record(tx, {
          actor: { id: next.id, username: next.username },
          action: 'profile.update',
          targetType: 'user',
          targetId: String(next.id),
          targetLabel: next.username,
          changes: [{ field: 'name', before: current.name, after: next.name }],
        });
      }
      return this.toCurrent(next);
    });
  }

  async changePassword(actor: AuditActor, sessionId: string, dto: ChangePasswordDto): Promise<void> {
    const user = await this.usersService.findById(actor.id);
    if (!user) throw this.invalidToken();
    if (!bcrypt.compareSync(dto.currentPassword, user.passwordHash)) throw this.invalidCurrentPassword();
    const passwordHash = bcrypt.hashSync(dto.newPassword, 10);
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      // 首条语句条件写取得锁：旧 hash 与当前会话必须同时有效，不能凭旧校验覆盖并发改密。
      const updated = await tx.user.updateMany({
        where: {
          id: actor.id,
          passwordHash: user.passwordHash,
          sessions: { some: { id: sessionId, revokedAt: null, expiresAt: { gt: now } } },
        },
        data: { passwordHash },
      });
      if (updated.count !== 1) {
        const active = await tx.authSession.findFirst({
          where: { id: sessionId, userId: actor.id, revokedAt: null, expiresAt: { gt: new Date() } },
          select: { id: true },
        });
        if (!active) throw this.invalidToken();
        throw this.invalidCurrentPassword();
      }
      // 包括当前会话；任何异常都必须回滚密码和已执行的撤销，控制器仅在提交后清 Cookie。
      await tx.authSession.updateMany({ where: { userId: actor.id, revokedAt: null }, data: { revokedAt: now } });
      // 审计与改密同事务：失败时密码和会话撤销一起回滚；绝不记录密码或哈希
      await this.audit.record(tx, {
        actor: { id: user.id, username: user.username },
        action: 'password.change',
        targetType: 'user',
        targetId: String(user.id),
        targetLabel: user.username,
        changes: [{ field: 'password', changed: true }],
      });
    });
  }

  async getSessions(userId: number, sessionId: string): Promise<LoginSessionDto[]> {
    const sessions = await this.prisma.authSession.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: { id: true, createdAt: true, expiresAt: true },
    });
    return sessions.map((session) => ({ ...session, current: session.id === sessionId }));
  }

  async revokeOtherSessions(actor: AuditActor, sessionId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      // 无实际字段变化的条件写确认当前会话并先取得锁，失效会话不能继续撤销其他会话。
      const confirmed = await tx.authSession.updateMany({
        where: { id: sessionId, userId: actor.id, revokedAt: null, expiresAt: { gt: now } },
        data: { revokedAt: null },
      });
      if (confirmed.count !== 1) throw this.invalidToken();
      const revoked = await tx.authSession.updateMany({
        where: { userId: actor.id, id: { not: sessionId }, revokedAt: null },
        data: { revokedAt: now },
      });
      // 只在实际撤销了其他会话时留痕，重复调用（无其他会话）不产生噪声
      if (revoked.count > 0) {
        await this.audit.record(tx, {
          actor,
          action: 'session.revoke_others',
          targetType: 'session',
          targetId: null,
          targetLabel: '其他登录会话',
          changes: [{ field: 'revokedOtherSessions', after: String(revoked.count) }],
        });
      }
    });
  }

  private invalidCurrentPassword(): ApiException {
    return new ApiException(ERROR_CODES.CURRENT_PASSWORD_INVALID, '原密码不正确', HttpStatus.BAD_REQUEST);
  }

  private invalidToken(): ApiException {
    return new ApiException(ERROR_CODES.TOKEN_INVALID, '登录已过期，请重新登录', HttpStatus.UNAUTHORIZED);
  }

  private toCurrent(user: UserRow): CurrentUser {
    const role = user.role as UserRole;
    return {
      id: user.id,
      username: user.username,
      name: user.name,
      role,
      createdAt: user.createdAt,
      permissions: [...(ROLE_PERMISSIONS[role] ?? [])],
    };
  }

  private async sessionResult(user: UserRow, sessionId: string, refreshToken: string, expiresAt: Date): Promise<SessionResult> {
    const payload: JwtPayload = { sub: user.id, sessionId };
    return { accessToken: await this.jwtService.signAsync(payload), refreshToken, expiresAt, user: this.toCurrent(user) };
  }

  private invalidRefresh(): ApiException {
    return new ApiException(ERROR_CODES.REFRESH_TOKEN_INVALID, '刷新凭据无效，请重新登录', HttpStatus.UNAUTHORIZED);
  }
}

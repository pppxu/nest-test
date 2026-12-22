import { Injectable } from '@nestjs/common';
import { HttpStatus } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import type {
  Prisma,
  User as UserRow,
} from '../generated/prisma/client';
import { ApiException } from '../common/api-exception';
import { ERROR_CODES } from '@admin-lab/shared';
import { AuditService } from '../audit/audit.service';
import type { AuditActor, AuditChange } from '../audit/audit.model';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { ListUsersQueryDto } from './dto/list-users-query.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import {
  PaginatedUsers,
  PublicUser,
  User,
  UserRole,
  UserStats,
} from './user.model';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // SQLite 没有枚举类型，role 在库里是 string，这里收口为 UserRole
  private fromRow(row: UserRow): User {
    return { ...row, role: row.role as UserRole };
  }

  toPublic(user: User): PublicUser {
    const { passwordHash, ...rest } = user;
    return rest;
  }

  async findAll(query: ListUsersQueryDto): Promise<PaginatedUsers> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;
    const keyword = query.search?.trim();

    const where: Prisma.UserWhereInput = {
      ...(query.role ? { role: query.role } : {}),
      ...(keyword
        ? {
            OR: [
              { username: { contains: keyword } },
              { name: { contains: keyword } },
            ],
          }
        : {}),
    };

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: { id: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      items: users.map((user) => this.toPublic(this.fromRow(user))),
      total,
      page,
      pageSize,
    };
  }

  // 仪表盘用：一次 groupBy 拿到各角色数量，替代前端多次分页查询
  async stats(): Promise<UserStats> {
    const groups = await this.prisma.user.groupBy({
      by: ['role'],
      _count: { _all: true },
    });
    const result: UserStats = { total: 0, admin: 0, editor: 0, viewer: 0 };
    for (const group of groups) {
      const count = group._count._all;
      result.total += count;
      if (group.role === 'admin' || group.role === 'editor' || group.role === 'viewer') {
        result[group.role] = count;
      }
    }
    return result;
  }

  async findByUsername(username: string): Promise<User | null> {
    const user = await this.prisma.user.findUnique({ where: { username } });
    return user ? this.fromRow(user) : null;
  }

  async findById(id: number): Promise<User | null> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    return user ? this.fromRow(user) : null;
  }

  async create(actor: AuditActor, dto: CreateUserDto): Promise<PublicUser> {
    if (await this.findByUsername(dto.username)) {
      throw new ApiException(
        ERROR_CODES.USERNAME_TAKEN,
        '用户名已存在',
        HttpStatus.CONFLICT,
      );
    }
    const passwordHash = bcrypt.hashSync(dto.password, 10);
    // 创建用户与审计记录同事务提交，避免业务成功却没有留痕
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          username: dto.username,
          name: dto.name,
          role: dto.role ?? 'viewer',
          passwordHash,
        },
      });
      await this.audit.record(tx, {
        actor,
        action: 'user.create',
        targetType: 'user',
        targetId: String(created.id),
        targetLabel: created.username,
        changes: [
          { field: 'username', after: created.username },
          { field: 'name', after: created.name },
          { field: 'role', after: created.role },
          // 仅标记设置了密码，不记录明文或哈希
          { field: 'password', changed: true },
        ],
      });
      return created;
    });
    return this.toPublic(this.fromRow(user));
  }

  async update(actor: AuditActor, id: number, dto: UpdateUserDto): Promise<PublicUser> {
    const passwordHash = dto.password ? bcrypt.hashSync(dto.password, 10) : undefined;
    const updated = await this.prisma.$transaction(async (tx) => {
      // 事务内读取旧值，审计记录的 before 与实际写入基于同一份数据
      const user = await tx.user.findUnique({ where: { id } });
      if (!user) {
        throw new ApiException(
          ERROR_CODES.USER_NOT_FOUND,
          '用户不存在',
          HttpStatus.NOT_FOUND,
        );
      }
      if (dto.role && user.username === 'admin' && dto.role !== 'admin') {
        throw new ApiException(
          ERROR_CODES.ADMIN_PROTECTED,
          '内置管理员不可修改角色',
          HttpStatus.BAD_REQUEST,
        );
      }
      const changes: AuditChange[] = [];
      if (dto.name !== undefined && dto.name !== user.name) {
        changes.push({ field: 'name', before: user.name, after: dto.name });
      }
      if (dto.role !== undefined && dto.role !== user.role) {
        changes.push({ field: 'role', before: user.role, after: dto.role });
      }
      if (passwordHash) {
        changes.push({ field: 'password', changed: true });
      }
      const data: Prisma.UserUpdateInput = {};
      if (dto.name !== undefined) {
        data.name = dto.name;
      }
      if (dto.role !== undefined) {
        data.role = dto.role;
      }
      if (passwordHash) {
        data.passwordHash = passwordHash;
      }
      const updatedUser = await tx.user.update({ where: { id }, data });
      // 密码变化与所有会话撤销必须同事务提交，不能留下可继续刷新的旧凭据。
      if (passwordHash) {
        await tx.authSession.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      // 没有任何实际字段变化时不写审计，避免无意义记录
      if (changes.length > 0) {
        await this.audit.record(tx, {
          actor,
          action: 'user.update',
          targetType: 'user',
          targetId: String(id),
          targetLabel: user.username,
          changes,
        });
      }
      return updatedUser;
    });
    return this.toPublic(this.fromRow(updated));
  }

  async remove(actor: AuditActor, id: number): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id } });
      if (!user) {
        throw new ApiException(
          ERROR_CODES.USER_NOT_FOUND,
          '用户不存在',
          HttpStatus.NOT_FOUND,
        );
      }
      if (user.username === 'admin') {
        throw new ApiException(
          ERROR_CODES.ADMIN_PROTECTED,
          '内置管理员不可删除',
          HttpStatus.BAD_REQUEST,
        );
      }
      await tx.user.delete({ where: { id } });
      // 审计不建外键，用户删除后仍保留删除前快照（不含密码哈希）
      await this.audit.record(tx, {
        actor,
        action: 'user.delete',
        targetType: 'user',
        targetId: String(user.id),
        targetLabel: user.username,
        changes: [
          { field: 'username', before: user.username },
          { field: 'name', before: user.name },
          { field: 'role', before: user.role },
        ],
      });
    });
  }
}

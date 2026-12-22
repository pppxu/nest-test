import { ExecutionContext, INestApplication, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from '../src/auth/permissions.guard';
import { JwtAuthGuard, type AuthenticatedRequest } from '../src/auth/jwt-auth.guard';
import * as bcrypt from 'bcryptjs';
import { PERMISSIONS_KEY } from '../src/auth/permissions.decorator';
import { UsersController } from '../src/users/users.controller';
import { UsersService } from '../src/users/users.service';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import * as fc from 'fast-check';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash } from 'node:crypto';
import {
  AUDIT_ACTIONS, AUDIT_TARGET_TYPES, AUTH_COOKIE_NAME, REFRESH_COOKIE_NAME, PERMISSIONS, ROLE_PERMISSIONS,
  USER_ROLES, type UserRole,
} from '@admin-lab/shared';
import { AuditController } from '../src/audit/audit.controller';
import { ProductsController } from '../src/inventory/products.controller';
import { StockController } from '../src/inventory/stock.controller';
import { StockOrdersController } from '../src/inventory/stock-orders.controller';
import { WarehousesController } from '../src/inventory/warehouses.controller';
import type { JwtPayload } from '../src/auth/jwt-payload';
import { AppModule } from '../src/app.module';
import { ApiExceptionFilter } from '../src/common/api-exception.filter';
import { PrismaService } from '../src/prisma/prisma.service';
import type { PaginatedUsers } from '../src/users/user.model';
import { setupOpenApi } from '../src/openapi';

describe('Admin Lab API (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminCookie: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    // 与 main.ts 保持一致：全局校验 + 统一错误过滤器
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useGlobalFilters(new ApiExceptionFilter());
    setupOpenApi(app);
    await app.init();
    prisma = app.get(PrismaService);

    app.get(ConfigService).set('APP_ENV', 'development');
    app.get(ConfigService).set('WEB_ORIGIN', 'http://localhost:3000');
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    // 会话真实撤销后不能跨用例复用 Cookie；每例清理会话并重新登录。
    await prisma.authSession.deleteMany();
    // 库存模块按外键依赖顺序清空，保证每例数据隔离
    await prisma.stockLedger.deleteMany();
    await prisma.stockOrderLine.deleteMany();
    await prisma.stockOrder.deleteMany();
    await prisma.stock.deleteMany();
    await prisma.product.deleteMany();
    await prisma.warehouse.deleteMany();
    // 审计只追加，测试库每例清空以便精确断言数量与顺序
    await prisma.auditLog.deleteMany();
    // 清理每个用例创建的测试用户，保证种子数据只有 admin/editor/viewer
    await prisma.user.deleteMany({
      where: { username: { startsWith: 'test_' } },
    });
    const res = await login('admin', 'admin123').expect(200);
    adminCookie = cookies(res)[AUTH_COOKIE_NAME];
  });

  function login(username: string, password: string) {
    return request(app.getHttpServer())
      .post('/auth/login')
      .send({ username, password });
  }

  function cookies(res: request.Response): Record<string, string> {
    return Object.fromEntries((res.headers['set-cookie'] as unknown as string[]).map((cookie) => {
      const pair = cookie.split(';')[0];
      return [pair.slice(0, pair.indexOf('=')), pair];
    }));
  }

  function refresh(cookie: string) {
    return request(app.getHttpServer()).post('/auth/refresh').set('Cookie', cookie);
  }

  function profile(cookie: string) {
    return request(app.getHttpServer()).get('/auth/profile').set('Cookie', cookie);
  }

  function hashCookie(cookie: string): string {
    return createHash('sha256').update(cookie.slice(cookie.indexOf('=') + 1)).digest('hex');
  }

  async function createTestUser(username: string, role: UserRole = 'viewer') {
    const res = await request(app.getHttpServer()).post('/users').set('Cookie', adminCookie)
      .send({ username, name: '测试鉴权用户', password: 'test123', role }).expect(201);
    return res.body as { id: number; username: string };
  }

  async function getAdminId(): Promise<number> {
    const res = await request(app.getHttpServer())
      .get('/users?search=admin')
      .set('Cookie', adminCookie);
    const admin = res.body.items.find(
      (user: { username: string }) => user.username === 'admin',
    );
    return admin.id;
  }

  describe('认证', () => {
    it('登录成功返回 200、不含 token，且设置 HttpOnly Cookie', async () => {
      const res = await login('admin', 'admin123');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        user: expect.objectContaining({ username: 'admin', role: 'admin' }),
      });
      expect(res.body).not.toHaveProperty('accessToken');

      const setCookie = res.headers['set-cookie'] as unknown as string[];
      expect(setCookie[0]).toContain('admin_lab_token=');
      expect(setCookie[0]).toContain('HttpOnly');
      expect(setCookie[0]).toContain('SameSite=Lax');
    });

    it('密码错误返回 401 INVALID_CREDENTIALS', async () => {
      const res = await login('admin', 'wrong-password');
      expect(res.status).toBe(401);
      expect(res.body).toEqual({
        code: 'INVALID_CREDENTIALS',
        message: '用户名或密码错误',
        statusCode: 401,
      });
    });

    it('未带 Cookie 访问受保护接口返回 401 AUTH_REQUIRED', async () => {
      const res = await request(app.getHttpServer()).get('/users');
      expect(res.status).toBe(401);
      expect(res.body).toEqual({
        code: 'AUTH_REQUIRED',
        message: '未登录',
        statusCode: 401,
      });
    });

    it('非法 Token 返回 401 TOKEN_INVALID', async () => {
      const res = await request(app.getHttpServer())
        .get('/users')
        .set('Authorization', 'Bearer bad.token.here');
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('TOKEN_INVALID');
    });

    it('登出返回 204 并清除 Cookie', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/logout')
        .set('Cookie', adminCookie);
      expect(res.status).toBe(204);
      const setCookie = res.headers['set-cookie'] as unknown as string[];
      expect(setCookie[0]).toContain('Expires=Thu, 01 Jan 1970');
    });
  });

  describe('会话、刷新与实时身份', () => {
    it('双 Cookie、15 分钟 JWT、7 天绝对会话；响应与数据库不泄露原始凭据', async () => {
      const start = Date.now();
      const res = await login('admin', 'admin123').expect(200);
      const pairs = cookies(res);
      const headers = res.headers['set-cookie'] as unknown as string[];
      expect(headers).toHaveLength(2);
      for (const header of headers) {
        expect(header).toContain('HttpOnly');
        expect(header).toContain('Path=/');
        expect(header).toContain('SameSite=Lax');
        expect(header).not.toContain('Secure');
      }
      expect(headers[0]).toContain('Max-Age=900');
      const rawRefresh = pairs[REFRESH_COOKIE_NAME].split('=')[1];
      expect(rawRefresh).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(Buffer.from(rawRefresh, 'base64url')).toHaveLength(32);
      const payload = await app.get(JwtService).verifyAsync<JwtPayload>(pairs[AUTH_COOKIE_NAME].split('=')[1]);
      expect(Object.keys(payload).sort()).toEqual(['exp', 'iat', 'sessionId', 'sub']);
      expect(payload.exp! - payload.iat!).toBe(15 * 60);
      const session = await prisma.authSession.findUniqueOrThrow({ where: { id: payload.sessionId }, include: { refreshTokens: true } });
      expect(session.expiresAt.getTime()).toBeGreaterThanOrEqual(start + 7 * 24 * 60 * 60 * 1000);
      expect(session.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 7 * 24 * 60 * 60 * 1000);
      expect(session.refreshTokens).toHaveLength(1);
      expect(session.refreshTokens[0]).toMatchObject({ hash: hashCookie(pairs[REFRESH_COOKIE_NAME]), usedAt: null, expiresAt: session.expiresAt });
      expect(session.refreshTokens[0].hash).toMatch(/^[a-f0-9]{64}$/);
      expect(JSON.stringify(session)).not.toContain(rawRefresh);
      expect(Object.keys(res.body)).toEqual(['user']);
      expect(Object.keys(res.body.user).sort()).toEqual(['createdAt', 'id', 'name', 'permissions', 'role', 'username']);
      expect(res.body.user.permissions).toEqual([...PERMISSIONS]);
      expect(JSON.stringify(res.body)).not.toMatch(/accessToken|refreshToken|passwordHash|sessionId|"hash"/);
      expect(JSON.stringify(res.body)).not.toContain(rawRefresh);
    });

    it('校验旧密码期间密码已更新时，不得建立新的有效会话', async () => {
      await createTestUser('test_login_race');
      const users = app.get(UsersService);
      const findUser = users.findByUsername.bind(users);
      const snapshot = jest.spyOn(users, 'findByUsername').mockImplementationOnce(async (username) => {
        const user = await findUser(username);
        await users.update({ id: user!.id, username: user!.username }, user!.id, { password: 'changed123' });
        return user;
      });
      try {
        const res = await login('test_login_race', 'test123');
        expect(res.status).toBe(401);
        expect(res.body.code).toBe('INVALID_CREDENTIALS');
        const user = await findUser('test_login_race');
        expect(await prisma.authSession.count({ where: { userId: user!.id, revokedAt: null } })).toBe(0);
      } finally {
        snapshot.mockRestore();
      }
      await login('test_login_race', 'changed123').expect(200);
    });

    it('刷新插入失败时消费回滚，保留 Cookie 和有效会话以便重试', async () => {
      const pair = cookies(await login('admin', 'admin123').expect(200));
      const hash = hashCookie(pair[REFRESH_COOKIE_NAME]);
      await prisma.$executeRawUnsafe(`CREATE TRIGGER test_refresh_failure BEFORE INSERT ON "RefreshToken"
        BEGIN SELECT RAISE(ABORT, 'test refresh failure'); END`);
      try {
        const res = await refresh(pair[REFRESH_COOKIE_NAME]);
        expect(res.status).toBe(500);
        expect(res.headers['set-cookie']).toBeUndefined();
        const token = await prisma.refreshToken.findUniqueOrThrow({ where: { hash }, include: { session: true } });
        expect(token.usedAt).toBeNull();
        expect(token.session.revokedAt).toBeNull();
        await profile(pair[AUTH_COOKIE_NAME]).expect(200);
      } finally {
        await prisma.$executeRawUnsafe('DROP TRIGGER test_refresh_failure');
      }
      await refresh(pair[REFRESH_COOKIE_NAME]).expect(200);
    });

    it('只有 APP_ENV=production 设置 Secure，登出清除相同 Cookie 属性', async () => {
      const config = app.get(ConfigService);
      config.set('APP_ENV', 'production');
      try {
        const res = await login('admin', 'admin123').expect(200);
        for (const header of res.headers['set-cookie'] as unknown as string[]) expect(header).toContain('Secure');
        const logout = await request(app.getHttpServer()).post('/auth/logout').set('Cookie', cookies(res)[REFRESH_COOKIE_NAME]).expect(204);
        for (const header of logout.headers['set-cookie'] as unknown as string[]) {
          expect(header).toContain('Secure');
          expect(header).toContain('HttpOnly');
          expect(header).toContain('SameSite=Lax');
          expect(header).toContain('Expires=Thu, 01 Jan 1970');
        }
      } finally {
        config.set('APP_ENV', 'development');
      }
    });

    it.each(USER_ROLES)('profile 返回 %s 的当前权限并保留公开用户字段', async (role) => {
      const res = await login(role, role === 'admin' ? 'admin123' : 'demo123').expect(200);
      const result = await profile(cookies(res)[AUTH_COOKIE_NAME]).expect(200);
      expect(result.body).toEqual(res.body.user);
      expect(result.body.permissions).toEqual([...ROLE_PERMISSIONS[role]]);
      expect(result.body).not.toHaveProperty('passwordHash');
    });

    it('正常刷新轮换只返回 user，消费旧 hash，新凭据沿用会话绝对截止时间', async () => {
      const loggedIn = await login('viewer', 'demo123').expect(200);
      const old = cookies(loggedIn);
      const original = await prisma.refreshToken.findUniqueOrThrow({ where: { hash: hashCookie(old[REFRESH_COOKIE_NAME]) } });
      const res = await refresh(old[REFRESH_COOKIE_NAME]).expect(200);
      const next = cookies(res);
      expect(next[REFRESH_COOKIE_NAME]).not.toBe(old[REFRESH_COOKIE_NAME]);
      expect(Object.keys(res.body)).toEqual(['user']);
      expect(res.body.user).toEqual(loggedIn.body.user);
      expect(JSON.stringify(res.body)).not.toMatch(/accessToken|refreshToken|passwordHash|sessionId|"hash"/);
      const consumed = await prisma.refreshToken.findUniqueOrThrow({ where: { hash: original.hash } });
      expect(consumed.usedAt).toBeInstanceOf(Date);
      const replacement = await prisma.refreshToken.findUniqueOrThrow({ where: { hash: hashCookie(next[REFRESH_COOKIE_NAME]) } });
      expect(replacement).toMatchObject({ sessionId: original.sessionId, expiresAt: original.expiresAt, usedAt: null });
      const refreshHeader = (res.headers['set-cookie'] as unknown as string[]).find((header) => header.startsWith(`${REFRESH_COOKIE_NAME}=`))!;
      expect(refreshHeader).toContain(`Expires=${original.expiresAt.toUTCString()}`);
      await profile(next[AUTH_COOKIE_NAME]).expect(200);
      await refresh(next[REFRESH_COOKIE_NAME]).expect(200);
    });

    it('重放已消费旧凭据提交整段会话撤销，使新旧 access 和 refresh 都失效', async () => {
      const loggedIn = await login('viewer', 'demo123').expect(200);
      const old = cookies(loggedIn);
      const first = await refresh(old[REFRESH_COOKIE_NAME]).expect(200);
      const next = cookies(first);
      const independent = cookies(await login('viewer', 'demo123').expect(200));
      const replay = await refresh(old[REFRESH_COOKIE_NAME]).expect(401);
      expect(replay.body.code).toBe('REFRESH_TOKEN_INVALID');
      expect(replay.headers['set-cookie']).toHaveLength(2);
      for (const header of replay.headers['set-cookie'] as unknown as string[]) expect(header).toContain('Expires=Thu, 01 Jan 1970');
      const token = await prisma.refreshToken.findUniqueOrThrow({ where: { hash: hashCookie(old[REFRESH_COOKIE_NAME]) }, include: { session: true } });
      expect(token.session.revokedAt).toBeInstanceOf(Date);
      for (const pair of [old, next]) {
        const denied = await profile(pair[AUTH_COOKIE_NAME]).expect(401);
        expect(denied.body.code).toBe('TOKEN_INVALID');
        const deniedRefresh = await refresh(pair[REFRESH_COOKIE_NAME]).expect(401);
        expect(deniedRefresh.body.code).toBe('REFRESH_TOKEN_INVALID');
      }
      await profile(independent[AUTH_COOKIE_NAME]).expect(200);
      await refresh(independent[REFRESH_COOKIE_NAME]).expect(200);
    });

    it('并发两次旧 refresh 至多一次成功，另一重放撤销会话且不增加第三条凭据', async () => {
      const loggedIn = await login('viewer', 'demo123').expect(200);
      const old = cookies(loggedIn);
      const responses = await Promise.all([refresh(old[REFRESH_COOKIE_NAME]), refresh(old[REFRESH_COOKIE_NAME])]);
      expect(responses.map((res) => res.status).sort()).toEqual([200, 401]);
      const rejected = responses.find((res) => res.status === 401)!;
      expect(rejected.body.code).toBe('REFRESH_TOKEN_INVALID');
      const success = cookies(responses.find((res) => res.status === 200)!);
      await profile(success[AUTH_COOKIE_NAME]).expect(401);
      await refresh(success[REFRESH_COOKIE_NAME]).expect(401);
      const token = await prisma.refreshToken.findUniqueOrThrow({ where: { hash: hashCookie(old[REFRESH_COOKIE_NAME]) }, include: { session: true } });
      expect(token.session.revokedAt).toBeInstanceOf(Date);
      expect(await prisma.refreshToken.count({ where: { sessionId: token.sessionId } })).toBe(2);
    });

    it.each(['missing', 'unknown', 'expired-token', 'expired-session', 'revoked'] as const)('%s refresh 返回统一 401 并清双 Cookie', async (reason) => {
      const loggedIn = await login('viewer', 'demo123').expect(200);
      const pair = cookies(loggedIn);
      const hash = hashCookie(pair[REFRESH_COOKIE_NAME]);
      const token = await prisma.refreshToken.findUniqueOrThrow({ where: { hash } });
      if (reason === 'expired-token') await prisma.refreshToken.update({ where: { hash }, data: { expiresAt: new Date(0) } });
      if (reason === 'expired-session') await prisma.authSession.update({ where: { id: token.sessionId }, data: { expiresAt: new Date(0) } });
      if (reason === 'revoked') await prisma.authSession.update({ where: { id: token.sessionId }, data: { revokedAt: new Date() } });
      const res = reason === 'missing'
        ? await request(app.getHttpServer()).post('/auth/refresh')
        : await refresh(reason === 'unknown' ? `${REFRESH_COOKIE_NAME}=unknown-token` : pair[REFRESH_COOKIE_NAME]);
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('REFRESH_TOKEN_INVALID');
      expect(res.headers['set-cookie']).toHaveLength(2);
      for (const header of res.headers['set-cookie'] as unknown as string[]) expect(header).toContain('Expires=Thu, 01 Jan 1970');
      expect(await prisma.refreshToken.count({ where: { sessionId: token.sessionId } })).toBe(1);
    });

    it.each(['access', 'refresh'] as const)('只带 %s 也能登出撤销；无凭据登出幂等 204', async (credential) => {
      const res = await login('viewer', 'demo123').expect(200);
      const pair = cookies(res);
      await request(app.getHttpServer()).post('/auth/logout')
        .set('Cookie', pair[credential === 'access' ? AUTH_COOKIE_NAME : REFRESH_COOKIE_NAME]).expect(204);
      const access = await profile(pair[AUTH_COOKIE_NAME]).expect(401);
      expect(access.body.code).toBe('TOKEN_INVALID');
      const refreshRes = await refresh(pair[REFRESH_COOKIE_NAME]).expect(401);
      expect(refreshRes.body.code).toBe('REFRESH_TOKEN_INVALID');
      await request(app.getHttpServer()).post('/auth/logout').expect(204);
      await request(app.getHttpServer()).post('/auth/logout').expect(204);
    });

    it('伪造 access 中的 sessionId 不能通过登出撤销别人的会话', async () => {
      const res = await login('viewer', 'demo123').expect(200);
      const pair = cookies(res);
      const jwt = app.get(JwtService);
      const payload = await jwt.verifyAsync<JwtPayload>(pair[AUTH_COOKIE_NAME].split('=')[1]);
      const forged = await jwt.signAsync({ sub: payload.sub, sessionId: payload.sessionId }, { secret: 'wrong-signing-key' });
      await request(app.getHttpServer()).post('/auth/logout').set('Authorization', `Bearer ${forged}`).expect(204);
      await profile(pair[AUTH_COOKIE_NAME]).expect(200);
      await refresh(pair[REFRESH_COOKIE_NAME]).expect(200);
    });

    it('密码更新撤销该用户所有会话，旧密码和两组 access/refresh 全失效', async () => {
      const user = await createTestUser('test_password');
      const sessions = await Promise.all([login(user.username, 'test123'), login(user.username, 'test123')]);
      for (const res of sessions) expect(res.status).toBe(200);
      await request(app.getHttpServer()).patch(`/users/${user.id}`).set('Cookie', adminCookie)
        .send({ password: 'newpass123' }).expect(200);
      for (const res of sessions) {
        const pair = cookies(res);
        expect((await profile(pair[AUTH_COOKIE_NAME]).expect(401)).body.code).toBe('TOKEN_INVALID');
        expect((await refresh(pair[REFRESH_COOKIE_NAME]).expect(401)).body.code).toBe('REFRESH_TOKEN_INVALID');
      }
      expect(await prisma.authSession.count({ where: { userId: user.id, revokedAt: null } })).toBe(0);
      await login(user.username, 'test123').expect(401);
      await login(user.username, 'newpass123').expect(200);
      await profile(adminCookie).expect(200);
    });

    it('撤销发生数据库错误时，密码更新与会话撤销整体回滚', async () => {
      const user = await createTestUser('test_password_rollback');
      const pair = cookies(await login(user.username, 'test123').expect(200));
      const before = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      // 只在独立 dev.test.db 注入真实数据库故障，不增加测试专属产品分支。
      expect(app.get(ConfigService).get('DATABASE_URL')).toBe('file:./dev.test.db');
      await prisma.$executeRawUnsafe(`CREATE TRIGGER test_revoke_failure BEFORE UPDATE OF revokedAt ON AuthSession
        WHEN NEW.userId = ${user.id} BEGIN SELECT RAISE(ABORT, 'test revoke failure'); END`);
      try {
        await request(app.getHttpServer()).patch(`/users/${user.id}`).set('Cookie', adminCookie)
          .send({ password: 'newpass123' }).expect(500);
      } finally {
        await prisma.$executeRawUnsafe('DROP TRIGGER test_revoke_failure');
      }
      const after = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      expect(after.passwordHash).toBe(before.passwordHash);
      await login(user.username, 'test123').expect(200);
      await login(user.username, 'newpass123').expect(401);
      await profile(pair[AUTH_COOKIE_NAME]).expect(200);
      await refresh(pair[REFRESH_COOKIE_NAME]).expect(200);
    });

    it('角色降级立即限制旧 access，profile/refresh 都反映数据库新权限', async () => {
      const user = await createTestUser('test_downgrade', 'admin');
      const pair = cookies(await login(user.username, 'test123').expect(200));
      await request(app.getHttpServer()).patch(`/users/${user.id}`).set('Cookie', adminCookie).send({ role: 'viewer' }).expect(200);
      const current = await profile(pair[AUTH_COOKIE_NAME]).expect(200);
      expect(current.body).toMatchObject({ role: 'viewer', permissions: [...ROLE_PERMISSIONS.viewer] });
      const denied = await request(app.getHttpServer()).post('/users').set('Cookie', pair[AUTH_COOKIE_NAME])
        .send({ username: 'test_denied', name: '禁止新增', password: 'test123' }).expect(403);
      expect(denied.body.code).toBe('FORBIDDEN');
      const updated = await refresh(pair[REFRESH_COOKIE_NAME]).expect(200);
      expect(updated.body.user).toMatchObject({ role: 'viewer', permissions: [...ROLE_PERMISSIONS.viewer] });
    });

    it('即使已签名 JWT 声称 admin，也以数据库 viewer 权限为准；旧格式和过期 JWT 无效', async () => {
      const res = await login('viewer', 'demo123').expect(200);
      const pair = cookies(res);
      const jwt = app.get(JwtService);
      const payload = await jwt.verifyAsync<JwtPayload>(pair[AUTH_COOKIE_NAME].split('=')[1]);
      const claimed = await jwt.signAsync({ sub: payload.sub, sessionId: payload.sessionId, role: 'admin', username: 'admin' });
      const denied = await request(app.getHttpServer()).post('/users').set('Authorization', `Bearer ${claimed}`).send({}).expect(403);
      expect(denied.body.code).toBe('FORBIDDEN');
      const old = await jwt.signAsync({ sub: payload.sub, role: 'admin', username: 'admin' });
      const expired = await jwt.signAsync({ sub: payload.sub, sessionId: payload.sessionId }, { expiresIn: -1 });
      const mismatch = await jwt.signAsync({ sub: 1, sessionId: payload.sessionId });
      for (const token of [old, expired, mismatch]) {
        const invalid = await request(app.getHttpServer()).get('/auth/profile').set('Authorization', `Bearer ${token}`).expect(401);
        expect(invalid.body.code).toBe('TOKEN_INVALID');
      }
      await request(app.getHttpServer()).get('/users').set('Authorization', `Bearer ${pair[AUTH_COOKIE_NAME].split('=')[1]}`).expect(200);
    });

    it('会话绝对过期使仍有效的 JWT 失效', async () => {
      const pair = cookies(await login('viewer', 'demo123').expect(200));
      const token = await prisma.refreshToken.findUniqueOrThrow({ where: { hash: hashCookie(pair[REFRESH_COOKIE_NAME]) } });
      await prisma.authSession.update({ where: { id: token.sessionId }, data: { expiresAt: new Date(0) } });
      expect((await profile(pair[AUTH_COOKIE_NAME]).expect(401)).body.code).toBe('TOKEN_INVALID');
    });

    it('删除用户级联清理会话和 refresh，旧 access 立即失效', async () => {
      const user = await createTestUser('test_deleted');
      const pair = cookies(await login(user.username, 'test123').expect(200));
      await request(app.getHttpServer()).delete(`/users/${user.id}`).set('Cookie', adminCookie).expect(204);
      expect(await prisma.authSession.count({ where: { userId: user.id } })).toBe(0);
      expect(await prisma.refreshToken.findUnique({ where: { hash: hashCookie(pair[REFRESH_COOKIE_NAME]) } })).toBeNull();
      expect((await profile(pair[AUTH_COOKIE_NAME]).expect(401)).body.code).toBe('TOKEN_INVALID');
      expect((await refresh(pair[REFRESH_COOKIE_NAME]).expect(401)).body.code).toBe('REFRESH_TOKEN_INVALID');
    });
  });

  describe('个人中心', () => {
    function updateProfile(cookie: string, body: object) {
      return request(app.getHttpServer()).patch('/auth/profile').set('Cookie', cookie).send(body);
    }

    function changePassword(cookie: string, body: object) {
      return request(app.getHttpServer()).post('/auth/password').set('Cookie', cookie).send(body);
    }

    function sessions(cookie: string) {
      return request(app.getHttpServer()).get('/auth/sessions').set('Cookie', cookie);
    }

    function revokeOthers(cookie: string) {
      return request(app.getHttpServer()).delete('/auth/sessions/others').set('Cookie', cookie);
    }

    async function sessionId(pair: Record<string, string>): Promise<string> {
      const payload = await app.get(JwtService).verifyAsync<JwtPayload>(pair[AUTH_COOKIE_NAME].split('=')[1]);
      return payload.sessionId;
    }

    it.each(USER_ROLES)('%s 只能更新本人姓名，trim 且忽略请求 id/role/username，响应含实时权限', async (role) => {
      const user = await createTestUser(`test_profile_${role}`, role);
      const other = await createTestUser('test_profile_other');
      const beforeOthers = await prisma.user.findMany({ where: { id: { not: user.id } }, orderBy: { id: 'asc' } });
      const pair = cookies(await login(user.username, 'test123').expect(200));
      const res = await updateProfile(pair[AUTH_COOKIE_NAME], {
        name: '  新姓名\t', id: other.id, role: role === 'admin' ? 'viewer' : 'admin', username: other.username,
      }).expect(200);
      expect(res.body).toEqual({
        id: user.id, username: user.username, name: '新姓名', role,
        createdAt: expect.any(String), permissions: [...ROLE_PERMISSIONS[role]],
      });
      expect(await prisma.user.findMany({ where: { id: { not: user.id } }, orderBy: { id: 'asc' } })).toEqual(beforeOthers);
      expect(await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).toMatchObject({ name: '新姓名', role, username: user.username });
      await profile(pair[AUTH_COOKIE_NAME]).expect(200);
    });

    it.each([undefined, '', ' \t\n ', null, 42, '名'.repeat(31)])('拒绝无效姓名 %p，不写入数据库', async (name) => {
      const before = await prisma.user.findMany({ orderBy: { id: 'asc' } });
      const res = await updateProfile(adminCookie, { name }).expect(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(await prisma.user.findMany({ orderBy: { id: 'asc' } })).toEqual(before);
    });

    it('姓名长度 1 和 trim 后 30 有效；更新响应不沿用旧角色', async () => {
      const user = await createTestUser('test_profile_boundaries', 'admin');
      const pair = cookies(await login(user.username, 'test123').expect(200));
      await prisma.user.update({ where: { id: user.id }, data: { role: 'viewer' } });
      expect((await updateProfile(pair[AUTH_COOKIE_NAME], { name: '名' }).expect(200)).body)
        .toMatchObject({ name: '名', role: 'viewer', permissions: [...ROLE_PERMISSIONS.viewer] });
      expect((await updateProfile(pair[AUTH_COOKIE_NAME], { name: ` ${'名'.repeat(30)} ` }).expect(200)).body.name).toHaveLength(30);
    });

    it('错误原密码返回 400，不清 Cookie、不撤销会话，旧密码仍可登录', async () => {
      const user = await createTestUser('test_self_password_wrong');
      const pair = cookies(await login(user.username, 'test123').expect(200));
      const before = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      const res = await changePassword(pair[AUTH_COOKIE_NAME], { currentPassword: 'wrong', newPassword: 'new123' }).expect(400);
      expect(res.body.code).toBe('CURRENT_PASSWORD_INVALID');
      expect(res.headers['set-cookie']).toBeUndefined();
      expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).passwordHash).toBe(before.passwordHash);
      await profile(pair[AUTH_COOKIE_NAME]).expect(200);
      await refresh(pair[REFRESH_COOKIE_NAME]).expect(200);
      await login(user.username, 'test123').expect(200);
    });

    it.each(USER_ROLES)('%s 合法改密清双 Cookie、撤销全部本人会话，不影响他人', async (role) => {
      const user = await createTestUser(`test_self_password_${role}`, role);
      const other = await createTestUser('test_self_password_other');
      const otherPair = cookies(await login(other.username, 'test123').expect(200));
      const otherBefore = await prisma.authSession.findMany({ where: { userId: { not: user.id } }, orderBy: { id: 'asc' } });
      const pairs = [cookies(await login(user.username, 'test123').expect(200)), cookies(await login(user.username, 'test123').expect(200))];
      const res = await changePassword(pairs[0][AUTH_COOKIE_NAME], {
        currentPassword: 'test123', newPassword: 'new123', id: other.id, role: 'admin', username: other.username,
      }).expect(204);
      expect(res.text).toBe('');
      const cleared = res.headers['set-cookie'] as unknown as string[];
      expect(cleared).toHaveLength(2);
      expect(cleared.map((header) => header.split('=')[0]).sort()).toEqual([AUTH_COOKIE_NAME, REFRESH_COOKIE_NAME].sort());
      for (const header of cleared) expect(header).toContain('Expires=Thu, 01 Jan 1970');
      for (const pair of pairs) {
        expect((await profile(pair[AUTH_COOKIE_NAME]).expect(401)).body.code).toBe('TOKEN_INVALID');
        expect((await refresh(pair[REFRESH_COOKIE_NAME]).expect(401)).body.code).toBe('REFRESH_TOKEN_INVALID');
      }
      expect(await prisma.authSession.count({ where: { userId: user.id, revokedAt: null } })).toBe(0);
      expect(await prisma.authSession.findMany({ where: { userId: { not: user.id } }, orderBy: { id: 'asc' } })).toEqual(otherBefore);
      expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).role).toBe(role);
      await login(user.username, 'test123').expect(401);
      await login(user.username, 'new123').expect(200);
      await profile(otherPair[AUTH_COOKIE_NAME]).expect(200);
      await refresh(otherPair[REFRESH_COOKIE_NAME]).expect(200);
      await login(other.username, 'test123').expect(200);
    });

    it.each([
      {}, { currentPassword: null, newPassword: 'new123' }, { currentPassword: '', newPassword: 'new123' },
      { currentPassword: 42, newPassword: 'new123' }, { currentPassword: 'test123' },
      { currentPassword: 'test123', newPassword: null }, { currentPassword: 'test123', newPassword: '' },
      { currentPassword: 'test123', newPassword: '12345' }, { currentPassword: 'test123', newPassword: 123456 },
    ])('拒绝无效密码输入 %p，不清 Cookie', async (body) => {
      const res = await changePassword(adminCookie, body).expect(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      expect(res.headers['set-cookie']).toBeUndefined();
      await profile(adminCookie).expect(200);
    });

    it('改密撤销数据库异常时事务回滚，原密码、全部会话和 Cookie 保留', async () => {
      const user = await createTestUser('test_self_password_rollback');
      const pair = cookies(await login(user.username, 'test123').expect(200));
      await login(user.username, 'test123').expect(200);
      const before = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      const beforeSessions = await prisma.authSession.findMany({ where: { userId: user.id }, orderBy: { id: 'asc' } });
      expect(app.get(ConfigService).get('DATABASE_URL')).toBe('file:./dev.test.db');
      await prisma.$executeRawUnsafe(`CREATE TRIGGER test_self_revoke_failure BEFORE UPDATE OF revokedAt ON AuthSession
        WHEN NEW.userId = ${user.id} BEGIN SELECT RAISE(ABORT, 'test self revoke failure'); END`);
      try {
        const res = await changePassword(pair[AUTH_COOKIE_NAME], { currentPassword: 'test123', newPassword: 'new123' }).expect(500);
        expect(res.headers['set-cookie']).toBeUndefined();
      } finally {
        await prisma.$executeRawUnsafe('DROP TRIGGER test_self_revoke_failure');
      }
      expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).passwordHash).toBe(before.passwordHash);
      expect(await prisma.authSession.findMany({ where: { userId: user.id }, orderBy: { id: 'asc' } })).toEqual(beforeSessions);
      await login(user.username, 'test123').expect(200);
      await login(user.username, 'new123').expect(401);
      await profile(pair[AUTH_COOKIE_NAME]).expect(200);
      await refresh(pair[REFRESH_COOKIE_NAME]).expect(200);
    });

    it.each(['hash', 'revoked', 'expired'] as const)('改密读后 %s 竞争必须条件写失败，不覆盖新 hash 或撤销其他会话', async (reason) => {
      const user = await createTestUser('test_self_password_race');
      const pair = cookies(await login(user.username, 'test123').expect(200));
      const independent = cookies(await login(user.username, 'test123').expect(200));
      const id = await sessionId(pair);
      const replacementHash = bcrypt.hashSync('competing123', 10);
      const users = app.get(UsersService);
      const findUser = users.findById.bind(users);
      const snapshot = jest.spyOn(users, 'findById').mockImplementationOnce(async (userId) => {
        const row = await findUser(userId);
        if (reason === 'hash') await prisma.user.update({ where: { id: userId }, data: { passwordHash: replacementHash } });
        else await prisma.authSession.update({ where: { id }, data: reason === 'revoked' ? { revokedAt: new Date() } : { expiresAt: new Date(0) } });
        return row;
      });
      try {
        const res = await changePassword(pair[AUTH_COOKIE_NAME], { currentPassword: 'test123', newPassword: 'new123' })
          .expect(reason === 'hash' ? 400 : 401);
        expect(res.body.code).toBe(reason === 'hash' ? 'CURRENT_PASSWORD_INVALID' : 'TOKEN_INVALID');
        expect(res.headers['set-cookie']).toBeUndefined();
        expect(snapshot).toHaveBeenCalledWith(user.id);
      } finally {
        snapshot.mockRestore();
      }
      if (reason === 'hash') expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).passwordHash).toBe(replacementHash);
      else await login(user.username, 'test123').expect(200);
      await login(user.username, 'new123').expect(401);
      await profile(independent[AUTH_COOKIE_NAME]).expect(200);
      await refresh(independent[REFRESH_COOKIE_NAME]).expect(200);
    });

    it.each(USER_ROLES)('%s 会话列表仅本人 active，排序稳定、标记当前且无敏感字段', async (role) => {
      const user = await createTestUser(`test_sessions_${role}`, role);
      const pair = cookies(await login(user.username, 'test123').expect(200));
      const currentId = await sessionId(pair);
      const second = cookies(await login(user.username, 'test123').expect(200));
      const secondId = await sessionId(second);
      const future = new Date(Date.now() + 60_000);
      const equalCreatedAt = new Date('2020-01-01T00:00:00.000Z');
      await prisma.authSession.updateMany({ where: { userId: user.id }, data: { createdAt: equalCreatedAt } });
      const newer = await prisma.authSession.create({ data: { userId: user.id, createdAt: new Date('2021-01-01T00:00:00.000Z'), expiresAt: future } });
      await prisma.authSession.create({ data: { userId: user.id, expiresAt: new Date(0) } });
      await prisma.authSession.create({ data: { userId: user.id, expiresAt: future, revokedAt: new Date() } });
      const res = await sessions(pair[AUTH_COOKIE_NAME]).expect(200);
      expect(res.body.map((row: { id: string }) => row.id)).toEqual([newer.id, ...[currentId, secondId].sort()]);
      expect(res.body.filter((row: { current: boolean }) => row.current)).toEqual([expect.objectContaining({ id: currentId })]);
      for (const row of res.body) {
        expect(Object.keys(row).sort()).toEqual(['createdAt', 'current', 'expiresAt', 'id']);
        expect(typeof row.id).toBe('string');
        expect(typeof row.current).toBe('boolean');
        expect(new Date(row.createdAt).toISOString()).toBe(row.createdAt);
        expect(new Date(row.expiresAt).toISOString()).toBe(row.expiresAt);
      }
      expect(JSON.stringify(res.body)).not.toMatch(/userId|refresh|token|hash|password/i);
    });

    it('退出其他会话撤销发生数据库异常时状态不变，双会话仍有效且可重试', async () => {
      const user = await createTestUser('test_revoke_others_failure');
      const pair = cookies(await login(user.username, 'test123').expect(200));
      const otherPair = cookies(await login(user.username, 'test123').expect(200));
      const otherId = await sessionId(otherPair);
      const before = await prisma.authSession.findMany({
        where: { userId: user.id },
        orderBy: { id: 'asc' },
      });
      await prisma.$executeRawUnsafe(`CREATE TRIGGER test_self_revoke_others_failure
        BEFORE UPDATE OF revokedAt ON AuthSession
        WHEN NEW.userId = ${user.id} AND OLD.id = '${otherId}'
          AND OLD.revokedAt IS NULL AND NEW.revokedAt IS NOT NULL
        BEGIN SELECT RAISE(ABORT, 'test revoke others failure'); END`);
      try {
        const res = await revokeOthers(pair[AUTH_COOKIE_NAME]).expect(500);
        expect(res.headers['set-cookie']).toBeUndefined();
      } finally {
        await prisma.$executeRawUnsafe('DROP TRIGGER test_self_revoke_others_failure');
      }
      expect(await prisma.authSession.findMany({
        where: { userId: user.id },
        orderBy: { id: 'asc' },
      })).toEqual(before);
      await profile(pair[AUTH_COOKIE_NAME]).expect(200);
      await profile(otherPair[AUTH_COOKIE_NAME]).expect(200);
      await revokeOthers(pair[AUTH_COOKIE_NAME]).expect(204);
      expect((await profile(otherPair[AUTH_COOKIE_NAME]).expect(401)).body.code).toBe('TOKEN_INVALID');
      await profile(pair[AUTH_COOKIE_NAME]).expect(200);
    });

    it.each(USER_ROLES)('%s 撤销本人其他会话，当前和他人不变、幂等且旧 access/refresh 均失效', async (role) => {
      const user = await createTestUser(`test_revoke_others_${role}`, role);
      const pair = cookies(await login(user.username, 'test123').expect(200));
      const otherPair = cookies(await login(user.username, 'test123').expect(200));
      const currentId = await sessionId(pair);
      const beforeCurrent = await prisma.authSession.findUniqueOrThrow({ where: { id: currentId } });
      const beforeOthers = await prisma.authSession.findMany({ where: { userId: { not: user.id } }, orderBy: { id: 'asc' } });
      const res = await revokeOthers(pair[AUTH_COOKIE_NAME]).expect(204);
      expect(res.text).toBe('');
      expect(res.headers['set-cookie']).toBeUndefined();
      expect((await profile(otherPair[AUTH_COOKIE_NAME]).expect(401)).body.code).toBe('TOKEN_INVALID');
      expect((await refresh(otherPair[REFRESH_COOKIE_NAME]).expect(401)).body.code).toBe('REFRESH_TOKEN_INVALID');
      await revokeOthers(pair[AUTH_COOKIE_NAME]).expect(204);
      expect(await prisma.authSession.findUniqueOrThrow({ where: { id: currentId } })).toEqual(beforeCurrent);
      expect(await prisma.authSession.findMany({ where: { userId: { not: user.id } }, orderBy: { id: 'asc' } })).toEqual(beforeOthers);
      expect((await sessions(pair[AUTH_COOKIE_NAME]).expect(200)).body).toEqual([expect.objectContaining({ id: currentId, current: true })]);
      await profile(pair[AUTH_COOKIE_NAME]).expect(200);
      await refresh(pair[REFRESH_COOKIE_NAME]).expect(200);
      await profile(adminCookie).expect(200);
    });

    it.each(['expired', 'revoked'] as const)('guard 通过后当前会话 %s，不能继续撤销其他会话', async (reason) => {
      const user = await createTestUser('test_revoke_current_race');
      const pair = cookies(await login(user.username, 'test123').expect(200));
      const independent = cookies(await login(user.username, 'test123').expect(200));
      const beforeOthers = await prisma.authSession.findMany({ where: { id: { not: await sessionId(pair) } }, orderBy: { id: 'asc' } });
      const original = JwtAuthGuard.prototype.canActivate;
      const guarded = jest.spyOn(JwtAuthGuard.prototype, 'canActivate').mockImplementationOnce(async function (this: JwtAuthGuard, context) {
        const allowed = await original.call(this, context);
        const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
        await prisma.authSession.update({ where: { id: req.user.sessionId }, data: reason === 'expired' ? { expiresAt: new Date(0) } : { revokedAt: new Date() } });
        return allowed;
      });
      try {
        const res = await revokeOthers(pair[AUTH_COOKIE_NAME]).expect(401);
        expect(res.body.code).toBe('TOKEN_INVALID');
        expect(res.headers['set-cookie']).toBeUndefined();
        expect(guarded).toHaveBeenCalledTimes(1);
      } finally {
        guarded.mockRestore();
      }
      expect(await prisma.authSession.findMany({ where: { id: { not: await sessionId(pair) } }, orderBy: { id: 'asc' } })).toEqual(beforeOthers);
      await profile(independent[AUTH_COOKIE_NAME]).expect(200);
      await refresh(independent[REFRESH_COOKIE_NAME]).expect(200);
    });

    it.each([
      ['patch', '/auth/profile', { name: '姓名' }],
      ['post', '/auth/password', { currentPassword: 'test123', newPassword: 'new123' }],
      ['get', '/auth/sessions', {}], ['delete', '/auth/sessions/others', {}],
    ] as const)('无凭据 %s %s 返回 401', async (method, path, body) => {
      const res = await request(app.getHttpServer())[method](path).send(body).expect(401);
      expect(res.body.code).toBe('AUTH_REQUIRED');
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it.each([
      ['patch', '/auth/profile', { name: '姓名' }],
      ['post', '/auth/password', { currentPassword: 'admin123', newPassword: 'new123' }],
      ['delete', '/auth/sessions/others', {}],
    ] as const)('全局 Origin guard 阻止 %s %s 且不清 Cookie', async (method, path, body) => {
      const res = await request(app.getHttpServer())[method](path).set('Cookie', adminCookie)
        .set('Origin', 'https://evil.example').send(body).expect(403);
      expect(res.body.code).toBe('FORBIDDEN');
      expect(res.headers['set-cookie']).toBeUndefined();
      await profile(adminCookie).expect(200);
    });

    it('Swagger 描述个人中心 operationId、输入、公开数组、400/401 和空 204', async () => {
      const res = await request(app.getHttpServer()).get('/docs-json').expect(200);
      const document = res.body;
      for (const [path, method, operationId, status] of [
        ['/auth/profile', 'patch', 'authUpdateProfile', '200'],
        ['/auth/password', 'post', 'authChangePassword', '204'],
        ['/auth/sessions', 'get', 'authSessions', '200'],
        ['/auth/sessions/others', 'delete', 'authRevokeOtherSessions', '204'],
      ]) {
        const operation = document.paths[path][method];
        expect(operation.operationId).toBe(operationId);
        expect(operation.responses['401']).toBeDefined();
        expect(operation.responses[status]).toBeDefined();
        expect(operation.security).toEqual(expect.arrayContaining([{ accessToken: [] }, { bearerAuth: [] }]));
        if (status === '204') expect(operation.responses[status].content).toBeUndefined();
      }
      for (const [path, method, schema] of [
        ['/auth/profile', 'patch', 'UpdateProfileDto'], ['/auth/password', 'post', 'ChangePasswordDto'],
      ]) {
        expect(document.paths[path][method].responses['400']).toBeDefined();
        expect(document.paths[path][method].requestBody.content['application/json'].schema.$ref).toBe(`#/components/schemas/${schema}`);
      }
      expect(document.paths['/auth/profile'].patch.responses['200'].content['application/json'].schema.$ref).toBe('#/components/schemas/CurrentUserDto');
      expect(document.paths['/auth/sessions'].get.responses['200'].content['application/json'].schema).toEqual({ type: 'array', items: { $ref: '#/components/schemas/LoginSessionDto' } });
      expect(Object.keys(document.components.schemas.LoginSessionDto.properties).sort()).toEqual(['createdAt', 'current', 'expiresAt', 'id']);
      expect(document.components.schemas.LoginSessionDto.properties.createdAt.format).toBe('date-time');
      expect(document.components.schemas.LoginSessionDto.properties.expiresAt.format).toBe('date-time');
      expect(document.components.schemas.UpdateProfileDto).toMatchObject({ required: ['name'], properties: { name: { type: 'string', minLength: 1, maxLength: 30 } } });
      expect(Object.keys(document.components.schemas.UpdateProfileDto.properties)).toEqual(['name']);
      expect(document.components.schemas.ChangePasswordDto.required.sort()).toEqual(['currentPassword', 'newPassword']);
      expect(document.components.schemas.ChangePasswordDto.properties.currentPassword).toMatchObject({ type: 'string', minLength: 1, writeOnly: true });
      expect(document.components.schemas.ChangePasswordDto.properties.newPassword).toMatchObject({ type: 'string', minLength: 6, writeOnly: true });
    });
  });

  describe('Origin 写请求保护', () => {
    it.each([
      ['post', '/auth/login', { username: 'admin', password: 'admin123' }],
      ['post', '/auth/refresh', {}],
      ['post', '/auth/logout', {}],
      ['post', '/users', { username: 'test_origin', name: '跨站', password: 'test123' }],
      ['patch', '/users/2', { name: '跨站修改' }],
      ['delete', '/users/2', {}],
    ] as const)('外部 Origin 阻止 %s %s', async (method, path, body) => {
      const res = await request(app.getHttpServer())[method](path).set('Cookie', adminCookie)
        .set('Origin', 'https://evil.example').send(body).expect(403);
      expect(res.body.code).toBe('FORBIDDEN');
      await profile(adminCookie).expect(200);
    });

    it('允许 WEB_ORIGIN、API 自身 Origin 和无 Origin；不阻止安全读请求', async () => {
      await request(app.getHttpServer()).post('/auth/login').set('Origin', 'http://localhost:3000')
        .send({ username: 'admin', password: 'admin123' }).expect(200);
      const viewer = cookies(await login('viewer', 'demo123').expect(200));
      await request(app.getHttpServer()).post('/auth/refresh').set('Host', 'api.example:3001')
        .set('Origin', 'http://api.example:3001').set('Cookie', viewer[REFRESH_COOKIE_NAME]).expect(200);
      await request(app.getHttpServer()).get('/users').set('Origin', 'https://evil.example').set('Cookie', adminCookie).expect(200);
      await request(app.getHttpServer()).head('/users').set('Origin', 'https://evil.example').set('Cookie', adminCookie).expect(200);
    });
  });

  describe('用户列表查询', () => {
    it('默认分页返回 items/total/page/pageSize，且不泄露 passwordHash', async () => {
      const res = await request(app.getHttpServer())
        .get('/users')
        .set('Cookie', adminCookie)
        .expect(200);
      expect(res.body).toMatchObject({ page: 1, pageSize: 10, total: 3 });
      expect(res.body.items).toHaveLength(3);
      expect(res.body.items[0]).not.toHaveProperty('passwordHash');
    });

    it('pageSize=2&page=2 返回第二页', async () => {
      const res = await request(app.getHttpServer())
        .get('/users?page=2&pageSize=2')
        .set('Cookie', adminCookie)
        .expect(200);
      expect(res.body).toMatchObject({ page: 2, pageSize: 2, total: 3 });
      expect(res.body.items.map((u: { username: string }) => u.username)).toEqual([
        'viewer',
      ]);
    });

    it('按用户名和姓名搜索（含中文）', async () => {
      const byUsername = await request(app.getHttpServer())
        .get('/users?search=edit')
        .set('Cookie', adminCookie)
        .expect(200);
      expect(byUsername.body.total).toBe(1);
      expect(byUsername.body.items[0].username).toBe('editor');

      const byName = await request(app.getHttpServer())
        .get(`/users?search=${encodeURIComponent('编辑')}`)
        .set('Cookie', adminCookie)
        .expect(200);
      expect(byName.body.total).toBe(1);
      expect(byName.body.items[0].username).toBe('editor');
    });

    it('按角色筛选 role=admin', async () => {
      const res = await request(app.getHttpServer())
        .get('/users?role=admin')
        .set('Cookie', adminCookie)
        .expect(200);
      expect(res.body.total).toBe(1);
      expect(res.body.items[0].username).toBe('admin');
    });

    describe('属性测试', () => {
      const roles = fc.array(fc.constantFrom(...USER_ROLES), {
        maxLength: 130,
        size: 'max',
      });
      const page = fc.integer({ min: 1, max: 8 });
      const pageSize = fc.integer({ min: 1, max: 100 });

      afterEach(async () => {
        await prisma.user.deleteMany({
          where: { username: { startsWith: 'test_property_' } },
        });
      });

      async function expectPropertyPage(
        userRoles: UserRole[],
        page: number,
        pageSize: number,
        role?: UserRole,
      ) {
        // fast-check 的每次生成与缩减都要使用独立数据，不能依赖上一次执行。
        await prisma.user.deleteMany({
          where: { username: { startsWith: 'test_property_' } },
        });
        const users = userRoles.map((role, index) => ({
          username: `test_property_${index}`,
          name: `属性测试用户 ${index}`,
          role,
          passwordHash: 'unused-property-test-hash',
        }));
        if (users.length) {
          await prisma.user.createMany({ data: users });
        }

        const res = await request(app.getHttpServer())
          .get('/users')
          .query({
            search: 'test_property_',
            page,
            pageSize,
            ...(role ? { role } : {}),
          })
          .set('Cookie', adminCookie)
          .expect(200);
        const body = res.body as PaginatedUsers;
        const matching = role ? users.filter((user) => user.role === role) : users;
        const offset = (page - 1) * pageSize;
        const expected = matching.slice(offset, offset + pageSize);

        expect(body).toMatchObject({ page, pageSize, total: matching.length });
        expect(body.items.length).toBeLessThanOrEqual(pageSize);
        expect(
          body.items.map((user) => ({ username: user.username, role: user.role })),
        ).toEqual(
          expected.map((user) => ({ username: user.username, role: user.role })),
        );
        for (const user of body.items) {
          expect(user).not.toHaveProperty('passwordHash');
        }
      }

      it('随机分页的数量、顺序和总数始终正确', async () => {
        await fc.assert(
          fc.asyncProperty(
            roles, page, pageSize,
            async (roles, page, pageSize) => {
              await expectPropertyPage(roles, page, pageSize);
            },
          ),
          {
            numRuns: 100,
            seed: jest.getSeed(),
            examples: [
              [[], 1, 1],
              [['admin', 'editor', 'viewer'], 1, 1],
              [['admin', 'editor', 'viewer', 'admin', 'editor', 'viewer'], 2, 2],
              [['viewer', 'admin', 'editor', 'viewer', 'admin'], 3, 2],
              [['admin', 'editor', 'viewer'], 4, 1],
              [['admin'], 10000, 100],
              [Array<UserRole>(101).fill('viewer'), 1, 100],
              [Array<UserRole>(101).fill('viewer'), 2, 100],
            ],
          },
        );
      });

      it('随机角色筛选与分页组合的结果和筛选总数始终正确', async () => {
        await fc.assert(
          fc.asyncProperty(
            roles, page, pageSize, fc.constantFrom(...USER_ROLES),
            async (roles, page, pageSize, role) => {
              await expectPropertyPage(roles, page, pageSize, role);
            },
          ),
          {
            numRuns: 100,
            seed: jest.getSeed(),
            examples: [
              [[], 1, 1, 'admin'],
              [['editor', 'viewer'], 1, 100, 'admin'],
              [['admin', 'editor', 'admin', 'viewer', 'editor'], 1, 100, 'editor'],
              [['admin', 'editor', 'viewer', 'admin', 'editor', 'viewer'], 2, 1, 'admin'],
              [['viewer', 'admin', 'viewer', 'editor', 'viewer'], 2, 2, 'viewer'],
              [['viewer'], 10000, 100, 'viewer'],
              [Array<UserRole>(101).fill('viewer').concat(['admin', 'editor']), 1, 100, 'viewer'],
              [Array<UserRole>(101).fill('viewer').concat(['admin', 'editor']), 2, 100, 'viewer'],
            ],
          },
        );
      });
    });

    it('非法查询参数返回 400 VALIDATION_FAILED 并合并提示', async () => {
      const res = await request(app.getHttpServer())
        .get('/users?page=0&role=boss')
        .set('Cookie', adminCookie);
      expect(res.status).toBe(400);
      expect(res.body).toEqual({
        code: 'VALIDATION_FAILED',
        message: 'page 最小为 1；角色不合法',
        statusCode: 400,
      });
    });
  });

  describe('新增 / 修改 / 删除用户', () => {
    function createUser(username: string, extra: Record<string, unknown> = {}) {
      return request(app.getHttpServer())
        .post('/users')
        .set('Cookie', adminCookie)
        .send({
          username,
          name: '测试用户',
          password: 'test123',
          role: 'viewer',
          ...extra,
        });
    }

    it('新增成功返回 201 且不含密码哈希；重名返回 409 USERNAME_TAKEN', async () => {
      const created = await createUser('test_alice');
      expect(created.status).toBe(201);
      expect(created.body).toMatchObject({
        username: 'test_alice',
        name: '测试用户',
        role: 'viewer',
      });
      expect(created.body).not.toHaveProperty('passwordHash');

      const duplicate = await createUser('test_alice');
      expect(duplicate.status).toBe(409);
      expect(duplicate.body).toEqual({
        code: 'USERNAME_TAKEN',
        message: '用户名已存在',
        statusCode: 409,
      });
    });

    it('创建用户的可选角色字段不接受 null', async () => {
      const res = await createUser('test_null_role', { role: null });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
    });

    it.each(['name', 'role', 'password'])('更新用户的可选 %s 字段不接受 null', async (field) => {
      const res = await request(app.getHttpServer())
        .patch('/users/2')
        .set('Cookie', adminCookie)
        .send({ [field]: null });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
    });

    it('新增参数校验失败返回 400 VALIDATION_FAILED', async () => {
      const res = await createUser('ab', { password: '123' });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      expect(res.body.message).toContain('用户名至少 3 个字符');
      expect(res.body.message).toContain('密码至少 6 个字符');
    });

    it('PATCH 修改姓名、角色和密码，旧密码失效、新密码可登录', async () => {
      const created = await createUser('test_bob');
      const id = created.body.id;

      const updated = await request(app.getHttpServer())
        .patch(`/users/${id}`)
        .set('Cookie', adminCookie)
        .send({ name: '改名后', role: 'editor' })
        .expect(200);
      expect(updated.body).toMatchObject({
        id,
        name: '改名后',
        role: 'editor',
      });

      await request(app.getHttpServer())
        .patch(`/users/${id}`)
        .set('Cookie', adminCookie)
        .send({ password: 'newpass1' })
        .expect(200);

      const oldPassword = await login('test_bob', 'test123');
      expect(oldPassword.status).toBe(401);
      const newPassword = await login('test_bob', 'newpass1');
      expect(newPassword.status).toBe(200);
    });

    it('PATCH 不存在用户 404、非法参数 400、内置 admin 不可改角色', async () => {
      const notFound = await request(app.getHttpServer())
        .patch('/users/999999')
        .set('Cookie', adminCookie)
        .send({ name: 'x' });
      expect(notFound.status).toBe(404);
      expect(notFound.body.code).toBe('USER_NOT_FOUND');

      const invalid = await request(app.getHttpServer())
        .patch('/users/2')
        .set('Cookie', adminCookie)
        .send({ role: 'boss', password: '123' });
      expect(invalid.status).toBe(400);
      expect(invalid.body.code).toBe('VALIDATION_FAILED');

      const adminId = await getAdminId();
      const protectedRes = await request(app.getHttpServer())
        .patch(`/users/${adminId}`)
        .set('Cookie', adminCookie)
        .send({ role: 'viewer' });
      expect(protectedRes.status).toBe(400);
      expect(protectedRes.body).toEqual({
        code: 'ADMIN_PROTECTED',
        message: '内置管理员不可修改角色',
        statusCode: 400,
      });
    });

    it('DELETE 成功返回 204；再次删除 404；内置 admin 不可删', async () => {
      const created = await createUser('test_carol');
      const id = created.body.id;

      const removed = await request(app.getHttpServer())
        .delete(`/users/${id}`)
        .set('Cookie', adminCookie);
      expect(removed.status).toBe(204);
      expect(removed.text ?? '').toBe('');

      const again = await request(app.getHttpServer())
        .delete(`/users/${id}`)
        .set('Cookie', adminCookie);
      expect(again.status).toBe(404);
      expect(again.body.code).toBe('USER_NOT_FOUND');

      const adminId = await getAdminId();
      const deleteAdmin = await request(app.getHttpServer())
        .delete(`/users/${adminId}`)
        .set('Cookie', adminCookie);
      expect(deleteAdmin.status).toBe(400);
      expect(deleteAdmin.body.code).toBe('ADMIN_PROTECTED');
    });
  });

  describe('角色实时权限（PermissionsGuard）', () => {
    it.each(['editor', 'viewer'])(
      '%s 可以读取列表与统计，但写操作返回 403 FORBIDDEN',
      async (username) => {
        const loginRes = await login(username, 'demo123');
        expect(loginRes.status).toBe(200);
        const cookie = (
          loginRes.headers['set-cookie'] as unknown as string[]
        )[0].split(';')[0];
        const server = app.getHttpServer();

        await request(server).get('/users').set('Cookie', cookie).expect(200);
        await request(server)
          .get('/users/stats')
          .set('Cookie', cookie)
          .expect(200);

        const forbidden = {
          code: 'FORBIDDEN',
          message: '没有权限执行该操作',
          statusCode: 403,
        };

        const createRes = await request(server)
          .post('/users')
          .set('Cookie', cookie)
          .send({
            username: 'test_forbidden',
            name: '无权限',
            password: 'test123',
            role: 'viewer',
          });
        expect(createRes.status).toBe(403);
        expect(createRes.body).toEqual(forbidden);

        const editorId = 2;
        const updateRes = await request(server)
          .patch(`/users/${editorId}`)
          .set('Cookie', cookie)
          .send({ name: '无权限修改' });
        expect(updateRes.status).toBe(403);
        expect(updateRes.body).toEqual(forbidden);

        const deleteRes = await request(server)
          .delete(`/users/${editorId}`)
          .set('Cookie', cookie);
        expect(deleteRes.status).toBe(403);
        expect(deleteRes.body).toEqual(forbidden);
      },
    );
  });

  describe('接口权限声明与 role 字段附加权限', () => {
    const reflector = new Reflector();
    const guard = new PermissionsGuard(reflector);

    function context(handler: keyof UsersController, permissions: readonly string[], body: object = {}): ExecutionContext {
      return {
        getHandler: () => UsersController.prototype[handler],
        getClass: () => UsersController,
        switchToHttp: () => ({ getRequest: () => ({ user: { permissions }, body }) }),
      } as unknown as ExecutionContext;
    }

    it.each([
      ['findAll', 'users:read'], ['stats', 'users:stats'], ['create', 'users:create'],
      ['update', 'users:update'], ['remove', 'users:delete'],
    ] as const)('%s 精确声明并检查 %s 权限', (handler, permission) => {
      expect(reflector.get(PERMISSIONS_KEY, UsersController.prototype[handler])).toEqual([permission]);
      expect(guard.canActivate(context(handler, [permission]))).toBe(true);
      expect(() => guard.canActivate(context(handler, PERMISSIONS.filter((value) => value !== permission))))
        .toThrow('没有权限执行该操作');
    });

    it('创建高权限角色还需 role:update，只有 create 只能创建默认 viewer', () => {
      expect(guard.canActivate(context('create', ['users:create'], {}))).toBe(true);
      expect(guard.canActivate(context('create', ['users:create'], { role: 'viewer' }))).toBe(true);
      for (const role of ['admin', 'editor']) {
        expect(() => guard.canActivate(context('create', ['users:create'], { role }))).toThrow('没有权限执行该操作');
        expect(guard.canActivate(context('create', ['users:create', 'users:role:update'], { role }))).toBe(true);
      }
    });

    it('普通更新只需 update；role 字段必须同时有 update 与 role:update，不能只靠其中之一', () => {
      expect(guard.canActivate(context('update', ['users:update'], { name: '改名' }))).toBe(true);
      for (const role of ['viewer', 'admin', null]) {
        expect(() => guard.canActivate(context('update', ['users:update'], { role }))).toThrow('没有权限执行该操作');
        expect(() => guard.canActivate(context('update', ['users:role:update'], { role }))).toThrow('没有权限执行该操作');
        expect(guard.canActivate(context('update', ['users:update', 'users:role:update'], { role }))).toBe(true);
      }
    });
  });

  describe('OpenAPI 契约', () => {
    it('公开文档描述实际接口、权限枚举与响应，但不暴露密码哈希', async () => {
      const res = await request(app.getHttpServer()).get('/docs-json').expect(200);
      expect(res.body.paths['/auth/refresh'].post.operationId).toBe('authRefresh');
      expect(res.body.paths['/users'].get.operationId).toBe('usersList');
      expect(res.body.paths['/users/{id}'].patch.operationId).toBe('usersUpdate');
      const schemas = res.body.components.schemas;
      expect(schemas.Permission.enum).toEqual([...PERMISSIONS]);
      expect(schemas.PublicUserDto.properties).not.toHaveProperty('passwordHash');
      expect(schemas.CurrentUserDto.required).toContain('permissions');
      expect(schemas.HealthDto.properties.time.format).toBe('date-time');
      expect(schemas.CreateUserDto.properties.password.writeOnly).toBe(true);
      expect(res.body.paths['/auth/logout'].post.responses['204']).not.toHaveProperty('content');
    });

    it('健康检查仍返回状态与合法 ISO 时间', async () => {
      const res = await request(app.getHttpServer()).get('/health').expect(200);
      expect(res.body.status).toBe('ok');
      expect(new Date(res.body.time).toISOString()).toBe(res.body.time);
    });
  });

  describe('操作审计', () => {
    function auditLogs(cookie: string, query: Record<string, string | number> = {}) {
      return request(app.getHttpServer()).get('/audit-logs').set('Cookie', cookie).query(query);
    }

    function createUser(username: string, extra: Record<string, unknown> = {}) {
      return request(app.getHttpServer()).post('/users').set('Cookie', adminCookie).send({
        username,
        name: '审计测试用户',
        password: 'secret123',
        role: 'viewer',
        ...extra,
      });
    }

    function updateUser(id: number, body: object, cookie = adminCookie) {
      return request(app.getHttpServer()).patch(`/users/${id}`).set('Cookie', cookie).send(body);
    }

    it('未登录 401；editor/viewer 403；仅 admin 可查看', async () => {
      const anonymous = await request(app.getHttpServer()).get('/audit-logs').expect(401);
      expect(anonymous.body.code).toBe('AUTH_REQUIRED');

      for (const username of ['editor', 'viewer'] as const) {
        const cookie = cookies(await login(username, 'demo123').expect(200))[AUTH_COOKIE_NAME];
        const res = await auditLogs(cookie).expect(403);
        expect(res.body).toEqual({ code: 'FORBIDDEN', message: '没有权限执行该操作', statusCode: 403 });
      }

      const ok = await auditLogs(adminCookie).expect(200);
      expect(ok.body).toEqual({ items: [], total: 0, page: 1, pageSize: 10 });
    });

    it('审计接口声明 audit:read 权限，仅 admin 角色拥有', () => {
      const reflector = new Reflector();
      expect(reflector.get(PERMISSIONS_KEY, AuditController.prototype.findAll)).toEqual(['audit:read']);
      expect(ROLE_PERMISSIONS.admin).toContain('audit:read');
      for (const role of ['editor', 'viewer'] as const) {
        expect(ROLE_PERMISSIONS[role]).not.toContain('audit:read');
      }
    });

    it('新增、修改、删除用户记录操作者、对象、时间与字段前后值，不记录密码或哈希', async () => {
      const created = await createUser('test_audit_crud').expect(201);
      const id = created.body.id as number;
      const admin = await prisma.user.findUniqueOrThrow({ where: { username: 'admin' } });

      const createLogs = await auditLogs(adminCookie).expect(200);
      expect(createLogs.body).toMatchObject({ total: 1, page: 1, pageSize: 10 });
      const createdEntry = createLogs.body.items[0];
      expect(Object.keys(createdEntry).sort()).toEqual([
        'action', 'actorId', 'actorUsername', 'changes', 'createdAt',
        'id', 'targetId', 'targetLabel', 'targetType',
      ]);
      expect(createdEntry).toMatchObject({
        actorId: admin.id,
        actorUsername: 'admin',
        action: 'user.create',
        targetType: 'user',
        targetId: String(id),
        targetLabel: 'test_audit_crud',
        changes: [
          { field: 'username', after: 'test_audit_crud' },
          { field: 'name', after: '审计测试用户' },
          { field: 'role', after: 'viewer' },
          { field: 'password', changed: true },
        ],
      });
      expect(new Date(createdEntry.createdAt).toISOString()).toBe(createdEntry.createdAt);

      await updateUser(id, { name: '审计改名', role: 'editor', password: 'newpass123' }).expect(200);
      const updateLogs = await auditLogs(adminCookie).expect(200);
      expect(updateLogs.body.total).toBe(2);
      expect(updateLogs.body.items[0]).toMatchObject({
        actorUsername: 'admin',
        action: 'user.update',
        targetType: 'user',
        targetId: String(id),
        targetLabel: 'test_audit_crud',
        changes: [
          { field: 'name', before: '审计测试用户', after: '审计改名' },
          { field: 'role', before: 'viewer', after: 'editor' },
          { field: 'password', changed: true },
        ],
      });

      await request(app.getHttpServer()).delete(`/users/${id}`).set('Cookie', adminCookie).expect(204);
      const deleteLogs = await auditLogs(adminCookie).expect(200);
      expect(deleteLogs.body.total).toBe(3);
      expect(deleteLogs.body.items[0]).toMatchObject({
        actorUsername: 'admin',
        action: 'user.delete',
        targetType: 'user',
        targetId: String(id),
        targetLabel: 'test_audit_crud',
        changes: [
          { field: 'username', before: 'test_audit_crud' },
          { field: 'name', before: '审计改名' },
          { field: 'role', before: 'editor' },
        ],
      });
      // 被删除用户不复存在，但审计记录不随之删除
      expect(await prisma.user.findUnique({ where: { id } })).toBeNull();

      const rows = await prisma.auditLog.findMany();
      expect(rows).toHaveLength(3);
      const raw = JSON.stringify(rows);
      expect(raw).not.toContain('secret123');
      expect(raw).not.toContain('newpass123');
      expect(raw).not.toMatch(/\$2[aby]\$/);
      expect(raw).not.toMatch(/passwordHash/i);
      expect(JSON.stringify(deleteLogs.body)).not.toMatch(/secret123|newpass123|passwordHash/i);
    });

    it('无实际字段变化的更新与失败写操作不产生审计记录', async () => {
      const created = await createUser('test_audit_noop').expect(201);
      expect(await prisma.auditLog.count()).toBe(1);

      await updateUser(created.body.id, { name: '审计测试用户' }).expect(200);
      expect(await prisma.auditLog.count()).toBe(1);

      const adminId = await getAdminId();
      await updateUser(999999, { name: '不存在' }).expect(404);
      await updateUser(adminId, { role: 'viewer' }).expect(400);
      await updateUser(created.body.id, { name: '' }).expect(400);
      await createUser('test_audit_noop').expect(409);
      await request(app.getHttpServer()).delete(`/users/${adminId}`).set('Cookie', adminCookie).expect(400);
      await request(app.getHttpServer()).delete('/users/999999').set('Cookie', adminCookie).expect(404);
      const editorCookie = cookies(await login('editor', 'demo123').expect(200))[AUTH_COOKIE_NAME];
      await updateUser(created.body.id, { name: '越权修改' }, editorCookie).expect(403);

      expect(await prisma.auditLog.count()).toBe(1);
      expect((await auditLogs(adminCookie).expect(200)).body.total).toBe(1);
    });

    it.each(USER_ROLES)('%s 个人中心改资料、改密与退出其他会话均记录且不泄露密码、哈希或令牌', async (role) => {
      const user = await createTestUser(`test_audit_profile_${role}`, role);
      await prisma.auditLog.deleteMany();
      const pair = cookies(await login(user.username, 'test123').expect(200));
      const otherPair = cookies(await login(user.username, 'test123').expect(200));

      // 姓名未变化不产生审计
      await request(app.getHttpServer()).patch('/auth/profile').set('Cookie', pair[AUTH_COOKIE_NAME])
        .send({ name: '测试鉴权用户' }).expect(200);
      expect(await prisma.auditLog.count()).toBe(0);

      await request(app.getHttpServer()).patch('/auth/profile').set('Cookie', pair[AUTH_COOKIE_NAME])
        .send({ name: '审计新名' }).expect(200);
      await request(app.getHttpServer()).delete('/auth/sessions/others')
        .set('Cookie', pair[AUTH_COOKIE_NAME]).expect(204);
      // 没有其他会话时重复调用不新增记录
      await request(app.getHttpServer()).delete('/auth/sessions/others')
        .set('Cookie', pair[AUTH_COOKIE_NAME]).expect(204);
      const passwordRes = await request(app.getHttpServer()).post('/auth/password')
        .set('Cookie', pair[AUTH_COOKIE_NAME])
        .send({ currentPassword: 'test123', newPassword: 'newpass123' }).expect(204);
      expect(passwordRes.headers['set-cookie']).toHaveLength(2);

      const res = await auditLogs(adminCookie).expect(200);
      expect(res.body.total).toBe(3);
      const [passwordEntry, revokeEntry, profileEntry] = res.body.items;
      expect(profileEntry).toMatchObject({
        actorId: user.id,
        actorUsername: user.username,
        action: 'profile.update',
        targetType: 'user',
        targetId: String(user.id),
        targetLabel: user.username,
        changes: [{ field: 'name', before: '测试鉴权用户', after: '审计新名' }],
      });
      expect(revokeEntry).toMatchObject({
        actorId: user.id,
        actorUsername: user.username,
        action: 'session.revoke_others',
        targetType: 'session',
        targetId: null,
        targetLabel: '其他登录会话',
        changes: [{ field: 'revokedOtherSessions', after: '1' }],
      });
      expect(passwordEntry).toMatchObject({
        actorId: user.id,
        actorUsername: user.username,
        action: 'password.change',
        targetType: 'user',
        targetId: String(user.id),
        targetLabel: user.username,
        changes: [{ field: 'password', changed: true }],
      });

      const rows = JSON.stringify(await prisma.auditLog.findMany());
      const body = JSON.stringify(res.body);
      const secrets = [
        'test123',
        'newpass123',
        pair[AUTH_COOKIE_NAME].split('=')[1],
        pair[REFRESH_COOKIE_NAME].split('=')[1],
        otherPair[AUTH_COOKIE_NAME].split('=')[1],
        otherPair[REFRESH_COOKIE_NAME].split('=')[1],
      ];
      for (const text of [rows, body]) {
        expect(text).not.toMatch(/\$2[aby]\$/);
        expect(text).not.toMatch(/passwordHash/i);
        for (const secret of secrets) {
          expect(text).not.toContain(secret);
        }
      }
    });

    it('审计写入失败时新增、修改、删除用户及其会话撤销整体回滚', async () => {      const existing = await createTestUser('test_audit_rollback_crud');
      const pair = cookies(await login(existing.username, 'test123').expect(200));
      const beforeUser = await prisma.user.findUniqueOrThrow({ where: { id: existing.id } });
      const beforeSessions = await prisma.authSession.findMany({
        where: { userId: existing.id }, orderBy: { id: 'asc' },
      });
      await prisma.auditLog.deleteMany();
      expect(app.get(ConfigService).get('DATABASE_URL')).toBe('file:./dev.test.db');
      await prisma.$executeRawUnsafe(`CREATE TRIGGER test_audit_failure BEFORE INSERT ON "AuditLog"
        BEGIN SELECT RAISE(ABORT, 'test audit failure'); END`);
      try {
        await createUser('test_audit_rollback_new').expect(500);
        expect(await prisma.user.findUnique({ where: { username: 'test_audit_rollback_new' } })).toBeNull();
        await updateUser(existing.id, { name: '回滚姓名', password: 'newpass123' }).expect(500);
        await request(app.getHttpServer()).delete(`/users/${existing.id}`).set('Cookie', adminCookie).expect(500);
      } finally {
        await prisma.$executeRawUnsafe('DROP TRIGGER test_audit_failure');
      }
      expect(await prisma.auditLog.count()).toBe(0);
      expect(await prisma.user.findUniqueOrThrow({ where: { id: existing.id } })).toEqual(beforeUser);
      expect(await prisma.authSession.findMany({
        where: { userId: existing.id }, orderBy: { id: 'asc' },
      })).toEqual(beforeSessions);
      await profile(pair[AUTH_COOKIE_NAME]).expect(200);
      await login(existing.username, 'test123').expect(200);
      await login(existing.username, 'newpass123').expect(401);

      // 故障移除后重试成功并生成审计
      await updateUser(existing.id, { name: '恢复更新' }).expect(200);
      expect(await prisma.auditLog.count()).toBe(1);
    });

    it('审计写入失败时改密和退出其他会话整体回滚', async () => {
      const user = await createTestUser('test_audit_rollback_password');
      const pair = cookies(await login(user.username, 'test123').expect(200));
      const otherPair = cookies(await login(user.username, 'test123').expect(200));
      const beforeUser = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      const beforeSessions = await prisma.authSession.findMany({
        where: { userId: user.id }, orderBy: { id: 'asc' },
      });
      await prisma.auditLog.deleteMany();
      await prisma.$executeRawUnsafe(`CREATE TRIGGER test_audit_failure BEFORE INSERT ON "AuditLog"
        BEGIN SELECT RAISE(ABORT, 'test audit failure'); END`);
      try {
        const passwordRes = await request(app.getHttpServer()).post('/auth/password')
          .set('Cookie', pair[AUTH_COOKIE_NAME])
          .send({ currentPassword: 'test123', newPassword: 'newpass123' }).expect(500);
        expect(passwordRes.body).toEqual({
          code: 'INTERNAL_ERROR', message: '服务器内部错误', statusCode: 500,
        });
        expect(passwordRes.headers['set-cookie']).toBeUndefined();
        await request(app.getHttpServer()).delete('/auth/sessions/others')
          .set('Cookie', pair[AUTH_COOKIE_NAME]).expect(500);
      } finally {
        await prisma.$executeRawUnsafe('DROP TRIGGER test_audit_failure');
      }
      expect(await prisma.auditLog.count()).toBe(0);
      expect(await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).toEqual(beforeUser);
      expect(await prisma.authSession.findMany({
        where: { userId: user.id }, orderBy: { id: 'asc' },
      })).toEqual(beforeSessions);
      await profile(pair[AUTH_COOKIE_NAME]).expect(200);
      await profile(otherPair[AUTH_COOKIE_NAME]).expect(200);
      await login(user.username, 'test123').expect(200);
      await login(user.username, 'newpass123').expect(401);
    });

    it('审计写入失败时本人资料修改整体回滚', async () => {
      const user = await createTestUser('test_audit_rollback_profile');
      const pair = cookies(await login(user.username, 'test123').expect(200));
      const before = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
      await prisma.auditLog.deleteMany();
      await prisma.$executeRawUnsafe(`CREATE TRIGGER test_audit_failure BEFORE INSERT ON "AuditLog"
        BEGIN SELECT RAISE(ABORT, 'test audit failure'); END`);
      try {
        await request(app.getHttpServer()).patch('/auth/profile').set('Cookie', pair[AUTH_COOKIE_NAME])
          .send({ name: '回滚姓名' }).expect(500);
      } finally {
        await prisma.$executeRawUnsafe('DROP TRIGGER test_audit_failure');
      }
      expect(await prisma.auditLog.count()).toBe(0);
      expect(await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).toEqual(before);
      await profile(pair[AUTH_COOKIE_NAME]).expect(200);

      // 故障移除后可重试成功并生成审计
      await request(app.getHttpServer()).patch('/auth/profile').set('Cookie', pair[AUTH_COOKIE_NAME])
        .send({ name: '恢复姓名' }).expect(200);
      expect(await prisma.auditLog.count()).toBe(1);
      expect((await auditLogs(adminCookie).expect(200)).body.items[0]).toMatchObject({
        action: 'profile.update',
        actorId: user.id,
        actorUsername: user.username,
        changes: [{ field: 'name', before: before.name, after: '恢复姓名' }],
      });
    });

    it('管理员分页按时间倒序，支持按动作、操作者与对象类型筛选', async () => {
      const alice = await createUser('test_audit_alice').expect(201);
      await updateUser(alice.body.id, { name: '爱丽丝改名' }).expect(200);
      const bob = await createUser('test_audit_bob').expect(201);
      await request(app.getHttpServer()).delete(`/users/${bob.body.id}`).set('Cookie', adminCookie).expect(204);
      await createUser('test_auditor', { role: 'admin' }).expect(201);
      const auditorPair = cookies(await login('test_auditor', 'secret123').expect(200));
      await updateUser(alice.body.id, { role: 'editor' }, auditorPair[AUTH_COOKIE_NAME]).expect(200);
      const editorPair = cookies(await login('editor', 'demo123').expect(200));
      await login('editor', 'demo123').expect(200);
      await request(app.getHttpServer()).delete('/auth/sessions/others')
        .set('Cookie', editorPair[AUTH_COOKIE_NAME]).expect(204);

      const all = await auditLogs(adminCookie, { pageSize: 100 }).expect(200);
      expect(all.body.total).toBe(7);
      const ids = all.body.items.map((item: { id: number }) => item.id);
      expect(ids).toEqual([...ids].sort((a, b) => b - a));
      expect(all.body.items[0]).toMatchObject({
        action: 'session.revoke_others', actorUsername: 'editor',
      });

      const page1 = await auditLogs(adminCookie, { page: 1, pageSize: 3 }).expect(200);
      const page2 = await auditLogs(adminCookie, { page: 2, pageSize: 3 }).expect(200);
      const page3 = await auditLogs(adminCookie, { page: 3, pageSize: 3 }).expect(200);
      const page4 = await auditLogs(adminCookie, { page: 4, pageSize: 3 }).expect(200);
      expect(page1.body).toMatchObject({ page: 1, pageSize: 3, total: 7 });
      expect(page1.body.items.map((item: { id: number }) => item.id)).toEqual(ids.slice(0, 3));
      expect(page2.body.items.map((item: { id: number }) => item.id)).toEqual(ids.slice(3, 6));
      expect(page3.body.items.map((item: { id: number }) => item.id)).toEqual(ids.slice(6));
      expect(page4.body.items).toEqual([]);

      const creates = await auditLogs(adminCookie, { action: 'user.create', pageSize: 100 }).expect(200);
      expect(creates.body.total).toBe(3);
      expect(creates.body.items.every((item: { action: string }) => item.action === 'user.create')).toBe(true);

      const byActionAndActor = await auditLogs(adminCookie, {
        action: 'user.update', actor: 'test_auditor',
      }).expect(200);
      expect(byActionAndActor.body.total).toBe(1);
      expect(byActionAndActor.body.items[0]).toMatchObject({
        actorUsername: 'test_auditor',
        targetLabel: 'test_audit_alice',
        changes: [{ field: 'role', before: 'viewer', after: 'editor' }],
      });

      const byActor = await auditLogs(adminCookie, { actor: 'test_auditor' }).expect(200);
      expect(byActor.body.total).toBe(1);
      expect(byActor.body.items[0].actorUsername).toBe('test_auditor');
      const adminLogs = await auditLogs(adminCookie, { actor: 'adm' }).expect(200);
      expect(adminLogs.body.total).toBe(5);
      expect(adminLogs.body.items.every(
        (item: { actorUsername: string }) => item.actorUsername === 'admin',
      )).toBe(true);

      const sessions = await auditLogs(adminCookie, { targetType: 'session' }).expect(200);
      expect(sessions.body.total).toBe(1);
      expect(sessions.body.items[0]).toMatchObject({
        action: 'session.revoke_others',
        targetType: 'session',
        targetId: null,
      });
    });

    it('非法筛选与分页参数返回 400 VALIDATION_FAILED 并合并提示', async () => {
      const res = await auditLogs(adminCookie, {
        page: 0,
        pageSize: 101,
        action: 'hack',
        targetType: 'team',
        actor: 'a'.repeat(51),
      }).expect(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      expect(res.body.statusCode).toBe(400);
      for (const message of [
        'page 最小为 1', 'pageSize 最大为 100', '动作不合法', '对象类型不合法', '操作者最多 50 个字符',
      ]) {
        expect(res.body.message).toContain(message);
      }
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('Swagger 描述审计接口、筛选参数与响应，不暴露密码字段', async () => {
      const res = await request(app.getHttpServer()).get('/docs-json').expect(200);
      const operation = res.body.paths['/audit-logs'].get;
      expect(operation.operationId).toBe('auditLogsList');
      expect(operation.tags).toEqual(['audit']);
      expect(operation.responses['200'].content['application/json'].schema.$ref)
        .toBe('#/components/schemas/PaginatedAuditLogsDto');
      expect(operation.responses['401']).toBeDefined();
      expect(operation.responses['403']).toBeDefined();
      expect(operation.security).toEqual(expect.arrayContaining([{ accessToken: [] }, { bearerAuth: [] }]));
      expect(operation.parameters.map((parameter: { name: string }) => parameter.name).sort())
        .toEqual(['action', 'actor', 'page', 'pageSize', 'targetType']);

      const schemas = res.body.components.schemas;
      expect(schemas.AuditLogDto.required.slice().sort()).toEqual([
        'action', 'actorId', 'actorUsername', 'changes', 'createdAt',
        'id', 'targetId', 'targetLabel', 'targetType',
      ].sort());
      expect(schemas.AuditLogDto.properties.action.allOf).toEqual([{ $ref: '#/components/schemas/AuditAction' }]);
      expect(schemas.AuditLogDto.properties.targetType.allOf).toEqual([{ $ref: '#/components/schemas/AuditTargetType' }]);
      expect(schemas.AuditAction.enum).toEqual([...AUDIT_ACTIONS]);
      expect(schemas.AuditTargetType.enum).toEqual([...AUDIT_TARGET_TYPES]);
      expect(schemas.AuditLogDto.properties.targetId.nullable).toBe(true);
      expect(schemas.AuditLogDto.properties.changes.items.$ref).toBe('#/components/schemas/AuditChangeDto');
      expect(schemas.AuditLogDto.properties.createdAt.format).toBe('date-time');
      expect(schemas.AuditLogDto.properties).not.toHaveProperty('password');
      expect(schemas.AuditLogDto.properties).not.toHaveProperty('passwordHash');
      expect(schemas.Permission.enum).toContain('audit:read');
    });
  });

  describe('库存管理', () => {
    function createProduct(cookie: string = adminCookie, overrides: Record<string, unknown> = {}) {
      return request(app.getHttpServer()).post('/inventory/products').set('Cookie', cookie).send({
        sku: 'SKU-TEST-1', name: '测试商品', unit: '件', ...overrides,
      });
    }

    function createWarehouse(cookie: string = adminCookie, overrides: Record<string, unknown> = {}) {
      return request(app.getHttpServer()).post('/inventory/warehouses').set('Cookie', cookie).send({
        code: 'WH-TEST-1', name: '测试仓', ...overrides,
      });
    }

    async function seedMaster() {
      const product = await createProduct().expect(201);
      const warehouse = await createWarehouse().expect(201);
      return {
        product: product.body as { id: number; sku: string; name: string },
        warehouse: warehouse.body as { id: number; code: string; name: string },
      };
    }

    function createOrder(body: object, cookie: string = adminCookie) {
      return request(app.getHttpServer()).post('/inventory/orders').set('Cookie', cookie).send(body);
    }

    function completeOrder(id: number, cookie: string = adminCookie) {
      return request(app.getHttpServer()).post(`/inventory/orders/${id}/complete`).set('Cookie', cookie);
    }

    function cancelOrder(id: number, cookie: string = adminCookie) {
      return request(app.getHttpServer()).post(`/inventory/orders/${id}/cancel`).set('Cookie', cookie);
    }

    function getAs(cookie: string, path: string) {
      return request(app.getHttpServer()).get(path).set('Cookie', cookie);
    }

    function writeAs(cookie: string, method: 'post' | 'patch' | 'delete', path: string, body?: object) {
      const server = request(app.getHttpServer());
      const req = method === 'post' ? server.post(path) : method === 'patch' ? server.patch(path) : server.delete(path);
      return body === undefined ? req.set('Cookie', cookie) : req.set('Cookie', cookie).send(body);
    }

    async function stockQuantity(productId: number, warehouseId: number): Promise<number> {
      const row = await prisma.stock.findUniqueOrThrow({
        where: { productId_warehouseId: { productId, warehouseId } },
      });
      return row.quantity;
    }

    it('未登录 401；editor/viewer 可读但写接口 403；读/写权限点声明正确', async () => {
      const { product, warehouse } = await seedMaster();
      const anonymous = await request(app.getHttpServer()).get('/inventory/products').expect(401);
      expect(anonymous.body.code).toBe('AUTH_REQUIRED');

      const reflector = new Reflector();
      expect(reflector.get(PERMISSIONS_KEY, ProductsController.prototype.findAll)).toEqual(['inventory:read']);
      expect(reflector.get(PERMISSIONS_KEY, ProductsController.prototype.create)).toEqual(['inventory:manage']);
      expect(reflector.get(PERMISSIONS_KEY, WarehousesController.prototype.update)).toEqual(['inventory:manage']);
      expect(reflector.get(PERMISSIONS_KEY, StockController.prototype.stock)).toEqual(['inventory:read']);
      expect(reflector.get(PERMISSIONS_KEY, StockController.prototype.ledger)).toEqual(['inventory:read']);
      expect(reflector.get(PERMISSIONS_KEY, StockOrdersController.prototype.findAll)).toEqual(['inventory:read']);
      expect(reflector.get(PERMISSIONS_KEY, StockOrdersController.prototype.complete)).toEqual(['inventory:manage']);
      expect(reflector.get(PERMISSIONS_KEY, StockOrdersController.prototype.cancel)).toEqual(['inventory:manage']);

      for (const username of ['editor', 'viewer'] as const) {
        const cookie = cookies(await login(username, 'demo123').expect(200))[AUTH_COOKIE_NAME];
        for (const path of [
          '/inventory/products', '/inventory/warehouses', '/inventory/stock', '/inventory/ledger', '/inventory/orders',
        ]) {
          await getAs(cookie, path).expect(200);
        }
        const writes: ['post' | 'patch' | 'delete', string, object | undefined][] = [
          ['post', '/inventory/products', { sku: 'SKU-DENY', name: '无权限', unit: '件' }],
          ['patch', `/inventory/products/${product.id}`, { name: '无权限' }],
          ['delete', `/inventory/products/${product.id}`, undefined],
          ['post', '/inventory/warehouses', { code: 'WH-DENY', name: '无权限' }],
          ['patch', `/inventory/warehouses/${warehouse.id}`, { name: '无权限' }],
          ['delete', `/inventory/warehouses/${warehouse.id}`, undefined],
          ['post', '/inventory/orders', {
            type: 'inbound', warehouseId: warehouse.id, lines: [{ productId: product.id, quantity: 1 }],
          }],
          ['post', '/inventory/orders/999/complete', undefined],
          ['post', '/inventory/orders/999/cancel', undefined],
        ];
        for (const [method, path, body] of writes) {
          const res = await writeAs(cookie, method, path, body);
          expect(res.status).toBe(403);
          expect(res.body).toEqual({ code: 'FORBIDDEN', message: '没有权限执行该操作', statusCode: 403 });
        }
      }
    });

    it('Swagger 描述库存接口、枚举与响应 schema', async () => {
      const res = await request(app.getHttpServer()).get('/docs-json').expect(200);
      const doc = res.body;
      for (const [path, method, operationId, status, schema] of [
        ['/inventory/products', 'get', 'inventoryProductsList', '200', 'PaginatedProductsDto'],
        ['/inventory/products', 'post', 'inventoryProductsCreate', '201', 'ProductDto'],
        ['/inventory/products/{id}', 'patch', 'inventoryProductsUpdate', '200', 'ProductDto'],
        ['/inventory/warehouses', 'get', 'inventoryWarehousesList', '200', 'PaginatedWarehousesDto'],
        ['/inventory/stock', 'get', 'inventoryStockList', '200', 'PaginatedStockDto'],
        ['/inventory/orders', 'get', 'inventoryOrdersList', '200', 'PaginatedStockOrdersDto'],
        ['/inventory/orders/{id}', 'get', 'inventoryOrdersDetail', '200', 'StockOrderDto'],
        ['/inventory/orders', 'post', 'inventoryOrdersCreate', '201', 'StockOrderDto'],
        ['/inventory/orders/{id}/complete', 'post', 'inventoryOrdersComplete', '200', 'StockOrderDto'],
        ['/inventory/orders/{id}/cancel', 'post', 'inventoryOrdersCancel', '200', 'StockOrderDto'],
        ['/inventory/ledger', 'get', 'inventoryLedgerList', '200', 'PaginatedStockLedgerDto'],
      ] as const) {
        const operation = doc.paths[path][method];
        expect(operation.operationId).toBe(operationId);
        expect(operation.tags).toEqual(['inventory']);
        expect(operation.responses['401']).toBeDefined();
        expect(operation.responses[status].content['application/json'].schema.$ref)
          .toBe(`#/components/schemas/${schema}`);
        expect(operation.security).toEqual(expect.arrayContaining([{ accessToken: [] }, { bearerAuth: [] }]));
      }
      expect(doc.paths['/inventory/products/{id}'].delete.responses['204'].content).toBeUndefined();
      expect(doc.paths['/inventory/warehouses/{id}'].delete.responses['204'].content).toBeUndefined();
      const schemas = doc.components.schemas;
      expect(schemas.Permission.enum).toEqual(expect.arrayContaining(['inventory:read', 'inventory:manage']));
      expect(schemas.OrderType.enum).toEqual(['inbound', 'outbound']);
      expect(schemas.OrderStatus.enum).toEqual(['DRAFT', 'COMPLETED', 'CANCELLED']);
      expect(schemas.StockOrderDto.properties.type.allOf).toEqual([{ $ref: '#/components/schemas/OrderType' }]);
      expect(schemas.StockOrderDto.properties.status.allOf).toEqual([{ $ref: '#/components/schemas/OrderStatus' }]);
      expect(schemas.CreateStockOrderDto.required).toEqual(expect.arrayContaining(['type', 'warehouseId', 'lines']));
      expect(schemas.StockLedgerDto.properties.quantity.description).toContain('入库为正');
    });

    it('商品可新增、搜索、更新与删除，重名 SKU 409，被单据/库存引用后禁止删除', async () => {
      const created = await createProduct().expect(201);
      expect(created.body).toMatchObject({ sku: 'SKU-TEST-1', name: '测试商品', unit: '件', active: true });
      expect(Object.keys(created.body).sort()).toEqual(['active', 'createdAt', 'id', 'name', 'sku', 'unit']);

      const duplicate = await createProduct().expect(409);
      expect(duplicate.body).toEqual({ code: 'SKU_TAKEN', message: 'SKU 已存在', statusCode: 409 });

      const searched = await getAs(adminCookie, `/inventory/products?search=${encodeURIComponent('测试')}`).expect(200);
      expect(searched.body).toMatchObject({ total: 1, page: 1, pageSize: 10 });
      expect(searched.body.items[0].sku).toBe('SKU-TEST-1');

      const invalid = await createProduct(adminCookie, { sku: 'x', name: '', unit: '' }).expect(400);
      expect(invalid.body.code).toBe('VALIDATION_FAILED');
      expect(invalid.body.message).toContain('SKU 至少 2 个字符');
      expect(invalid.body.message).toContain('名称不能为空');

      const trimmed = await createProduct(adminCookie, {
        sku: ' SKU-TRIM ', name: ' 去空格商品 ', unit: ' 件 ',
      }).expect(201);
      expect(trimmed.body).toMatchObject({ sku: 'SKU-TRIM', name: '去空格商品', unit: '件' });
      const blank = await createProduct(adminCookie, { sku: 'SKU-BLANK', name: '   ', unit: '件' }).expect(400);
      expect(blank.body.code).toBe('VALIDATION_FAILED');
      const [raceA, raceB] = await Promise.all([
        createProduct(adminCookie, { sku: 'SKU-RACE', name: '并发商品1', unit: '件' }),
        createProduct(adminCookie, { sku: 'SKU-RACE', name: '并发商品2', unit: '件' }),
      ]);
      expect([raceA.status, raceB.status].sort()).toEqual([201, 409]);
      expect([raceA, raceB].find((res) => res.status === 409)!.body.code).toBe('SKU_TAKEN');

      // 无实际变化的更新不写审计
      await writeAs(adminCookie, 'patch', `/inventory/products/${created.body.id}`, { name: '测试商品' }).expect(200);
      expect(await prisma.auditLog.count({ where: { action: 'product.update' } })).toBe(0);

      const updated = await writeAs(adminCookie, 'patch', `/inventory/products/${created.body.id}`, {
        name: '改名商品', unit: '箱', active: false,
      }).expect(200);
      expect(updated.body).toMatchObject({ sku: 'SKU-TEST-1', name: '改名商品', unit: '箱', active: false });
      const updateLog = await prisma.auditLog.findFirstOrThrow({ where: { action: 'product.update' } });
      expect(updateLog).toMatchObject({
        actorUsername: 'admin', targetType: 'product', targetId: String(created.body.id), targetLabel: 'SKU-TEST-1',
      });
      expect(JSON.parse(updateLog.changes)).toEqual([
        { field: 'name', before: '测试商品', after: '改名商品' },
        { field: 'unit', before: '件', after: '箱' },
        { field: 'active', before: 'true', after: 'false' },
      ]);

      const unused = await createProduct(adminCookie, { sku: 'SKU-UNUSED', name: '未使用商品', unit: '件' }).expect(201);
      await writeAs(adminCookie, 'delete', `/inventory/products/${unused.body.id}`).expect(204);
      const missing = await writeAs(adminCookie, 'delete', `/inventory/products/${unused.body.id}`).expect(404);
      expect(missing.body.code).toBe('PRODUCT_NOT_FOUND');
      expect(await prisma.auditLog.count({
        where: { action: 'product.delete', targetId: String(unused.body.id) },
      })).toBe(1);

      await writeAs(adminCookie, 'patch', `/inventory/products/${created.body.id}`, { active: true }).expect(200);
      const warehouse = await createWarehouse().expect(201);
      const order = await createOrder({
        type: 'inbound', warehouseId: warehouse.body.id, lines: [{ productId: created.body.id, quantity: 2 }],
      }).expect(201);
      const inUse = await writeAs(adminCookie, 'delete', `/inventory/products/${created.body.id}`).expect(409);
      expect(inUse.body).toEqual({
        code: 'PRODUCT_IN_USE', message: '商品已被库存或单据引用，无法删除', statusCode: 409,
      });
      await completeOrder(order.body.id).expect(200);
      const inUseAfterComplete = await writeAs(adminCookie, 'delete', `/inventory/products/${created.body.id}`).expect(409);
      expect(inUseAfterComplete.body.code).toBe('PRODUCT_IN_USE');
    });

    it('仓库可新增、搜索、更新与删除，重复编码 409，被单据引用后禁止删除', async () => {
      const created = await createWarehouse().expect(201);
      expect(created.body).toMatchObject({ code: 'WH-TEST-1', name: '测试仓', active: true });
      expect(Object.keys(created.body).sort()).toEqual(['active', 'code', 'createdAt', 'id', 'name']);

      const duplicate = await createWarehouse().expect(409);
      expect(duplicate.body).toEqual({ code: 'WAREHOUSE_CODE_TAKEN', message: '仓库编码已存在', statusCode: 409 });
      const searched = await getAs(adminCookie, `/inventory/warehouses?search=${encodeURIComponent('测试')}`).expect(200);
      expect(searched.body.total).toBe(1);
      const trimmedWarehouse = await createWarehouse(adminCookie, {
        code: ' WH-TRIM ', name: ' 去空格仓 ',
      }).expect(201);
      expect(trimmedWarehouse.body).toMatchObject({ code: 'WH-TRIM', name: '去空格仓' });
      const [raceA, raceB] = await Promise.all([
        createWarehouse(adminCookie, { code: 'WH-RACE', name: '并发仓1' }),
        createWarehouse(adminCookie, { code: 'WH-RACE', name: '并发仓2' }),
      ]);
      expect([raceA.status, raceB.status].sort()).toEqual([201, 409]);
      expect([raceA, raceB].find((res) => res.status === 409)!.body.code).toBe('WAREHOUSE_CODE_TAKEN');

      const updated = await writeAs(adminCookie, 'patch', `/inventory/warehouses/${created.body.id}`, {
        name: '改名仓', active: false,
      }).expect(200);
      expect(updated.body).toMatchObject({ code: 'WH-TEST-1', name: '改名仓', active: false });
      const updateLog = await prisma.auditLog.findFirstOrThrow({ where: { action: 'warehouse.update' } });
      expect(JSON.parse(updateLog.changes)).toEqual([
        { field: 'name', before: '测试仓', after: '改名仓' },
        { field: 'active', before: 'true', after: 'false' },
      ]);

      const unused = await createWarehouse(adminCookie, { code: 'WH-UNUSED', name: '未使用仓' }).expect(201);
      await writeAs(adminCookie, 'delete', `/inventory/warehouses/${unused.body.id}`).expect(204);
      expect((await writeAs(adminCookie, 'delete', `/inventory/warehouses/${unused.body.id}`).expect(404)).body.code)
        .toBe('WAREHOUSE_NOT_FOUND');

      await writeAs(adminCookie, 'patch', `/inventory/warehouses/${created.body.id}`, { active: true }).expect(200);
      const product = await createProduct().expect(201);
      const order = await createOrder({
        type: 'inbound', warehouseId: created.body.id, lines: [{ productId: product.body.id, quantity: 1 }],
      }).expect(201);
      const inUse = await writeAs(adminCookie, 'delete', `/inventory/warehouses/${created.body.id}`).expect(409);
      expect(inUse.body).toEqual({
        code: 'WAREHOUSE_IN_USE', message: '仓库已被库存或单据引用，无法删除', statusCode: 409,
      });
      await completeOrder(order.body.id).expect(200);
    });

    it('创建草稿校验商品/仓库与明细，草稿不影响库存并写审计', async () => {
      const { product, warehouse } = await seedMaster();
      const empty = await createOrder({ type: 'inbound', warehouseId: warehouse.id, lines: [] }).expect(400);
      expect(empty.body.code).toBe('VALIDATION_FAILED');
      const badQty = await createOrder({
        type: 'outbound', warehouseId: warehouse.id, lines: [{ productId: product.id, quantity: 0 }],
      }).expect(400);
      expect(badQty.body.code).toBe('VALIDATION_FAILED');
      const tooLarge = await createOrder({
        type: 'outbound', warehouseId: warehouse.id, lines: [{ productId: product.id, quantity: 1_000_001 }],
      }).expect(400);
      expect(tooLarge.body.code).toBe('VALIDATION_FAILED');
      expect(tooLarge.body.message).toContain('数量最大为 1000000');
      const duplicate = await createOrder({
        type: 'inbound', warehouseId: warehouse.id,
        lines: [{ productId: product.id, quantity: 1 }, { productId: product.id, quantity: 2 }],
      }).expect(400);
      expect(duplicate.body).toEqual({
        code: 'VALIDATION_FAILED', message: '同一单据不能重复选择相同商品', statusCode: 400,
      });
      expect((await createOrder({
        type: 'inbound', warehouseId: 99999, lines: [{ productId: product.id, quantity: 1 }],
      }).expect(404)).body.code).toBe('WAREHOUSE_NOT_FOUND');
      expect((await createOrder({
        type: 'inbound', warehouseId: warehouse.id, lines: [{ productId: 99999, quantity: 1 }],
      }).expect(404)).body.code).toBe('PRODUCT_NOT_FOUND');

      await writeAs(adminCookie, 'patch', `/inventory/products/${product.id}`, { active: false }).expect(200);
      const inactiveProduct = await createOrder({
        type: 'inbound', warehouseId: warehouse.id, lines: [{ productId: product.id, quantity: 1 }],
      }).expect(400);
      expect(inactiveProduct.body.code).toBe('MASTER_DATA_INACTIVE');
      expect(inactiveProduct.body.message).toContain('已停用');
      await writeAs(adminCookie, 'patch', `/inventory/products/${product.id}`, { active: true }).expect(200);
      await writeAs(adminCookie, 'patch', `/inventory/warehouses/${warehouse.id}`, { active: false }).expect(200);
      const inactiveWarehouse = await createOrder({
        type: 'inbound', warehouseId: warehouse.id, lines: [{ productId: product.id, quantity: 1 }],
      }).expect(400);
      expect(inactiveWarehouse.body.code).toBe('MASTER_DATA_INACTIVE');
      await writeAs(adminCookie, 'patch', `/inventory/warehouses/${warehouse.id}`, { active: true }).expect(200);

      const order = await createOrder({
        type: 'inbound', warehouseId: warehouse.id, remark: ' 首批入库 ',
        lines: [{ productId: product.id, quantity: 10 }],
      }).expect(201);
      expect(order.body.orderNo).toMatch(/^IN-\d{6}$/);
      expect(order.body).toMatchObject({
        type: 'inbound', status: 'DRAFT', warehouseId: warehouse.id,
        warehouseCode: 'WH-TEST-1', warehouseName: '测试仓', remark: '首批入库',
        createdByUsername: 'admin', completedAt: null, completedByUsername: null,
        cancelledAt: null, cancelledByUsername: null,
      });
      expect(order.body.lines).toEqual([{
        id: expect.any(Number), productId: product.id, productSku: 'SKU-TEST-1',
        productName: '测试商品', productUnit: '件', quantity: 10,
      }]);
      expect(await prisma.stock.count()).toBe(0);
      expect(await prisma.stockLedger.count()).toBe(0);
      const createLog = await prisma.auditLog.findFirstOrThrow({ where: { action: 'stock_order.create' } });
      expect(createLog).toMatchObject({
        actorUsername: 'admin', targetType: 'stock_order', targetId: String(order.body.id), targetLabel: order.body.orderNo,
      });
      expect(JSON.parse(createLog.changes)).toEqual([
        { field: 'orderNo', after: order.body.orderNo },
        { field: 'type', after: 'inbound' },
        { field: 'warehouse', after: 'WH-TEST-1 测试仓' },
        { field: 'lines', after: 'SKU-TEST-1 × 10' },
        { field: 'remark', after: '首批入库' },
      ]);
    });

    it('入库完成在同一事务更新库存、写流水与审计，非草稿不可重复操作', async () => {
      const { product, warehouse } = await seedMaster();
      const order = await createOrder({
        type: 'inbound', warehouseId: warehouse.id, lines: [{ productId: product.id, quantity: 10 }],
      }).expect(201);
      const completed = await completeOrder(order.body.id).expect(200);
      expect(completed.body).toMatchObject({ status: 'COMPLETED', completedByUsername: 'admin' });
      expect(new Date(completed.body.completedAt).toISOString()).toBe(completed.body.completedAt);
      expect(await stockQuantity(product.id, warehouse.id)).toBe(10);

      const stockList = await getAs(adminCookie, `/inventory/stock?warehouseId=${warehouse.id}`).expect(200);
      expect(stockList.body).toMatchObject({ page: 1, pageSize: 10, total: 1 });
      expect(stockList.body.items[0]).toMatchObject({
        productId: product.id, productSku: 'SKU-TEST-1', productName: '测试商品', productUnit: '件',
        warehouseId: warehouse.id, warehouseCode: 'WH-TEST-1', warehouseName: '测试仓', quantity: 10,
      });
      const ledgerList = await getAs(adminCookie, `/inventory/ledger?type=inbound&productId=${product.id}`).expect(200);
      expect(ledgerList.body.total).toBe(1);
      expect(ledgerList.body.items[0]).toMatchObject({
        orderId: order.body.id, orderNo: order.body.orderNo, type: 'inbound',
        productSku: 'SKU-TEST-1', warehouseCode: 'WH-TEST-1', quantity: 10, balanceAfter: 10, operatorUsername: 'admin',
      });
      const completeLog = await prisma.auditLog.findFirstOrThrow({ where: { action: 'stock_order.complete' } });
      expect(completeLog).toMatchObject({
        actorUsername: 'admin', targetType: 'stock_order', targetId: String(order.body.id), targetLabel: order.body.orderNo,
      });
      expect(JSON.parse(completeLog.changes)).toEqual([
        { field: 'status', before: 'DRAFT', after: 'COMPLETED' },
        { field: 'lines', after: 'SKU-TEST-1 × 10' },
      ]);
      const auditList = await getAs(adminCookie, '/audit-logs?action=stock_order.complete').expect(200);
      expect(auditList.body.total).toBe(1);
      expect(auditList.body.items[0]).toMatchObject({
        action: 'stock_order.complete', targetType: 'stock_order', targetLabel: order.body.orderNo,
      });

      const repeat = await completeOrder(order.body.id).expect(409);
      expect(repeat.body).toEqual({ code: 'ORDER_STATUS_INVALID', message: '仅草稿单据可以完成', statusCode: 409 });
      const cancelCompleted = await cancelOrder(order.body.id).expect(409);
      expect(cancelCompleted.body.code).toBe('ORDER_STATUS_INVALID');
      expect(await prisma.stockLedger.count()).toBe(1);
      expect(await stockQuantity(product.id, warehouse.id)).toBe(10);
    });

    it('出库扣减库存，任一明细不足则整单回滚；草稿可取消且取消不改变库存', async () => {
      const p1 = await createProduct(adminCookie, { sku: 'SKU-A', name: '商品A', unit: '件' }).expect(201);
      const p2 = await createProduct(adminCookie, { sku: 'SKU-B', name: '商品B', unit: '件' }).expect(201);
      const wh = await createWarehouse().expect(201);
      const inbound = await createOrder({
        type: 'inbound', warehouseId: wh.body.id,
        lines: [{ productId: p1.body.id, quantity: 10 }, { productId: p2.body.id, quantity: 5 }],
      }).expect(201);
      await completeOrder(inbound.body.id).expect(200);
      expect(await stockQuantity(p1.body.id, wh.body.id)).toBe(10);
      expect(await stockQuantity(p2.body.id, wh.body.id)).toBe(5);
      const ledgerBefore = await prisma.stockLedger.count();

      const failedDraft = await createOrder({
        type: 'outbound', warehouseId: wh.body.id,
        lines: [{ productId: p1.body.id, quantity: 4 }, { productId: p2.body.id, quantity: 6 }],
      }).expect(201);
      const failed = await completeOrder(failedDraft.body.id).expect(409);
      expect(failed.body).toEqual({
        code: 'INSUFFICIENT_STOCK', message: '库存不足：SKU-B 当前 5，需要 6', statusCode: 409,
      });
      // 第一条明细已扣减的部分也必须回滚，单据仍为草稿且未写完成审计
      expect(await stockQuantity(p1.body.id, wh.body.id)).toBe(10);
      expect(await stockQuantity(p2.body.id, wh.body.id)).toBe(5);
      expect(await prisma.stockLedger.count()).toBe(ledgerBefore);
      expect((await getAs(adminCookie, `/inventory/orders/${failedDraft.body.id}`).expect(200)).body.status)
        .toBe('DRAFT');
      expect(await prisma.auditLog.count({
        where: { action: 'stock_order.complete', targetId: String(failedDraft.body.id) },
      })).toBe(0);

      const outbound = await createOrder({
        type: 'outbound', warehouseId: wh.body.id,
        lines: [{ productId: p1.body.id, quantity: 4 }, { productId: p2.body.id, quantity: 3 }],
      }).expect(201);
      expect(outbound.body.orderNo).toMatch(/^OUT-\d{6}$/);
      await completeOrder(outbound.body.id).expect(200);
      expect(await stockQuantity(p1.body.id, wh.body.id)).toBe(6);
      expect(await stockQuantity(p2.body.id, wh.body.id)).toBe(2);
      const outLedger = await prisma.stockLedger.findMany({
        where: { orderId: outbound.body.id }, orderBy: { id: 'asc' },
      });
      expect(outLedger.map((row) => ({
        productId: row.productId, quantity: row.quantity, balanceAfter: row.balanceAfter,
      }))).toEqual([
        { productId: p1.body.id, quantity: -4, balanceAfter: 6 },
        { productId: p2.body.id, quantity: -3, balanceAfter: 2 },
      ]);

      const cancelled = await cancelOrder(failedDraft.body.id).expect(200);
      expect(cancelled.body).toMatchObject({ status: 'CANCELLED', cancelledByUsername: 'admin' });
      const cancelAgain = await cancelOrder(failedDraft.body.id).expect(409);
      expect(cancelAgain.body).toEqual({ code: 'ORDER_STATUS_INVALID', message: '仅草稿单据可以取消', statusCode: 409 });
      expect((await completeOrder(failedDraft.body.id).expect(409)).body.code).toBe('ORDER_STATUS_INVALID');
      expect(await stockQuantity(p1.body.id, wh.body.id)).toBe(6);
      expect(await stockQuantity(p2.body.id, wh.body.id)).toBe(2);
      expect(await prisma.stockLedger.count()).toBe(ledgerBefore + 2);
    });

    it('并发完成同一草稿单只有一个成功；并发出库不会把库存扣成负数', async () => {
      const { product, warehouse } = await seedMaster();
      const inbound = await createOrder({
        type: 'inbound', warehouseId: warehouse.id, lines: [{ productId: product.id, quantity: 10 }],
      }).expect(201);
      await completeOrder(inbound.body.id).expect(200);

      const sameDraft = await createOrder({
        type: 'outbound', warehouseId: warehouse.id, lines: [{ productId: product.id, quantity: 1 }],
      }).expect(201);
      const sameResults = await Promise.all([completeOrder(sameDraft.body.id), completeOrder(sameDraft.body.id)]);
      expect(sameResults.map((res) => res.status).sort()).toEqual([200, 409]);
      expect(sameResults.find((res) => res.status === 409)!.body.code).toBe('ORDER_STATUS_INVALID');
      expect(await stockQuantity(product.id, warehouse.id)).toBe(9);
      expect(await prisma.stockLedger.count({ where: { orderId: sameDraft.body.id } })).toBe(1);

      const outA = await createOrder({
        type: 'outbound', warehouseId: warehouse.id, lines: [{ productId: product.id, quantity: 6 }],
      }).expect(201);
      const outB = await createOrder({
        type: 'outbound', warehouseId: warehouse.id, lines: [{ productId: product.id, quantity: 6 }],
      }).expect(201);
      const results = await Promise.all([completeOrder(outA.body.id), completeOrder(outB.body.id)]);
      expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
      expect(results.find((res) => res.status === 409)!.body.code).toBe('INSUFFICIENT_STOCK');
      expect(await stockQuantity(product.id, warehouse.id)).toBe(3);
      expect(await prisma.stockLedger.count({
        where: { orderId: { in: [outA.body.id, outB.body.id] } },
      })).toBe(1);
    });

    it('完成与取消并发只有一个成功且状态与库存一致', async () => {
      const { product, warehouse } = await seedMaster();
      const inbound = await createOrder({
        type: 'inbound', warehouseId: warehouse.id, lines: [{ productId: product.id, quantity: 5 }],
      }).expect(201);
      await completeOrder(inbound.body.id).expect(200);
      const draft = await createOrder({
        type: 'outbound', warehouseId: warehouse.id, lines: [{ productId: product.id, quantity: 2 }],
      }).expect(201);
      const results = await Promise.all([completeOrder(draft.body.id), cancelOrder(draft.body.id)]);
      expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
      expect(results.find((res) => res.status === 409)!.body.code).toBe('ORDER_STATUS_INVALID');
      const finalOrder = await getAs(adminCookie, `/inventory/orders/${draft.body.id}`).expect(200);
      if (finalOrder.body.status === 'COMPLETED') {
        expect(await stockQuantity(product.id, warehouse.id)).toBe(3);
        expect(await prisma.stockLedger.count({ where: { orderId: draft.body.id } })).toBe(1);
      } else {
        expect(finalOrder.body.status).toBe('CANCELLED');
        expect(await stockQuantity(product.id, warehouse.id)).toBe(5);
        expect(await prisma.stockLedger.count({ where: { orderId: draft.body.id } })).toBe(0);
      }
    });

    it('入库累加超过库存上限时拒绝并整单回滚', async () => {
      const { product, warehouse } = await seedMaster();
      await prisma.stock.create({
        data: { productId: product.id, warehouseId: warehouse.id, quantity: 2_147_483_640 },
      });
      const order = await createOrder({
        type: 'inbound', warehouseId: warehouse.id, lines: [{ productId: product.id, quantity: 10 }],
      }).expect(201);
      const res = await completeOrder(order.body.id).expect(400);
      expect(res.body).toEqual({
        code: 'STOCK_LIMIT_EXCEEDED', message: '库存数量超过上限：SKU-TEST-1', statusCode: 400,
      });
      expect(await stockQuantity(product.id, warehouse.id)).toBe(2_147_483_640);
      expect(await prisma.stockLedger.count()).toBe(0);
      expect((await getAs(adminCookie, `/inventory/orders/${order.body.id}`).expect(200)).body.status).toBe('DRAFT');
    });

    it('审计写入失败时完成单据整体回滚，库存、流水与状态不变且可重试', async () => {
      const { product, warehouse } = await seedMaster();
      const order = await createOrder({
        type: 'inbound', warehouseId: warehouse.id, lines: [{ productId: product.id, quantity: 5 }],
      }).expect(201);
      await prisma.auditLog.deleteMany();
      expect(app.get(ConfigService).get('DATABASE_URL')).toBe('file:./dev.test.db');
      await prisma.$executeRawUnsafe(`CREATE TRIGGER test_audit_failure BEFORE INSERT ON "AuditLog"
        BEGIN SELECT RAISE(ABORT, 'test audit failure'); END`);
      try {
        await completeOrder(order.body.id).expect(500);
      } finally {
        await prisma.$executeRawUnsafe('DROP TRIGGER test_audit_failure');
      }
      expect(await prisma.stock.count()).toBe(0);
      expect(await prisma.stockLedger.count()).toBe(0);
      expect(await prisma.auditLog.count()).toBe(0);
      expect((await getAs(adminCookie, `/inventory/orders/${order.body.id}`).expect(200)).body.status).toBe('DRAFT');

      await completeOrder(order.body.id).expect(200);
      expect(await stockQuantity(product.id, warehouse.id)).toBe(5);
      expect(await prisma.stockLedger.count()).toBe(1);
      expect(await prisma.auditLog.count({ where: { action: 'stock_order.complete' } })).toBe(1);
    });

    it('库存、单据与流水支持分页与按商品/仓库/类型/状态筛选，非法参数 400', async () => {
      const p1 = await createProduct(adminCookie, { sku: 'SKU-F1', name: '筛选商品1', unit: '件' }).expect(201);
      const p2 = await createProduct(adminCookie, { sku: 'SKU-F2', name: '筛选商品2', unit: '件' }).expect(201);
      const wh1 = await createWarehouse(adminCookie, { code: 'WH-F1', name: '筛选仓1' }).expect(201);
      const wh2 = await createWarehouse(adminCookie, { code: 'WH-F2', name: '筛选仓2' }).expect(201);
      const in1 = await createOrder({
        type: 'inbound', warehouseId: wh1.body.id,
        lines: [{ productId: p1.body.id, quantity: 10 }, { productId: p2.body.id, quantity: 5 }],
      }).expect(201);
      await completeOrder(in1.body.id).expect(200);
      const in2 = await createOrder({
        type: 'inbound', warehouseId: wh2.body.id, lines: [{ productId: p1.body.id, quantity: 20 }],
      }).expect(201);
      await completeOrder(in2.body.id).expect(200);
      const out1 = await createOrder({
        type: 'outbound', warehouseId: wh1.body.id, lines: [{ productId: p1.body.id, quantity: 4 }],
      }).expect(201);
      await completeOrder(out1.body.id).expect(200);
      const cancelled = await createOrder({
        type: 'outbound', warehouseId: wh1.body.id, lines: [{ productId: p2.body.id, quantity: 1 }],
      }).expect(201);
      await cancelOrder(cancelled.body.id).expect(200);

      const stockWh1 = await getAs(adminCookie, `/inventory/stock?warehouseId=${wh1.body.id}`).expect(200);
      expect(stockWh1.body.total).toBe(2);
      expect(stockWh1.body.items.map(
        (item: { productId: number; quantity: number }) => [item.productId, item.quantity],
      )).toEqual([[p1.body.id, 6], [p2.body.id, 5]]);
      const stockP1 = await getAs(adminCookie, `/inventory/stock?productId=${p1.body.id}`).expect(200);
      expect(stockP1.body.total).toBe(2);
      const stockPage = await getAs(adminCookie, '/inventory/stock?page=1&pageSize=1').expect(200);
      expect(stockPage.body).toMatchObject({ total: 3, page: 1, pageSize: 1 });
      expect(stockPage.body.items).toHaveLength(1);

      const ordersAll = await getAs(adminCookie, '/inventory/orders?pageSize=100').expect(200);
      expect(ordersAll.body.total).toBe(4);
      const ordersOutbound = await getAs(adminCookie, '/inventory/orders?type=outbound').expect(200);
      expect(ordersOutbound.body.total).toBe(2);
      expect(ordersOutbound.body.items.every((item: { type: string }) => item.type === 'outbound')).toBe(true);
      const ordersDraft = await getAs(adminCookie, '/inventory/orders?status=DRAFT').expect(200);
      expect(ordersDraft.body.total).toBe(0);
      const ordersCancelled = await getAs(adminCookie, '/inventory/orders?status=CANCELLED').expect(200);
      expect(ordersCancelled.body.total).toBe(1);
      expect(ordersCancelled.body.items[0].id).toBe(cancelled.body.id);
      const ordersWh2 = await getAs(adminCookie, `/inventory/orders?warehouseId=${wh2.body.id}`).expect(200);
      expect(ordersWh2.body.total).toBe(1);
      const ordersP1 = await getAs(adminCookie, `/inventory/orders?productId=${p1.body.id}`).expect(200);
      expect(ordersP1.body.total).toBe(3);
      const ordersP2 = await getAs(adminCookie, `/inventory/orders?productId=${p2.body.id}`).expect(200);
      expect(ordersP2.body.total).toBe(2);
      const ordersNotFoundProduct = await getAs(adminCookie, '/inventory/orders?productId=99999').expect(200);
      expect(ordersNotFoundProduct.body.total).toBe(0);
      const ordersPage = await getAs(adminCookie, '/inventory/orders?page=2&pageSize=2').expect(200);
      expect(ordersPage.body).toMatchObject({ total: 4, page: 2, pageSize: 2 });
      expect(ordersPage.body.items).toHaveLength(2);

      const ledgerOutbound = await getAs(adminCookie, '/inventory/ledger?type=outbound').expect(200);
      expect(ledgerOutbound.body.total).toBe(1);
      expect(ledgerOutbound.body.items[0]).toMatchObject({
        orderNo: out1.body.orderNo, quantity: -4, balanceAfter: 6,
      });
      const ledgerP1Wh1 = await getAs(
        adminCookie, `/inventory/ledger?productId=${p1.body.id}&warehouseId=${wh1.body.id}`,
      ).expect(200);
      expect(ledgerP1Wh1.body.total).toBe(2);
      const ledgerPage = await getAs(adminCookie, '/inventory/ledger?page=2&pageSize=2').expect(200);
      expect(ledgerPage.body).toMatchObject({ total: 4, page: 2, pageSize: 2 });
      expect(ledgerPage.body.items).toHaveLength(2);

      const invalidStock = await getAs(adminCookie, '/inventory/stock?page=0&productId=abc').expect(400);
      expect(invalidStock.body.code).toBe('VALIDATION_FAILED');
      const invalidOrders = await getAs(adminCookie, '/inventory/orders?type=hack&status=OPEN&pageSize=101').expect(400);
      expect(invalidOrders.body.code).toBe('VALIDATION_FAILED');
      expect(invalidOrders.body.message).toContain('单据类型不合法');
      expect(invalidOrders.body.message).toContain('单据状态不合法');
      expect(invalidOrders.body.message).toContain('pageSize 最大为 100');
      const invalidLedger = await getAs(adminCookie, '/inventory/ledger?type=move&warehouseId=0').expect(400);
      expect(invalidLedger.body.code).toBe('VALIDATION_FAILED');
    });
  });

  describe('统计与其他', () => {
    it('GET /users/stats 返回各角色数量', async () => {
      const res = await request(app.getHttpServer())
        .get('/users/stats')
        .set('Cookie', adminCookie)
        .expect(200);
      expect(res.body).toEqual({ total: 3, admin: 1, editor: 1, viewer: 1 });
    });

    it('GET /users/stats 需要登录', async () => {
      const res = await request(app.getHttpServer()).get('/users/stats');
      expect(res.status).toBe(401);
      expect(res.body.code).toBe('AUTH_REQUIRED');
    });

    it('未知路由返回统一 404 NOT_FOUND', async () => {
      const res = await request(app.getHttpServer()).get('/not-exist');
      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ code: 'NOT_FOUND', statusCode: 404 });
    });
  });
});

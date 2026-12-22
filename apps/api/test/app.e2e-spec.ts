import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import * as fc from 'fast-check';
import { USER_ROLES, type PaginatedUsers, type UserRole } from '@admin-lab/shared';
import { AppModule } from '../src/app.module';
import { ApiExceptionFilter } from '../src/common/api-exception.filter';
import { PrismaService } from '../src/prisma/prisma.service';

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
    await app.init();
    prisma = app.get(PrismaService);

    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ username: 'admin', password: 'admin123' })
      .expect(200);
    const setCookie = res.headers['set-cookie'] as unknown as string[];
    adminCookie = setCookie[0].split(';')[0];
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    // 清理每个用例创建的测试用户，保证种子数据只有 admin/editor/viewer
    await prisma.user.deleteMany({
      where: { username: { startsWith: 'test_' } },
    });
  });

  function login(username: string, password: string) {
    return request(app.getHttpServer())
      .post('/auth/login')
      .send({ username, password });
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

  describe('角色权限（RolesGuard）', () => {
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

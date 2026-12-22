import { expect, test, type Locator, type Page } from '@playwright/test';
import { AUTH_COOKIE_NAME, REFRESH_COOKIE_NAME } from '@admin-lab/shared';

// 先全选清空再逐字输入：antd 受控密码框上直接 fill 会与默认值叠加（admin123 → admin123demo123）
async function fillField(page: Page, locator: Locator, value: string) {
  await locator.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Backspace');
  await locator.pressSequentially(value);
}

async function login(page: Page, username: string, password: string) {
  await page.goto('/login', { waitUntil: 'networkidle' });
  await fillField(page, page.getByLabel(/用户名/), username);
  await fillField(page, page.getByLabel(/密码/), password);
  await page.getByRole('button', { name: /登\s*录/ }).click();
}

test.describe('Admin Lab E2E', () => {
  test('未登录访问后台页面会被重定向到登录页', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/users');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('密码错误时停留在登录页并显示后端错误提示', async ({ page }) => {
    await page.goto('/login', { waitUntil: 'networkidle' });
    await fillField(page, page.getByLabel(/密码/), 'wrong-password');
    await page.getByRole('button', { name: /登\s*录/ }).click();

    await expect(page.getByText('用户名或密码错误')).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('管理员登录后可完成新增、编辑、删除用户的完整流程', async ({ page }) => {
    await login(page, 'admin', 'admin123');
    await expect(page).toHaveURL(/\/dashboard$/);

    // 仪表盘 KPI 卡片加载完成（e2e 库初始 3 个种子用户）
    const totalCard = page.locator('.ant-card').filter({ hasText: '用户总数' });
    await expect(totalCard.locator('.ant-statistic-content')).toContainText('3');

    // 通过顶部导航进入用户管理
    await page.getByRole('link', { name: /用户管理/ }).click();
    await expect(page).toHaveURL(/\/users$/);
    await expect(page.getByRole('cell', { name: /admin/ })).toBeVisible();

    // 新增用户（右上角按钮 → 弹窗）
    await page.getByRole('button', { name: /新增用户/ }).click();
    const createModal = page.getByRole('dialog');
    await createModal.getByPlaceholder('登录账号，至少 3 个字符').fill('e2e_user');
    await createModal.getByPlaceholder('显示名称').fill('E2E 用户');
    await createModal.getByPlaceholder('至少 6 个字符').fill('e2e12345');
    await createModal.getByRole('button', { name: /新增用户/ }).click();
    await expect(page.getByRole('cell', { name: /e2e_user/ })).toBeVisible();

    // 编辑姓名（弹窗）
    const row = page.getByRole('row').filter({ hasText: 'e2e_user' });
    await row.getByRole('button', { name: /编\s*辑/ }).click();
    const editModal = page.getByRole('dialog');
    await editModal.getByRole('textbox').first().fill('E2E 改名');
    await editModal.getByRole('button', { name: /保\s*存/ }).click();
    await expect(
      page.getByRole('cell', { name: 'E2E 改名', exact: true }),
    ).toBeVisible();

    // 删除用户（Popconfirm 二次确认）
    const rowAfterEdit = page.getByRole('row').filter({ hasText: 'e2e_user' });
    await rowAfterEdit.getByRole('button', { name: /删\s*除/ }).click();
    await page
      .locator('.ant-popover')
      .filter({ hasText: '确定删除用户' })
      .getByRole('button', { name: /删\s*除/ })
      .click();
    await expect(page.getByRole('cell', { name: /e2e_user/ })).toHaveCount(0);
  });

  test('editor 登录后只读：看不到写操作入口', async ({ page }) => {
    await login(page, 'editor', 'demo123');
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.goto('/users');
    await expect(page.getByText('仅可查看用户列表')).toBeVisible();
    await expect(page.getByRole('cell', { name: /editor/ })).toBeVisible();
    await expect(page.getByRole('button', { name: '新增用户' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /编\s*辑/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /删\s*除/ })).toHaveCount(0);
  });

  test('access Cookie 缺失时通过 refresh Cookie 恢复会话并轮换令牌', async ({ page, context }) => {
    await login(page, 'admin', 'admin123');
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByText('用户总数', { exact: true })).toBeVisible();
    const before = (await context.cookies()).find((cookie) => cookie.name === REFRESH_COOKIE_NAME);
    expect(before?.httpOnly).toBe(true);
    await context.clearCookies({ name: AUTH_COOKIE_NAME });

    const refreshed = page.waitForResponse((response) =>
      response.url().endsWith('/auth/refresh') && response.request().method() === 'POST',
    );
    await page.goto('/users');
    expect((await refreshed).status()).toBe(200);
    await expect(page.getByRole('cell').filter({
      has: page.getByText('admin', { exact: true }),
    })).toBeVisible();
    const after = await context.cookies();
    expect(after.find((cookie) => cookie.name === AUTH_COOKIE_NAME)?.httpOnly).toBe(true);
    expect(after.find((cookie) => cookie.name === REFRESH_COOKIE_NAME)?.value).not.toBe(before?.value);
  });

  test('退出登录后回到登录页，且无法再直接访问后台', async ({ page, context }) => {
    await login(page, 'admin', 'admin123');
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.getByRole('button', { name: /退\s*出/ }).click();
    await expect(page).toHaveURL(/\/login$/);
    // 客户端 router.replace 还在收尾时立刻整页 goto 会被 Chromium 中断（net::ERR_ABORTED），等登录页真正渲染完再跳
    await expect(page.getByRole('button', { name: /登\s*录/ })).toBeVisible();
    expect((await context.cookies()).filter((cookie) =>
      cookie.name === AUTH_COOKIE_NAME || cookie.name === REFRESH_COOKIE_NAME,
    )).toHaveLength(0);

    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login$/);
  });
});

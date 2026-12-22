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

async function selectOption(page: Page, select: Locator, optionText: string) {
  await select.click();
  await page
    .locator('.ant-select-dropdown:visible .ant-select-item-option-content')
    .filter({ hasText: optionText })
    .first()
    .click();
}

test.describe('Admin Lab E2E', () => {
  test('未登录访问后台页面会被重定向到登录页', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/users');
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/audit');
    await expect(page).toHaveURL(/\/login$/);

    await page.goto('/inventory');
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
    const roadmapItems = page.locator('.roadmap-item');
    await expect(roadmapItems).toHaveCount(4);
    await expect(roadmapItems.nth(1)).toContainText('02');
    await expect(roadmapItems.nth(1)).toContainText('个人中心');
    await expect(roadmapItems.nth(2)).toContainText('03');
    await expect(roadmapItems.nth(2)).toContainText('操作审计');
    await expect(roadmapItems.nth(3)).toContainText('暂缓');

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

  test('操作审计记录写操作，管理员可按动作与操作者筛选且不展示密码', async ({ page, request }) => {
    const api = 'http://localhost:3101';
    expect((await request.post(`${api}/auth/login`, { data: { username: 'admin', password: 'admin123' } })).status()).toBe(200);
    const created = await request.post(`${api}/users`, {
      data: { username: 'e2e_audit_user', name: '审计操作对象', password: 'audit123', role: 'viewer' },
    });
    expect(created.status()).toBe(201);
    const user = await created.json();
    try {
      await login(page, 'admin', 'admin123');
      await expect(page).toHaveURL(/\/dashboard$/);

      // 先打开审计页加载缓存，确认新增记录可见
      await page.getByRole('link', { name: /操作审计/ }).click();
      await expect(page).toHaveURL(/\/audit$/);
      await expect(page.getByRole('heading', { name: '操作审计' })).toBeVisible();
      await expect(page.getByText('审计日志', { exact: true })).toBeVisible();
      const createRow = page.getByRole('row').filter({ hasText: 'e2e_audit_user' }).filter({ hasText: '新增用户' });
      await expect(createRow).toContainText('密码：已变更');
      await expect(createRow).not.toContainText('audit123');

      // 通过用户管理界面编辑姓名，回到审计页应因缓存失效自动出现新记录
      await page.getByRole('link', { name: /用户管理/ }).click();
      await expect(page).toHaveURL(/\/users$/);
      const row = page.getByRole('row').filter({ hasText: 'e2e_audit_user' });
      await row.getByRole('button', { name: /编\s*辑/ }).click();
      const editModal = page.getByRole('dialog');
      await editModal.getByRole('textbox').first().fill('审计改名后');
      await editModal.getByRole('button', { name: /保\s*存/ }).click();
      await expect(page.getByRole('cell', { name: '审计改名后', exact: true })).toBeVisible();

      await page.getByRole('link', { name: /操作审计/ }).click();
      await expect(page).toHaveURL(/\/audit$/);
      const updateRow = page.getByRole('row').filter({ hasText: 'e2e_audit_user' }).filter({ hasText: '修改用户' });
      await expect(updateRow).toContainText('姓名：审计操作对象 → 审计改名后');
      await expect(page.getByRole('main')).not.toContainText('audit123');

      // 按动作筛选为「修改用户」（动作枚举较多，通过搜索定位选项）
      const actionInput = page.getByLabel('按动作筛选');
      await actionInput.click();
      await actionInput.fill('修改用户');
      await page
        .locator('.ant-select-dropdown:visible .ant-select-item-option-content')
        .filter({ hasText: '修改用户' })
        .click();
      await expect(page.getByRole('cell', { name: '新增用户' })).toHaveCount(0);
      await expect(page.getByRole('cell', { name: '修改用户' }).first()).toBeVisible();

      // 再按操作者 admin 筛选，确认组合筛选请求与结果
      const filtered = page.waitForResponse((response) =>
        response.url().includes('/audit-logs') &&
        response.url().includes('action=user.update') &&
        response.url().includes('actor=admin'),
      );
      await page.getByLabel('搜索操作者用户名').fill('admin');
      expect((await filtered).status()).toBe(200);
      await expect(page.getByRole('row').filter({ hasText: 'e2e_audit_user' })).toContainText('修改用户');
      await expect(page.getByRole('cell', { name: '新增用户' })).toHaveCount(0);
    } finally {
      expect((await request.delete(`${api}/users/${user.id}`)).status()).toBe(204);
    }
  });

  test('库存管理可完成商品仓库建档、入库、出库、超卖拦截与库存流水闭环', async ({ page }) => {
    const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    const sku = `E2E-SKU-${suffix}`;
    const warehouseCode = `E2E-WH-${suffix}`;
    await login(page, 'admin', 'admin123');
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.getByRole('link', { name: /库存管理/ }).click();
    await expect(page).toHaveURL(/\/inventory$/);
    await expect(page.getByRole('heading', { name: '库存管理' })).toBeVisible();

    // 新增商品与仓库
    await page.getByRole('button', { name: /新增商品/ }).click();
    const productModal = page.getByRole('dialog');
    await productModal.getByLabel('SKU').fill(sku);
    await productModal.getByLabel('名称').fill('E2E 测试商品');
    await productModal.getByLabel('单位').fill('件');
    await productModal.getByRole('button', { name: /保\s*存/ }).click();
    await expect(page.getByRole('cell', { name: sku, exact: true })).toBeVisible();

    await page.getByRole('tab', { name: '仓库', exact: true }).click();
    await page.getByRole('button', { name: /新增仓库/ }).click();
    const warehouseModal = page.getByRole('dialog');
    await warehouseModal.getByLabel('仓库编码').fill(warehouseCode);
    await warehouseModal.getByLabel('仓库名称').fill('E2E 一号仓');
    await warehouseModal.getByRole('button', { name: /保\s*存/ }).click();
    await expect(page.getByRole('cell', { name: warehouseCode, exact: true })).toBeVisible();

    // 入库 10：草稿不改变库存，完成后库存为 10
    await page.getByRole('tab', { name: '库存单据', exact: true }).click();
    await page.getByRole('button', { name: /新增单据/ }).click();
    const orderModal = page.getByRole('dialog');
    await selectOption(page, orderModal.locator('.ant-select').filter({ hasText: '请选择仓库' }), warehouseCode);
    await selectOption(page, orderModal.locator('.ant-select').filter({ hasText: '选择商品' }), sku);
    await orderModal.getByLabel('明细数量 1').fill('10');
    await orderModal.getByRole('button', { name: /创建草稿/ }).click();
    await expect(orderModal).toBeHidden();
    const inboundRow = page.getByRole('row').filter({ hasText: `${sku} × 10` }).filter({ hasText: '入库' });
    await expect(inboundRow).toContainText('草稿');
    await inboundRow.getByRole('button', { name: /完\s*成/ }).click();
    await page.locator('.ant-popover').filter({ hasText: '确定完成' }).getByRole('button', { name: '确认完成' }).click();
    await expect(inboundRow).toContainText('已完成');

    await page.getByRole('tab', { name: '库存', exact: true }).click();
    const stockRow = page.getByRole('row').filter({ hasText: sku });
    await expect(stockRow).toContainText('10 件');

    // 出库 3：库存降为 7
    await page.getByRole('tab', { name: '库存单据', exact: true }).click();
    await page.getByRole('button', { name: /新增单据/ }).click();
    const outModal = page.getByRole('dialog');
    await selectOption(page, outModal.locator('.ant-select').first(), '出库');
    await selectOption(page, outModal.locator('.ant-select').filter({ hasText: '请选择仓库' }), warehouseCode);
    await selectOption(page, outModal.locator('.ant-select').filter({ hasText: '选择商品' }), sku);
    await outModal.getByLabel('明细数量 1').fill('3');
    await outModal.getByRole('button', { name: /创建草稿/ }).click();
    await expect(outModal).toBeHidden();
    const outRow = page.getByRole('row').filter({ hasText: `${sku} × 3` }).filter({ hasText: '出库' });
    await outRow.getByRole('button', { name: /完\s*成/ }).click();
    await page.locator('.ant-popover').filter({ hasText: '确定完成' }).getByRole('button', { name: '确认完成' }).click();
    await expect(outRow).toContainText('已完成');
    await page.getByRole('tab', { name: '库存', exact: true }).click();
    await expect(page.getByRole('row').filter({ hasText: sku })).toContainText('7 件');

    // 超卖出库 100：提示库存不足，单据保持草稿后可取消
    await page.getByRole('tab', { name: '库存单据', exact: true }).click();
    await page.getByRole('button', { name: /新增单据/ }).click();
    const overModal = page.getByRole('dialog');
    await selectOption(page, overModal.locator('.ant-select').first(), '出库');
    await selectOption(page, overModal.locator('.ant-select').filter({ hasText: '请选择仓库' }), warehouseCode);
    await selectOption(page, overModal.locator('.ant-select').filter({ hasText: '选择商品' }), sku);
    await overModal.getByLabel('明细数量 1').fill('100');
    await overModal.getByRole('button', { name: /创建草稿/ }).click();
    await expect(overModal).toBeHidden();
    const overRow = page.getByRole('row').filter({ hasText: `${sku} × 100` }).filter({ hasText: '出库' });
    await overRow.getByRole('button', { name: /完\s*成/ }).click();
    await page.locator('.ant-popover').filter({ hasText: '确定完成' }).getByRole('button', { name: '确认完成' }).click();
    await expect(page.getByText(`库存不足：${sku} 当前 7，需要 100`)).toBeVisible();
    await expect(overRow).toContainText('草稿');
    await overRow.getByRole('button', { name: /取\s*消/ }).click();
    await page.locator('.ant-popover').filter({ hasText: '确定取消' }).getByRole('button', { name: '确认取消' }).click();
    await expect(overRow).toContainText('已取消');

    // 流水：入库 +10 余额 10，出库 -3 余额 7
    await page.getByRole('tab', { name: '库存流水', exact: true }).click();
    const ledgerIn = page.getByRole('row').filter({ hasText: sku }).filter({ hasText: '入库' });
    await expect(ledgerIn).toContainText('+10');
    await expect(ledgerIn).toContainText('10');
    const ledgerOut = page.getByRole('row').filter({ hasText: sku }).filter({ hasText: '出库' });
    await expect(ledgerOut).toContainText('-3');
    await expect(ledgerOut).toContainText('7');
  });

  test('editor 登录后只读：看不到写操作入口', async ({ page }) => {
    await login(page, 'editor', 'demo123');
    await expect(page).toHaveURL(/\/dashboard$/);

    await expect(page.getByRole('link', { name: /操作审计/ })).toHaveCount(0);
    await page.getByRole('link', { name: /库存管理/ }).click();
    await expect(page).toHaveURL(/\/inventory$/);
    await expect(page.getByText('仅可查看库存、单据与流水')).toBeVisible();
    await expect(page.getByRole('button', { name: /新增商品/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /编\s*辑/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /删\s*除/ })).toHaveCount(0);
    await page.goto('/users');
    await expect(page.getByText('仅可查看用户列表')).toBeVisible();
    await expect(page.getByRole('cell', { name: /editor/ })).toBeVisible();
    await expect(page.getByRole('button', { name: '新增用户' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /编\s*辑/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /删\s*除/ })).toHaveCount(0);

    // 直接访问 /audit 也只看到无权限提示，且导航仍不显示入口
    await page.goto('/audit');
    await expect(page.getByText('无权查看操作审计')).toBeVisible();
    await expect(page.getByRole('link', { name: /操作审计/ })).toHaveCount(0);
  });

  test('个人中心可修改本人资料与密码，错误原密码不退出，成功后需重新登录', async ({ page, context, request }) => {
    const api = 'http://localhost:3101';
    expect((await request.post(`${api}/auth/login`, { data: { username: 'admin', password: 'admin123' } })).status()).toBe(200);
    const created = await request.post(`${api}/users`, {
      data: { username: 'e2e_profile_user', name: '个人中心测试', password: 'profile123', role: 'viewer' },
    });
    expect(created.status()).toBe(201);
    const user = await created.json();
    try {
      await login(page, 'e2e_profile_user', 'profile123');
      await expect(page).toHaveURL(/\/dashboard$/);
      // 先加载用户列表缓存，确认改名后再次进入时会失效并刷新。
      await page.getByRole('link', { name: /用户管理/ }).click();
      await expect(page).toHaveURL(/\/users$/);
      await expect(page.getByRole('cell', { name: '个人中心测试', exact: true })).toBeVisible();
      await page.getByRole('link', { name: /个人中心/ }).click();
      await expect(page).toHaveURL(/\/profile$/);
      await expect(page.getByRole('heading', { name: '个人中心' })).toBeVisible();
      await expect(page.getByLabel('姓名', { exact: true })).toHaveValue('个人中心测试');
      await page.getByLabel('姓名', { exact: true }).fill('个人中心改名');
      await page.getByRole('button', { name: '保存资料' }).click();
      await expect(page.getByText('资料已更新')).toBeVisible();
      await expect(page.locator('.user-name')).toHaveText('个人中心改名');
      await page.getByRole('link', { name: /用户管理/ }).click();
      await expect(page).toHaveURL(/\/users$/);
      await expect(page.getByRole('cell', { name: '个人中心改名', exact: true })).toBeVisible();
      await expect(page.getByRole('cell', { name: '个人中心测试', exact: true })).toHaveCount(0);
      await page.getByRole('link', { name: /个人中心/ }).click();
      await expect(page).toHaveURL(/\/profile$/);
      await expect(page.getByLabel('姓名', { exact: true })).toHaveValue('个人中心改名');
      await expect(page.getByText('当前会话', { exact: true })).toBeVisible();
      await page.getByLabel('原密码', { exact: true }).fill('wrong123');
      await page.getByLabel('新密码', { exact: true }).fill('changed123');
      await page.getByLabel('确认新密码', { exact: true }).fill('changed123');
      await page.getByRole('button', { name: '修改密码并重新登录' }).click();
      await expect(page.getByText('原密码不正确')).toBeVisible();
      await expect(page).toHaveURL(/\/profile$/);
      await page.getByLabel('原密码', { exact: true }).fill('profile123');
      await page.getByRole('button', { name: '修改密码并重新登录' }).click();
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByRole('button', { name: /登\s*录/ })).toBeVisible();
      expect((await context.cookies()).filter((cookie) => cookie.name === AUTH_COOKIE_NAME || cookie.name === REFRESH_COOKIE_NAME)).toHaveLength(0);
      await login(page, 'e2e_profile_user', 'profile123');
      await expect(page.getByText('用户名或密码错误')).toBeVisible();
      await login(page, 'e2e_profile_user', 'changed123');
      await expect(page).toHaveURL(/\/dashboard$/);
      await page.goto('/profile');
      await expect(page.getByLabel('姓名', { exact: true })).toHaveValue('个人中心改名');
    } finally {
      expect((await request.delete(`${api}/users/${user.id}`)).status()).toBe(204);
    }
  });

  test('个人中心退出其他会话保留当前登录，并让另一浏览器回到登录页', async ({ page, browser }) => {
    const otherContext = await browser.newContext();
    const otherPage = await otherContext.newPage();
    try {
      await login(page, 'editor', 'demo123');
      await expect(page).toHaveURL(/\/dashboard$/);
      await login(otherPage, 'editor', 'demo123');
      await expect(otherPage).toHaveURL(/\/dashboard$/);
      await page.goto('/profile');
      await expect(page.getByText('当前会话', { exact: true })).toBeVisible();
      const revokeButton = page.getByRole('main').getByRole('button', { name: /退出其他会话/ });
      await expect(revokeButton).toBeEnabled();
      await revokeButton.click();
      await page.locator('.ant-popover').getByRole('button', { name: '退出其他会话', exact: true }).click();
      await expect(page.getByText('已退出其他会话')).toBeVisible();
      await expect(revokeButton).toBeDisabled();
      await page.reload();
      await expect(page).toHaveURL(/\/profile$/);
      await expect(page.getByText('当前会话', { exact: true })).toBeVisible();
      await otherPage.goto('/profile');
      await expect(otherPage).toHaveURL(/\/login$/);
      await expect(otherPage.getByRole('button', { name: /登\s*录/ })).toBeVisible();
    } finally {
      await otherContext.close();
    }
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

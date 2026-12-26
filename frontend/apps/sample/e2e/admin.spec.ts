import { expect, test, type Page } from '@playwright/test'

async function login(page: Page, username = 'admin', password = 'admin123') {
  await page.goto('/login')
  await page.getByLabel('用户名').fill(username)
  await page.getByLabel('密码').fill(password)
  await page.getByRole('button', { name: '登录' }).click()
  if (password !== 'wrong-pass') await loggedIn(page)
}

/**
 * 登录完成：URL 先变为 /dashboard，页面随后才切换。等主导航显示后再操作，
 * 否则可能点到登录页上的同名按钮（如「切换语言」），页面切换时菜单随之消失
 */
async function loggedIn(page: Page) {
  await expect(page).toHaveURL(/\/dashboard/)
  await expect(page.getByRole('navigation', { name: '主导航' })).toBeVisible()
}

const nav = (page: Page) => page.getByRole('navigation', { name: '主导航' })

/**
 * 本人打开设置密码链接设置密码，然后回到登录页。
 * mock 模式下刷新页面会重置模拟数据，所以退出后在应用内跳转到链接（不用 page.goto）
 */
async function setPasswordByLink(page: Page, url: string, password: string) {
  await page.getByRole('button', { name: '用户菜单' }).click()
  await page.getByRole('menuitem', { name: '退出登录' }).click()
  await expect(page.getByRole('button', { name: '登录' })).toBeVisible()
  const { pathname, search } = new URL(url)
  await page.evaluate((href) => {
    window.history.pushState({}, '', href)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }, pathname + search)
  await expect(page).toHaveURL(/\/set-password\?token=/)
  await page.getByLabel('新密码', { exact: true }).fill(password)
  await page.getByLabel('确认新密码').fill(password)
  await page.getByRole('button', { name: '设置密码' }).click()
  await expect(page.getByText('密码已设置。请用新密码登录。')).toBeVisible()
  await page.getByRole('link', { name: '前往登录' }).click()
  await expect(page).toHaveURL(/\/login/)
}

/** 退出后在当前页面重新登录（mock 模式下刷新页面会重置模拟数据，所以不用 page.goto） */
async function relogin(page: Page, username: string, password: string) {
  await page.getByRole('button', { name: '用户菜单' }).click()
  await page.getByRole('menuitem', { name: '退出登录' }).click()
  await expect(page).toHaveURL(/\/login/)
  await page.getByLabel('用户名').fill(username)
  await page.getByLabel('密码').fill(password)
  await page.getByRole('button', { name: '登录' }).click()
  await loggedIn(page)
}

test('未登录访问后台会跳转登录页，登录后回到原页面', async ({ page }) => {
  await page.goto('/customers?page=2')
  await expect(page).toHaveURL(/\/login\?redirect=/)
  await page.getByRole('button', { name: '登录' }).click()
  await expect(page).toHaveURL(/\/customers\?page=2/)
  await expect(page.getByRole('heading', { name: '客户管理' })).toBeVisible()
})

test('错误密码提示', async ({ page }) => {
  await login(page, 'admin', 'wrong-pass')
  await expect(page.getByText('用户名或密码错误')).toBeVisible()
})

test('仪表盘展示统计卡片和图表', async ({ page }) => {
  await login(page)
  await expect(page).toHaveURL(/\/dashboard/)
  await expect(page.getByText('用户总数')).toBeVisible()
  await expect(page.locator('.recharts-surface').first()).toBeVisible()
})

test('菜单比窗口高时只在侧边栏内滚动，页面本身不随之变长', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 320 })
  await login(page)
  // 展开所有分组，让菜单比窗口高
  const closed = nav(page).locator('button[aria-expanded="false"]')
  while ((await closed.count()) > 0) await closed.first().click()
  const sizes = await page.evaluate(() => {
    const area = document.querySelector('[data-testid="sidebar-scroll"]')!
    const viewport = area.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')!
    return {
      areaBottom: area.getBoundingClientRect().bottom,
      viewportScroll: viewport.scrollHeight,
      viewportClient: viewport.clientHeight,
      windowHeight: window.innerHeight,
    }
  })
  expect(sizes.areaBottom).toBeLessThanOrEqual(sizes.windowHeight)
  expect(sizes.viewportScroll).toBeGreaterThan(sizes.viewportClient)
})

test('客户管理：搜索 → 分页 → 新建 → 编辑 → 删除', async ({ page }) => {
  await login(page)
  await nav(page).getByRole('button', { name: '业务示例' }).click()
  await page.getByRole('link', { name: '客户管理' }).click()
  await expect(page.getByText('共 57 条')).toBeVisible()

  // 筛选条件写入 URL
  await page.getByPlaceholder('名称 / 邮箱').fill('张伟')
  await page.getByRole('button', { name: '查询' }).click()
  await expect(page).toHaveURL(/keyword=/)
  await expect(page.getByText('共 6 条')).toBeVisible()
  await page.getByRole('button', { name: '重置' }).click()
  await expect(page.getByText('共 57 条')).toBeVisible()

  // 翻页
  await page.getByRole('button', { name: '下一页' }).click()
  await expect(page).toHaveURL(/page=2/)
  await expect(page.getByText('第 2 / 6 页')).toBeVisible()

  // 新建：先触发校验
  await page.getByRole('button', { name: '新建客户' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: '下一步' }).click()
  await expect(dialog.getByText('至少 2 个字符')).toBeVisible()
  await dialog.getByLabel('名称').fill('测试客户')
  await dialog.getByLabel('等级').click()
  await page.getByRole('option', { name: '重点客户' }).click()
  // 确认画面：邮箱已被使用时回到输入画面，错误显示在邮箱下
  await dialog.getByLabel('邮箱').fill('customer1@example.com')
  await dialog.getByRole('button', { name: '下一步' }).click()
  await expect(dialog.getByText('请确认以下内容')).toBeVisible()
  await expect(dialog.getByRole('definition').filter({ hasText: '重点客户' })).toBeVisible()
  await expect(dialog.getByLabel('名称')).toBeHidden()
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(dialog.getByLabel('邮箱')).toBeFocused()
  await expect(dialog.getByText('邮箱已存在')).toBeVisible()
  await dialog.getByLabel('邮箱').fill('e2e@example.com')
  await dialog.getByRole('button', { name: '下一步' }).click()
  await expect(dialog.getByRole('definition').filter({ hasText: 'e2e@example.com' })).toBeVisible()
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('创建成功')).toBeVisible()
  await expect(dialog).toBeHidden()

  // 搜索到新客户并编辑
  await page.getByPlaceholder('名称 / 邮箱').fill('测试客户')
  await page.getByRole('button', { name: '查询' }).click()
  const row = page.getByRole('row', { name: /测试客户/ })
  await expect(row).toBeVisible()
  await row.getByRole('button', { name: '编辑' }).click()
  await expect(dialog.getByLabel('名称')).toHaveValue('测试客户')
  await dialog.getByLabel('名称').fill('测试客户改')
  // 联系人（明细行）：添加 → 复制；同名时错误显示在重复的那一行
  await dialog.getByRole('button', { name: '添加联系人' }).click()
  await dialog.getByLabel('姓名（第 1 行）').fill('山田')
  await dialog.getByLabel('职务（第 1 行）').fill('部长')
  // 邮箱在可折叠的附属行中：展开后输入；复制的行有值，自动展开
  await dialog.getByRole('button', { name: '展开第 1 行的详细' }).click()
  await dialog
    .getByRole('group', { name: '第 1 行的详细' })
    .getByLabel('邮箱')
    .fill('yamada@example.com')
  await dialog.getByRole('button', { name: '复制第 1 行' }).click()
  await expect(dialog.getByRole('group', { name: '第 2 行的详细' }).getByLabel('邮箱')).toHaveValue(
    'yamada@example.com',
  )
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(dialog.getByLabel('姓名（第 2 行）')).toHaveAccessibleDescription(/已有同名的联系人/)
  await expect(dialog.getByLabel('姓名（第 1 行）')).toHaveAttribute('aria-invalid', 'false')
  await dialog.getByLabel('姓名（第 2 行）').fill('佐藤')
  // 金额：日元不能有小数；全角输入自动转半角
  await dialog.getByLabel('信用额度').fill('1000.5')
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(dialog.getByText('JPY 的金额最多 0 位小数')).toBeVisible()
  await dialog.getByLabel('信用额度').fill('１，２３４，５６７')
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('保存成功')).toBeVisible()
  await expect(page.getByRole('row', { name: /测试客户改/ })).toBeVisible()
  await expect(page.getByRole('row', { name: /测试客户改/ })).toContainText('1,234,567')
  await expect(page.getByRole('row', { name: /测试客户改/ })).toContainText('山田、佐藤')

  // 删除
  await page
    .getByRole('row', { name: /测试客户改/ })
    .getByRole('button', { name: '删除' })
    .click()
  await page.getByRole('alertdialog').getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('删除成功')).toBeVisible()
  await expect(page.getByText('暂无数据')).toBeVisible()
})

test('系统管理：新建角色 → 新建用户并分配角色 → 新用户只看到被授权的菜单', async ({ page }) => {
  await login(page)
  await nav(page).getByRole('button', { name: '系统管理' }).click()

  // 角色：只能查看客户
  await page.getByRole('link', { name: '角色管理' }).click()
  await page.getByRole('button', { name: '新建角色' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('编码').fill('auditor')
  await dialog.getByLabel('名称').fill('审计员')
  await dialog.getByRole('group', { name: '客户管理' }).getByLabel('查看').check()
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('创建成功')).toBeVisible()
  await expect(page.getByRole('row', { name: /审计员/ })).toBeVisible()

  // 用户：分配审计员角色
  await page.getByRole('link', { name: '用户管理' }).click()
  await expect(page.getByText('共 12 条')).toBeVisible()
  await page.getByRole('button', { name: '新建用户' }).click()
  // 不输入密码：创建后发设置密码链接，由本人设置
  await expect(dialog.getByLabel(/密码/)).toHaveCount(0)
  await dialog.getByLabel('用户名').fill('auditor1')
  await dialog.getByLabel('姓名').fill('审计一号')
  await dialog.getByLabel('审计员').check()
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('创建成功').last()).toBeVisible()
  const linkDialog = page.getByTestId('password-link-dialog')
  await expect(
    linkDialog.getByText('已创建用户「审计一号」。请把设置密码链接发给本人。'),
  ).toBeVisible()
  // 没有邮箱：生成链接（只显示一次），由管理员转交
  await linkDialog.getByRole('button', { name: '生成链接' }).click()
  const url = await linkDialog.getByTestId('password-link-url').inputValue()
  expect(url).toMatch(/\/set-password\?token=/)
  // 用 IP 的 http 访问时没有剪贴板接口：退回旧方式也能复制
  await page.evaluate(() =>
    Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => undefined }),
  )
  await linkDialog.getByRole('button', { name: '复制' }).click()
  await expect(page.getByText('已复制')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('row', { name: /审计一号/ })).toContainText('审计员')
  await expect(page.getByRole('row', { name: /审计一号/ })).toContainText('未设置密码')

  // 本人通过链接设置密码后登录：只有客户菜单，没有系统管理，也不能新建客户
  await setPasswordByLink(page, url, 'auditor-pass')
  await page.getByLabel('用户名').fill('auditor1')
  await page.getByLabel('密码').fill('auditor-pass')
  await page.getByRole('button', { name: '登录' }).click()
  await loggedIn(page)
  await expect(nav(page).getByRole('button', { name: '系统管理' })).toHaveCount(0)
  await nav(page).getByRole('button', { name: '业务示例' }).click()
  await page.getByRole('link', { name: '客户管理' }).click()
  await expect(page.getByText('共 57 条')).toBeVisible()
  await expect(page.getByRole('button', { name: '新建客户' })).toHaveCount(0)
  // 只读：操作列中只有信用额度变更申请（有查看权限即可申请），不能编辑；没有多选框
  await expect(page.getByRole('button', { name: '信用额度变更申请' }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: '编辑' })).toHaveCount(0)
  await expect(page.getByRole('checkbox')).toHaveCount(0)
})

test('编辑用户：用户名只读显示，标题带用户名，保存后其他字段生效', async ({ page }) => {
  await login(page)
  await nav(page).getByRole('button', { name: '系统管理' }).click()
  await page.getByRole('link', { name: '用户管理' }).click()
  await page
    .getByRole('row', { name: /user1 张伟/ })
    .getByRole('button', { name: '编辑' })
    .click()
  const dialog = page.getByRole('dialog', { name: '编辑用户「user1」' })
  await expect(dialog.getByLabel('用户名')).toHaveValue('user1')
  await expect(dialog.getByLabel('用户名')).toBeDisabled()
  // 不可输入：背景加深、文字不半透明
  const style = await dialog
    .getByLabel('用户名')
    .evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).opacity])
  expect(style[0]).not.toBe('rgba(0, 0, 0, 0)')
  expect(style[1]).toBe('1')
  await dialog.getByLabel('电话').fill('090-0000-0001')
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('保存成功')).toBeVisible()
})

test('编辑角色：编码只读显示，标题带编码', async ({ page }) => {
  await login(page)
  await nav(page).getByRole('button', { name: '系统管理' }).click()
  await page.getByRole('link', { name: '角色管理' }).click()
  await page
    .getByRole('row', { name: /编辑/ })
    .filter({ hasText: '可维护客户' })
    .getByRole('button', { name: '编辑' })
    .click()
  const dialog = page.getByRole('dialog', { name: '编辑角色「editor」' })
  await expect(dialog.getByLabel('编码')).toHaveValue('editor')
  await expect(dialog.getByLabel('编码')).toBeDisabled()
  await dialog.getByLabel('说明').fill('可维护客户')
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('保存成功')).toBeVisible()
})

test('业务检查的错误显示在对应输入项下（编码重复）', async ({ page }) => {
  await login(page)
  await nav(page).getByRole('button', { name: '系统管理' }).click()
  await page.getByRole('link', { name: '角色管理' }).click()
  await page.getByRole('button', { name: '新建角色' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('编码').fill('editor')
  await dialog.getByLabel('名称').fill('重复')
  await dialog.getByRole('button', { name: '确定' }).click()
  // 显示在「编码」下（aria-describedby 指向错误信息），不弹出提示
  await expect(dialog.getByLabel('编码')).toHaveAccessibleDescription(/角色编码已存在/)
  await expect(dialog.getByLabel('编码')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('[data-sonner-toast]')).toHaveCount(0)
})

test('操作日志：修改客户后，可在修改历史和操作日志中看到前后对比', async ({ page }) => {
  // 每次运行用不同的新名字（连真实后台重复运行时也能产生变更）
  const newName = `张伟${Date.now() % 100000}`
  await login(page)
  await nav(page).getByRole('button', { name: '业务示例' }).click()
  await page.getByRole('link', { name: '客户管理' }).click()
  // 按邮箱搜索（改名后仍在结果中）
  await page.getByPlaceholder('名称 / 邮箱').fill('customer1@example')
  await page.getByRole('button', { name: '查询' }).click()
  const row = page.getByRole('row', { name: /customer1@example\.com/ })
  await row.getByRole('button', { name: '编辑' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('名称').fill(newName)
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('保存成功')).toBeVisible()

  // 修改历史：字段名和值显示为当前语言
  await page.getByRole('row', { name: newName }).getByRole('button', { name: '修改历史' }).click()
  // 最新的一条在最前（真实后台还会有演示数据的“新增”记录）
  const history = page.getByRole('dialog').getByRole('listitem').first()
  await expect(history.getByText('修改', { exact: true })).toBeVisible()
  await expect(history.getByRole('cell', { name: '名称' })).toBeVisible()
  await expect(history.getByRole('cell', { name: '张伟1', exact: true })).toBeVisible()
  await expect(history.getByRole('cell', { name: newName })).toBeVisible()
  await page.keyboard.press('Escape')

  // 操作日志页面
  await nav(page).getByRole('button', { name: '系统管理' }).click()
  await page.getByRole('link', { name: '操作日志' }).click()
  const logRow = page.getByRole('row', { name: /customer\.update/ }).first() // 最新的在最前
  await expect(logRow).toContainText('admin')
  await expect(logRow).toContainText('成功')
  await logRow.getByRole('button', { name: '详情' }).click()
  await expect(page.getByRole('dialog').getByRole('cell', { name: newName })).toBeVisible()
})

test('后台任务：导出完成后通知并下载；导入在后台登录，错误明细可下载', async ({ page }) => {
  await login(page)
  await nav(page).getByRole('button', { name: '业务示例' }).click()
  await page.getByRole('link', { name: '客户管理' }).click()
  await expect(page.getByText('共 57 条')).toBeVisible()

  // 导出：提交后可以继续操作，顶栏显示处理中的件数，完成时通知（可直接下载）
  await page.getByRole('button', { name: '导出' }).click()
  await expect(page.getByText('「客户导出」已开始在后台处理')).toBeVisible()
  await expect(page.getByRole('button', { name: '后台任务（1 件处理中）' })).toBeVisible()
  const done = page.getByRole('listitem').filter({ hasText: '「客户导出」已完成' })
  await expect(done).toBeVisible({ timeout: 10_000 })
  await expect(done).toContainText('已导出 57 件客户')
  const download = page.waitForEvent('download')
  await done.getByRole('button', { name: '下载' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('customers.csv')
  const csv = await (await file.createReadStream()).toArray()
  expect(Buffer.concat(csv).toString('utf8')).toContain('名称,邮箱,等级,状态')

  // 导入：上传 CSV → 后台逐行登录 → 结果与错误明细
  await page.getByRole('button', { name: '导入', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '导入客户' })
  await dialog.locator('input[type="file"]').setInputFiles({
    name: 'customers.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      '名称,邮箱,等级,状态,信用额度\n导入客户,e2e-import@example.com,key,active,1000\n重复,customer1@example.com,key,active,\n',
    ),
  })
  await expect(dialog.getByRole('button', { name: '下载 customers.csv' })).toBeVisible()
  await dialog.getByRole('button', { name: '导入' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText('「客户导入」已完成')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByText('成功 1 件，失败 1 件')).toBeVisible()
  // 完成后列表自动刷新
  await expect(page.getByText('共 58 条')).toBeVisible()

  // 任务中心与任务一览
  await page.getByRole('button', { name: '后台任务' }).click()
  const center = page.getByRole('dialog')
  await expect(center.locator('[data-slot=job-item]')).toHaveCount(2)
  await expect(
    center.getByRole('button', { name: '下载 customer-import-errors.csv' }),
  ).toBeVisible()
  await center.getByRole('button', { name: '查看全部' }).click()
  await expect(page).toHaveURL(/\/jobs/)
  await expect(center).toBeHidden()
  await expect(page.getByRole('heading', { name: '后台任务' })).toBeVisible()
  await expect(page.getByRole('row', { name: /客户导入.*成功 1 件，失败 1 件/ })).toBeVisible()
  await expect(page.getByRole('row', { name: /客户导出.*已导出 57 件客户/ })).toBeVisible()
})

test('发送邮件（带附件）：在后台发送，完成后通知', async ({ page }) => {
  await login(page)
  await nav(page).getByRole('button', { name: '业务示例' }).click()
  await page.getByRole('link', { name: '客户管理' }).click()
  await page
    .getByRole('row', { name: /customer1@example\.com/ })
    .getByRole('button', { name: '发送邮件' })
    .click()
  const dialog = page.getByRole('dialog', { name: '发送邮件' })
  await expect(dialog.getByText('张伟1 <customer1@example.com>')).toBeVisible()
  await dialog.getByRole('button', { name: '发送' }).click()
  await expect(dialog.getByText('必填').first()).toBeVisible()
  await dialog.getByLabel('标题').fill('报价单')
  await dialog.getByLabel('正文').fill('您好，附上报价。')
  // 附件：选择即上传，提交文件 ID
  await dialog.locator('input[type="file"]').setInputFiles({
    name: '报价单.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 test'),
  })
  await expect(dialog.getByText('报价单.pdf')).toBeVisible()
  await dialog.getByRole('button', { name: '发送' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText('「发送邮件」已开始在后台处理')).toBeVisible()
  await expect(page.getByText('已发送给 customer1@example.com')).toBeVisible({ timeout: 10_000 })
})

test('系统内通知：分享客户后，对方的铃铛显示未读，点击打开客户并标为已读', async ({ page }) => {
  await login(page)
  await nav(page).getByRole('button', { name: '业务示例' }).click()
  await page.getByRole('link', { name: '客户管理' }).click()
  await page
    .getByRole('row', { name: /customer1@example\.com/ })
    .getByRole('button', { name: '分享给同事' })
    .click()
  const dialog = page.getByRole('dialog', { name: '分享客户' })
  await dialog.getByRole('combobox', { name: '通知谁' }).click()
  await page.getByPlaceholder('输入关键字搜索').fill('view')
  await page.getByRole('option', { name: 'viewer 访客' }).click()
  await dialog.getByRole('button', { name: '分享' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText('已通知 1 人')).toBeVisible()
  // 不通知自己
  await expect(page.getByRole('button', { name: '通知', exact: true })).toBeVisible()

  await relogin(page, 'viewer', 'viewer123')
  await page.getByRole('button', { name: '通知（1 条未读）' }).click()
  await page.getByRole('button', { name: /向你分享了客户「张伟1」/ }).click()
  await expect(page).toHaveURL(/\/customers\?keyword=customer1%40example\.com/)
  await expect(page.getByRole('row', { name: /customer1@example\.com/ })).toBeVisible()
  await expect(page.getByRole('button', { name: '通知', exact: true })).toBeVisible()

  // 通知一览：已读的仍保留
  await page.getByRole('button', { name: '通知', exact: true }).click()
  await page.getByRole('button', { name: '查看全部' }).click()
  await expect(page).toHaveURL(/\/notifications/)
  await expect(page.getByRole('main').getByRole('heading', { name: '通知' })).toBeVisible()
  await expect(page.getByRole('main').getByText(/向你分享了客户「张伟1」/)).toBeVisible()
})

test('文件上传：选择后立即上传，可下载，不允许的类型会提示', async ({ page }) => {
  await login(page)
  await nav(page).getByRole('button', { name: '组件示例' }).click()
  await page.getByRole('link', { name: '表单控件' }).click()
  const input = page.locator('input[type="file"]').first()
  await input.setInputFiles({
    name: '报价单.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('a,b\n1,2\n'),
  })
  await expect(page.getByRole('button', { name: '下载 报价单.csv' })).toBeVisible()

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '下载 报价单.csv' }).click()
  expect((await download).suggestedFilename()).toBe('报价单.csv')

  await input.setInputFiles({
    name: 'run.exe',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('MZ'),
  })
  await expect(page.getByText('不允许上传此类型的文件')).toBeVisible()
  await expect(page.getByRole('button', { name: '下载 run.exe' })).toHaveCount(0)
})

test('项目间检查：不属于某一项的错误显示在表单上方，改正后消失', async ({ page }) => {
  await login(page)
  await nav(page).getByRole('button', { name: '组件示例' }).click()
  await page.getByRole('link', { name: '表单控件' }).click()
  // 整体的检查（zod 的 refine）在各项单独的检查都通过后才执行：先填好必填项
  await page.getByLabel('标题').fill('新项目')
  await page.getByLabel('分类').click()
  await page.getByRole('option').first().click()
  await page.getByLabel('我已阅读并同意相关条款').check()
  await page.getByRole('button', { name: '提交' }).click()
  const alert = page.locator('[data-slot=form-errors]')
  await expect(alert).toHaveText('联系电话和联系邮箱至少填写一项')
  await expect(alert).toBeInViewport()
  await page.getByLabel('联系电话').fill('090-1234-5678')
  await expect(alert).toBeHidden()
})

test('日期控件：点 × 清除日期，不打开日历', async ({ page }) => {
  await login(page)
  await nav(page).getByRole('button', { name: '组件示例' }).click()
  await page.getByRole('link', { name: '表单控件' }).click()
  const date = page.locator('form').getByLabel('发布日期')
  await date.click()
  await page.getByRole('dialog').getByRole('button').filter({ hasText: /^15$/ }).click()
  await expect(date).toContainText('-15')

  await page.locator('form').getByRole('button', { name: '清除日期' }).click()
  await expect(date).not.toContainText('-15')
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(date).toBeFocused()
})

test('可搜索下拉框：输入编码或名称筛选，键盘选择', async ({ page }) => {
  await login(page)
  await nav(page).getByRole('button', { name: '组件示例' }).click()
  await page.getByRole('link', { name: '表单控件' }).click()
  const region = page.getByRole('combobox', { name: '地区' })
  await region.click()
  await page.getByPlaceholder('输入关键字搜索').fill('東京')
  await expect(page.getByRole('option')).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(region).toHaveText('13 東京都')

  await region.click()
  await page.getByPlaceholder('输入关键字搜索').fill('２７')
  await page.getByRole('option', { name: '27 大阪府' }).click()
  await expect(region).toHaveText('27 大阪府')
})

test('可搜索下拉框（远程搜索）：按账号或姓名查询用户', async ({ page }) => {
  await login(page)
  await nav(page).getByRole('button', { name: '组件示例' }).click()
  await page.getByRole('link', { name: '表单控件' }).click()
  const owner = page.getByRole('combobox', { name: '负责人' })
  await owner.click()
  await page.getByPlaceholder('输入关键字搜索').fill('view')
  await expect(page.getByRole('option')).toHaveCount(1)
  await page.getByRole('option', { name: 'viewer 访客' }).click()
  await expect(owner).toHaveText('viewer 访客')
})

test('单选、复选、开关的文字标签显示手形光标', async ({ page }) => {
  await login(page)
  await nav(page).getByRole('button', { name: '组件示例' }).click()
  await page.getByRole('link', { name: '表单控件' }).click()
  const cursor = (text: string) =>
    page.getByText(text, { exact: true }).evaluate((el) => getComputedStyle(el).cursor)
  expect(await cursor('高')).toBe('pointer') // 单选选项
  expect(await cursor('我已阅读并同意相关条款')).toBe('pointer') // 复选框字段标签
  expect(await cursor('公开')).toBe('pointer') // 开关字段标签
  expect(await cursor('标题')).not.toBe('pointer') // 文本框标签不变
})

test('只读用户看不到编辑按钮', async ({ page }) => {
  await login(page, 'viewer', 'viewer123')
  await page.goto('/customers')
  await expect(page.getByText('共 57 条')).toBeVisible()
  await expect(page.getByRole('button', { name: '新建客户' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '编辑' })).toHaveCount(0)
  await page.goto('/system/users')
  await expect(page).toHaveURL(/\/403/)
})

test('修改密码后可用新密码登录', async ({ page }) => {
  await login(page, 'user2', 'viewer123')
  await page.getByRole('button', { name: '用户菜单' }).click()
  await page.getByRole('menuitem', { name: '修改密码' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('当前密码').fill('viewer123')
  await dialog.getByLabel('新密码', { exact: true }).fill('new-password-2')
  await dialog.getByLabel('确认新密码').fill('mismatch')
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(dialog.getByText('两次输入的密码不一致')).toBeVisible()
  await dialog.getByLabel('确认新密码').fill('new-password-2')
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('密码已修改')).toBeVisible()
  await relogin(page, 'user2', 'new-password-2')
})

test('暗色主题切换并持久化', async ({ page }) => {
  await login(page)
  await page.getByRole('button', { name: '切换主题' }).click()
  await page.getByRole('menuitemradio', { name: '深色' }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.reload()
  await expect(page.locator('html')).toHaveClass(/dark/)
})

test.describe('多语言', () => {
  test('切换为日语/英语，刷新后保持', async ({ page }) => {
    await login(page)
    await page.getByRole('button', { name: '切换语言' }).click()
    await page.getByRole('menuitemradio', { name: '日本語' }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja')
    await expect(page.getByRole('heading', { name: 'ダッシュボード' })).toBeVisible()
    await expect(page.getByText('ユーザー総数')).toBeVisible()

    await page.goto('/customers')
    await expect(page.getByText('全 57 件')).toBeVisible()
    await expect(page.getByRole('button', { name: '顧客を追加' })).toBeVisible()

    // 校验信息跟随语言
    await page.getByRole('button', { name: '顧客を追加' }).click()
    await page.getByRole('dialog').getByRole('button', { name: '確認へ' }).click()
    await expect(page.getByText('2 文字以上で入力してください')).toBeVisible()
    await page.keyboard.press('Escape')

    await page.reload()
    await expect(page.getByRole('heading', { name: '顧客管理' })).toBeVisible()

    // 框架的系统管理页面同样多语言
    await page.goto('/system/users')
    await expect(page.getByRole('heading', { name: 'ユーザー管理' })).toBeVisible()

    await page.getByRole('button', { name: '言語切り替え' }).click()
    await page.getByRole('menuitemradio', { name: 'English' }).click()
    await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible()
    await expect(page.getByText(/^Total: \d+/)).toBeVisible()
  })

  test('首次访问跟随浏览器语言', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'ja-JP' })
    const page = await context.newPage()
    await page.goto('/login')
    await expect(page.getByRole('button', { name: 'ログイン' })).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja')
    await context.close()
  })
})

test('承认：申请 → 退回 → 修改再申请 → 两步承认后更新信用额度', async ({ page }) => {
  const openApprovals = async (link: RegExp) => {
    const group = nav(page).getByRole('button', { name: '申请与承认' })
    if ((await group.getAttribute('aria-expanded')) !== 'true') await group.click()
    await nav(page).getByRole('link', { name: link }).click()
  }

  // 访客（customer:view）提交信用额度变更申请
  await login(page, 'viewer', 'viewer123')
  await nav(page).getByRole('button', { name: '业务示例' }).click()
  await page.getByRole('link', { name: '客户管理' }).click()
  await page
    .getByRole('row', { name: /customer1@example\.com/ })
    .getByRole('button', { name: '信用额度变更申请' })
    .click()
  const apply = page.getByRole('dialog', { name: '信用额度变更申请' })
  await apply.getByLabel('变更后的额度').fill('9000000')
  await apply.getByRole('button', { name: '下一步' }).click()
  await expect(apply.getByText('必填')).toBeVisible()
  await apply.getByLabel('申请理由').fill('交易扩大')
  await apply.getByRole('button', { name: '下一步' }).click()
  await apply.getByRole('button', { name: '提交申请' }).click()
  await expect(page.getByText('已提交申请，等待承认')).toBeVisible()

  await openApprovals(/我的申请/)
  await expect(page.getByRole('row', { name: /张伟1.*承认中（确认）/ })).toBeVisible()

  // 第 1 步（customer:edit 的 user1）：菜单显示件数，退回必须写理由
  await relogin(page, 'user1', 'viewer123')
  await openApprovals(/待我承认/)
  await expect(nav(page).getByRole('link', { name: /待我承认/ })).toContainText('1')
  await page.getByRole('link', { name: '张伟1' }).click()
  await expect(page.getByRole('heading', { name: '信用额度变更：张伟1' })).toBeVisible()
  await expect(page.getByText('交易扩大')).toBeVisible()
  await page.getByRole('button', { name: '退回' }).click()
  const back = page.getByRole('dialog', { name: '退回' })
  await back.getByRole('button', { name: '退回' }).click()
  await expect(back.getByText('请填写理由')).toBeVisible()
  await back.getByLabel('理由').fill('请写明依据')
  await back.getByRole('button', { name: '退回' }).click()
  await expect(page.getByText('已退回').first()).toBeVisible()

  // 申请人收到通知，修改后重新提交（从第 1 步重新开始）
  await relogin(page, 'viewer', 'viewer123')
  await page.getByRole('button', { name: /通知/ }).click()
  await page.getByRole('button', { name: /退回了你的申请：信用额度变更「张伟1」/ }).click()
  await expect(page.getByRole('heading', { name: '信用额度变更：张伟1' })).toBeVisible()
  await expect(page.getByRole('list', { name: '承认路线' }).getByText('请写明依据')).toBeVisible()
  await page.getByRole('button', { name: '修改并重新提交' }).click()
  const resubmit = page.getByRole('dialog', { name: '修改并重新提交' })
  await resubmit.getByLabel('变更后的额度').fill('8000000')
  await resubmit.getByLabel('申请理由').fill('年交易额 1 亿日元')
  await resubmit.getByRole('button', { name: '下一步' }).click()
  await resubmit.getByRole('button', { name: '提交申请' }).click()
  await expect(page.getByText('已重新提交')).toBeVisible()
  await expect(page.getByText('第 2 回').first()).toBeVisible()

  // 第 1 步 → 第 2 步（customer:approve 的 user2）
  await relogin(page, 'user1', 'viewer123')
  await openApprovals(/待我承认/)
  await page.getByRole('link', { name: '张伟1' }).click()
  await page.getByRole('main').getByRole('button', { name: '承认', exact: true }).click()
  await page.getByRole('dialog', { name: '承认' }).getByRole('button', { name: '承认' }).click()
  await expect(page.getByText('承认中（承认）').first()).toBeVisible()

  await relogin(page, 'user2', 'viewer123')
  await openApprovals(/待我承认/)
  await page.getByRole('link', { name: '张伟1' }).click()
  await page.getByRole('main').getByRole('button', { name: '承认', exact: true }).click()
  const last = page.getByRole('dialog', { name: '承认' })
  await last.getByLabel('意见（可不填）').fill('OK')
  await last.getByRole('button', { name: '承认' }).click()
  await expect(page.getByText('已承认').first()).toBeVisible()

  // 最终承认后客户的信用额度已更新
  await nav(page).getByRole('button', { name: '业务示例' }).click()
  await page.getByRole('link', { name: '客户管理' }).click()
  await expect(page.getByRole('row', { name: /customer1@example\.com/ })).toContainText('8,000,000')
})

test('AI 填入：粘贴文字后读取并填入客户表单，确认后再保存', async ({ page }) => {
  await login(page)
  await nav(page).getByRole('button', { name: '业务示例' }).click()
  await page.getByRole('link', { name: '客户管理' }).click()
  await page.getByRole('button', { name: '新建客户' }).click()
  const dialog = page.getByRole('dialog')

  await dialog.getByRole('button', { name: 'AI 填入' }).click()
  await dialog
    .getByLabel('粘贴邮件、聊天记录、签名等文字')
    .fill('名称：AI 测试客户\n等级：重点客户\n信用额度：¥2,000,000\n担当 ai-e2e@example.com')
  await dialog.getByRole('button', { name: '读取并填入' }).click()

  await expect(dialog.getByRole('status')).toContainText('已填入 4 项')
  await expect(dialog.getByLabel('名称')).toHaveValue('AI 测试客户')
  await expect(dialog.getByLabel('邮箱')).toHaveValue('ai-e2e@example.com')
  await expect(dialog.getByLabel('信用额度')).toHaveValue('2000000')
  // 填入后照常走确认画面
  await dialog.getByRole('button', { name: '下一步' }).click()
  await expect(dialog.getByRole('definition').filter({ hasText: '重点客户' })).toBeVisible()
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('创建成功')).toBeVisible()
})

test('AI 助手：询问画面，点击回答中的链接打开该画面', async ({ page }) => {
  await login(page)
  await page.getByRole('button', { name: 'AI 助手' }).click()
  const panel = page.getByRole('dialog', { name: 'AI 助手' })
  await expect(panel.getByText('确认后才执行')).toBeVisible()
  await panel.getByLabel(/输入问题/).fill('客户管理在哪里？')
  await panel.getByLabel(/输入问题/).press('Enter')

  await expect(panel.getByText('客户管理在哪里？')).toBeVisible()
  await expect(panel.getByText('可以在以下画面操作')).toBeVisible()
  await panel.getByRole('link', { name: '业务示例 / 客户管理' }).click()
  await expect(page).toHaveURL(/\/customers/)
  await expect(panel).toBeHidden()

  // 再次打开时保留之前的对话
  await page.getByRole('button', { name: 'AI 助手' }).click()
  await expect(panel.getByText('客户管理在哪里？')).toBeVisible()
  await panel.getByRole('button', { name: '新对话' }).click()
  await expect(panel.getByText('客户管理在哪里？')).toBeHidden()
})

test('AI 筛选：用一句话设定筛选条件并查询', async ({ page }) => {
  await login(page)
  await nav(page).getByRole('button', { name: '业务示例' }).click()
  await page.getByRole('link', { name: '客户管理' }).click()
  const input = page.getByRole('textbox', { name: '用一句话描述要找的数据' })
  await input.fill('已停止的重点客户')
  await input.press('Enter')

  await expect(page).toHaveURL(/level=key/)
  await expect(page).toHaveURL(/status=inactive/)
  await expect(page.getByRole('status')).toContainText('等级：重点客户')
  await expect(page.getByRole('combobox', { name: '状态' })).toContainText('已停止')
  const rows = page.getByRole('row')
  await expect(rows.nth(1)).toContainText('重点客户')
  await expect(rows.nth(1)).toContainText('已停止')
})

test('AI 修改提案：确认后才更新客户，列表随之刷新', async ({ page }) => {
  await login(page)
  await nav(page).getByRole('button', { name: '业务示例' }).click()
  await page.getByRole('link', { name: '客户管理' }).click()
  await page
    .getByRole('searchbox', { name: '关键字' })
    .or(page.getByPlaceholder('名称 / 邮箱'))
    .fill('王芳2')
  await page.getByRole('button', { name: '查询' }).click()
  const row = page.getByRole('row').filter({ hasText: 'customer2@example.com' })
  await expect(row).toContainText('合作中')

  await page.getByRole('button', { name: 'AI 助手' }).click()
  const panel = page.getByRole('dialog', { name: 'AI 助手' })
  await panel.getByLabel(/输入问题/).fill('把王芳2改为已停止')
  await panel.getByLabel(/输入问题/).press('Enter')
  const card = panel.getByRole('region', { name: '修改提案' })
  await expect(card).toContainText('修改客户「王芳2」')
  await expect(card).toContainText('合作中')
  await expect(card).toContainText('已停止')
  await card.getByRole('button', { name: '确认执行' }).click()
  await expect(card.getByRole('status')).toHaveText('已更新客户「王芳2」')
  await page.keyboard.press('Escape')
  await expect(row).toContainText('已停止')
})

test('AI 分析：对话中显示统计图表；AI 报告草稿在后台生成后下载', async ({ page }) => {
  await login(page)
  await page.getByRole('button', { name: 'AI 助手' }).click()
  const panel = page.getByRole('dialog', { name: 'AI 助手' })
  await panel.getByLabel(/输入问题/).fill('按等级统计客户')
  await panel.getByLabel(/输入问题/).press('Enter')
  const chart = panel.getByRole('table', { name: '等级别客户数（件）' })
  await expect(chart).toBeVisible()
  await expect(chart.getByRole('rowheader', { name: '重点客户' })).toBeVisible()
  await expect(panel.getByText(/chart:C1/)).toBeHidden()
  await page.keyboard.press('Escape')

  await nav(page).getByRole('button', { name: '业务示例' }).click()
  await page.getByRole('link', { name: '客户管理' }).click()
  await page.getByRole('button', { name: 'AI 报告' }).click()
  await expect(page.getByText('「AI 报告草稿」已开始在后台处理')).toBeVisible()
  const done = page.getByRole('listitem').filter({ hasText: '「AI 报告草稿」已完成' })
  await expect(done).toBeVisible({ timeout: 10_000 })
  const download = page.waitForEvent('download')
  await done.getByRole('button', { name: '下载' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^customer-overview-\d{4}-\d{2}-\d{2}\.md$/)
  const md = Buffer.concat(await (await file.createReadStream()).toArray()).toString('utf8')
  expect(md).toContain('# 客户概况（草稿）')
  expect(md).toContain('| 重点客户 |')
})

test('路由页签：两个画面合成一个菜单项，切换页签时菜单保持高亮', async ({ page }) => {
  await login(page)
  await page.goto('/examples/tabs')
  await expect(page.getByRole('heading', { name: '路由页签' })).toBeVisible()
  await page.getByRole('tab', { name: '设置' }).click()
  await expect(page).toHaveURL(/\/examples\/tabs-settings/)
  await expect(page.getByText('这是「设置」页签的画面')).toBeVisible()
  // match のパスでもメニューの選択・パンくずは「路由页签」
  await expect(
    page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '路由页签' }),
  ).toHaveClass(/font-medium/)
  await expect(page.getByRole('navigation', { name: 'breadcrumb' })).toContainText('路由页签')
})

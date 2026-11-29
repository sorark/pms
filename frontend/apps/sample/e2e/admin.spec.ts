import { expect, test, type Page } from '@playwright/test'

async function login(page: Page, username = 'admin', password = 'admin123') {
  await page.goto('/login')
  await page.getByLabel('用户名').fill(username)
  await page.getByLabel('密码').fill(password)
  await page.getByRole('button', { name: '登录' }).click()
  if (password !== 'wrong-pass') await expect(page).toHaveURL(/\/dashboard/)
}

test('未登录访问后台会跳转登录页，登录后回到原页面', async ({ page }) => {
  await page.goto('/users?page=2')
  await expect(page).toHaveURL(/\/login\?redirect=/)
  await page.getByRole('button', { name: '登录' }).click()
  await expect(page).toHaveURL(/\/users\?page=2/)
  await expect(page.getByRole('heading', { name: '用户管理' })).toBeVisible()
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

test('用户管理：搜索 → 分页 → 新建 → 编辑 → 删除', async ({ page }) => {
  await login(page)
  await page
    .getByRole('navigation', { name: '主导航' })
    .getByRole('button', { name: '系统管理' })
    .click()
  await page.getByRole('link', { name: '用户管理' }).click()
  await expect(page.getByText('共 57 条')).toBeVisible()

  // 筛选条件写入 URL
  await page.getByPlaceholder('姓名 / 邮箱').fill('张伟')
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
  await page.getByRole('button', { name: '新建用户' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(dialog.getByText('至少 2 个字符')).toBeVisible()
  await dialog.getByLabel('姓名').fill('测试用户')
  await dialog.getByLabel('邮箱').fill('e2e@example.com')
  await dialog.getByLabel('角色').click()
  await page.getByRole('option', { name: '编辑' }).click()
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('创建成功')).toBeVisible()
  await expect(dialog).toBeHidden()

  // 搜索到新用户并编辑
  await page.getByPlaceholder('姓名 / 邮箱').fill('测试用户')
  await page.getByRole('button', { name: '查询' }).click()
  const row = page.getByRole('row', { name: /测试用户/ })
  await expect(row).toBeVisible()
  await row.getByRole('button', { name: '编辑' }).click()
  await expect(dialog.getByLabel('姓名')).toHaveValue('测试用户')
  await dialog.getByLabel('姓名').fill('测试用户改')
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('保存成功')).toBeVisible()
  await expect(page.getByRole('row', { name: /测试用户改/ })).toBeVisible()

  // 删除
  await page
    .getByRole('row', { name: /测试用户改/ })
    .getByRole('button', { name: '删除' })
    .click()
  await page.getByRole('alertdialog').getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('删除成功')).toBeVisible()
  await expect(page.getByText('暂无数据')).toBeVisible()
})

test('只读账号看不到编辑按钮', async ({ page }) => {
  await login(page, 'viewer', 'viewer123')
  await page.goto('/users')
  await expect(page.getByText('共 57 条')).toBeVisible()
  await expect(page.getByRole('button', { name: '新建用户' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '编辑' })).toHaveCount(0)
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

    await page.goto('/users')
    await expect(page.getByText('全 57 件')).toBeVisible()
    await expect(page.getByRole('button', { name: 'ユーザーを作成' })).toBeVisible()

    // 校验信息跟随语言
    await page.getByRole('button', { name: 'ユーザーを作成' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'OK' }).click()
    await expect(page.getByText('2 文字以上で入力してください')).toBeVisible()
    await page.keyboard.press('Escape')

    await page.reload()
    await expect(page.getByRole('heading', { name: 'ユーザー管理' })).toBeVisible()

    await page.getByRole('button', { name: '言語切り替え' }).click()
    await page.getByRole('menuitemradio', { name: 'English' }).click()
    await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible()
    await expect(page.getByText('Total: 57')).toBeVisible()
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

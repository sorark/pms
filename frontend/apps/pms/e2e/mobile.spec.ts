import { expect, test } from '@playwright/test'

/** 手机（窄屏 + 触摸屏）：卡片列表、新建页面、原生日期框 */
test('手机：社员一览为卡片，新建社员（原生日期框）', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('用户名').fill('admin')
  await page.getByLabel('密码').fill('admin123')
  await page.getByRole('button', { name: '登录' }).click()
  // 登录后为首页（手机上为一列）
  await expect(page).toHaveURL(/\/dashboard/)
  await expect(page.getByRole('region', { name: '我的待办' })).toBeVisible()
  await page.goto('/employees')
  await expect(page.getByText('共 16 条')).toBeVisible()

  // 列表为卡片，没有横向滚动
  await expect(page.getByRole('table')).toHaveCount(0)
  await expect(page.locator('[data-slot=data-table-card]')).toHaveCount(10)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )

  await page.getByRole('link', { name: '新建社员' }).click()
  await expect(page.getByRole('heading', { name: '新建社员' })).toBeVisible()
  await page.getByLabel('社员编码').fill('E9002')
  await page.getByLabel('姓名', { exact: true }).fill('手机 三郎')
  await page.getByLabel('姓名（片假名）').fill('ｹｲﾀｲ ｻﾌﾞﾛｳ')
  await page.getByLabel('入职日').fill('2026-04-01')
  await page.getByLabel('离职日').fill('2026-03-31')
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page.getByText('离职日不能早于入职日')).toBeVisible()
  await page.getByLabel('离职日').fill('')
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page.getByText('创建成功')).toBeVisible()
  await expect(page.getByRole('heading', { name: '手机 三郎' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
})

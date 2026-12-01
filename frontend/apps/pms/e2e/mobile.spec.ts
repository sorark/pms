import { expect, test } from '@playwright/test'

/** 手机（窄屏 + 触摸屏）：卡片列表、全屏抽屉表单、原生日期框 */
test('手机：社员一览为卡片，新建社员（原生日期框）', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('用户名').fill('admin')
  await page.getByLabel('密码').fill('admin123')
  await page.getByRole('button', { name: '登录' }).click()
  await expect(page).toHaveURL(/\/employees/)
  await expect(page.getByText('共 16 条')).toBeVisible()

  // 列表为卡片，没有横向滚动
  await expect(page.getByRole('table')).toHaveCount(0)
  await expect(page.locator('[data-slot=data-table-card]')).toHaveCount(10)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )

  await page.getByRole('button', { name: '新建社员' }).click()
  const drawer = page.getByRole('dialog', { name: '新建社员' })
  await drawer.getByLabel('社员编码').fill('E9002')
  await drawer.getByLabel('姓名', { exact: true }).fill('手机 三郎')
  await drawer.getByLabel('姓名（片假名）').fill('ｹｲﾀｲ ｻﾌﾞﾛｳ')
  await drawer.getByLabel('入职日').fill('2026-04-01')
  await drawer.getByLabel('离职日').fill('2026-03-31')
  await drawer.getByRole('button', { name: '确定' }).click()
  await expect(drawer.getByText('离职日不能早于入职日')).toBeVisible()
  await drawer.getByLabel('离职日').fill('')
  await drawer.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('创建成功')).toBeVisible()
  await expect(page.getByText('共 17 条')).toBeVisible()
})

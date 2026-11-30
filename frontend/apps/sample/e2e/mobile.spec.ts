import { expect, test } from '@playwright/test'

/** 手机（窄屏 + 触摸屏）：菜单抽屉、卡片列表、底部筛选面板、全屏弹窗、原生下拉框 */
test('手机：客户管理的查看、筛选、新建、编辑、删除', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('用户名').fill('admin')
  await page.getByLabel('密码').fill('admin123')
  await page.getByRole('button', { name: '登录' }).click()
  await expect(page).toHaveURL(/\/dashboard/)

  // 菜单收在抽屉里
  await page.getByRole('button', { name: '打开菜单' }).click()
  await page.getByRole('button', { name: '业务示例' }).click()
  await page.getByRole('link', { name: '客户管理' }).click()
  await expect(page.getByText('共 57 条')).toBeVisible()

  // 列表为卡片，没有横向滚动
  await expect(page.getByRole('table')).toHaveCount(0)
  await expect(page.locator('[data-slot=data-table-card]')).toHaveCount(10)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )

  // 筛选条件在底部面板中，下拉框为原生 <select>
  await page.getByRole('button', { name: '筛选' }).click()
  const sheet = page.getByRole('dialog', { name: '筛选' })
  await sheet.getByLabel('等级').selectOption({ label: '重点客户' })
  await sheet.getByRole('button', { name: '查询' }).click()
  await expect(page).toHaveURL(/level=key/)
  await expect(page.getByRole('button', { name: /筛选\s*1/ })).toBeVisible()
  await page.getByRole('button', { name: /筛选/ }).click()
  await sheet.getByRole('button', { name: '重置' }).click()
  await expect(page.getByText('共 57 条')).toBeVisible()

  // 新建：全屏弹窗，原生下拉框
  await page.getByRole('button', { name: '新建客户' }).click()
  const dialog = page.getByRole('dialog', { name: '新建客户' })
  const box = await dialog.boundingBox()
  expect(box?.width).toBe(page.viewportSize()?.width)
  await dialog.getByLabel('名称').fill('手机客户')
  await dialog.getByLabel('邮箱').fill('mobile@example.com')
  await dialog.getByLabel('等级').selectOption({ label: '重点客户' })
  await dialog.getByRole('button', { name: '下一步' }).click()
  await expect(dialog.getByText('请确认以下内容')).toBeVisible()
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('创建成功')).toBeVisible()

  // 搜索并在卡片上编辑
  await page.getByRole('searchbox', { name: '关键字' }).fill('手机客户')
  await page.getByRole('searchbox', { name: '关键字' }).press('Enter')
  const card = page.locator('[data-slot=data-table-card]', { hasText: '手机客户' })
  await expect(card).toHaveCount(1)
  await expect(card.getByText('重点客户')).toBeVisible()
  await card.getByRole('button', { name: '编辑' }).click()
  await page.getByRole('dialog').getByLabel('名称').fill('手机客户改')
  await page.getByRole('dialog').getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('保存成功')).toBeVisible()

  // 删除
  await page
    .locator('[data-slot=data-table-card]', { hasText: '手机客户改' })
    .getByRole('button', { name: '删除' })
    .click()
  await page.getByRole('alertdialog').getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('删除成功')).toBeVisible()
})

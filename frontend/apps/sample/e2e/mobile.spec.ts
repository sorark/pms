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
  await page.getByRole('button', { name: '筛选', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: '筛选' })
  await sheet.getByLabel('等级').selectOption({ label: '重点客户' })
  await sheet.getByRole('button', { name: '查询' }).click()
  await expect(page).toHaveURL(/level=key/)
  await expect(page.getByRole('button', { name: /^筛选\s*1/ })).toBeVisible()
  await page.getByRole('button', { name: /^筛选/ }).click()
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

test('手机：项目间检查（结束日期早于发布日期显示在结束日期下，「至少填一项」显示在表单上方）', async ({
  page,
}) => {
  await page.goto('/login')
  await page.getByLabel('用户名').fill('admin')
  await page.getByLabel('密码').fill('admin123')
  await page.getByRole('button', { name: '登录' }).click()
  await expect(page).toHaveURL(/\/dashboard/)
  await page.getByRole('button', { name: '打开菜单' }).click()
  await page.getByRole('button', { name: '组件示例' }).click()
  await page.getByRole('link', { name: '表单控件' }).click()

  // 页面上另有日期范围控件，限定在表单内
  const form = page.locator('form')
  // 整体的检查在各项单独的检查都通过后才执行：先填好必填项
  await page.getByLabel('标题').fill('新项目')
  await page.getByLabel('分类').selectOption({ index: 1 })
  // 用键盘勾选：画面左下角的开发工具按钮可能盖住复选框
  await page.getByLabel('我已阅读并同意相关条款').focus()
  await page.keyboard.press('Space')
  await expect(page.getByLabel('我已阅读并同意相关条款')).toBeChecked()
  // 触摸屏上日期为原生控件
  await form.getByLabel('发布日期').fill('2026-12-10')
  await form.getByLabel('结束日期').fill('2026-12-01')
  await page.getByRole('button', { name: '提交' }).click()
  await expect(page.getByText('结束日期不能早于发布日期')).toBeVisible()
  await expect(form.getByLabel('结束日期')).toHaveAttribute('aria-invalid', 'true')
  const alert = page.locator('[data-slot=form-errors]')
  await expect(alert).toHaveText('联系电话和联系邮箱至少填写一项')

  await form.getByLabel('结束日期').fill('2026-12-20')
  await expect(page.getByText('结束日期不能早于发布日期')).toBeHidden()
  await page.getByLabel('联系邮箱').fill('a@example.com')
  await expect(alert).toBeHidden()
})

test('手机：点通知（铃铛）打开全屏的通知一览', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('用户名').fill('admin')
  await page.getByLabel('密码').fill('admin123')
  await page.getByRole('button', { name: '登录' }).click()
  await expect(page).toHaveURL(/\/dashboard/)

  await page.getByRole('button', { name: '通知', exact: true }).click()
  await expect(page).toHaveURL(/\/notifications/)
  await expect(page.getByText('暂无通知')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
})

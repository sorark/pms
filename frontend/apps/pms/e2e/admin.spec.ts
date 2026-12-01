import { expect, test, type Page } from '@playwright/test'

async function login(page: Page, username = 'admin', password = 'admin123') {
  await page.goto('/login')
  await page.getByLabel('用户名').fill(username)
  await page.getByLabel('密码').fill(password)
  await page.getByRole('button', { name: '登录' }).click()
  // 登录后先跳转，页面随后才切换：等主导航显示后再操作
  await expect(page.getByRole('navigation', { name: '主导航' })).toBeVisible()
}

const nav = (page: Page) => page.getByRole('navigation', { name: '主导航' })

async function openMenu(page: Page, name: string) {
  const link = nav(page).getByRole('link', { name })
  if (!(await link.isVisible())) await nav(page).getByRole('button', { name: '人员管理' }).click()
  await link.click()
}

test('登录后进入社员一览；按部门筛选包含下级部门', async ({ page }) => {
  await login(page)
  await expect(page).toHaveURL(/\/employees/)
  await expect(page.getByRole('heading', { name: '社员管理' })).toBeVisible()
  await expect(page.getByText('共 16 条')).toBeVisible()

  await page.getByRole('combobox', { name: '部门' }).click()
  await page.getByPlaceholder('输入关键字搜索').fill('DEV')
  await page.getByRole('option', { name: /開発本部/ }).click()
  await page.getByRole('button', { name: '查询' }).click()
  await expect(page.getByText('共 12 条')).toBeVisible()
})

test('新建社员：平假名自动转为片假名，退职日早于入职日时显示在退职日下', async ({ page }) => {
  await login(page)
  await page.getByRole('button', { name: '新建社员' }).click()
  const drawer = page.getByRole('dialog', { name: '新建社员' })
  await drawer.getByLabel('社员编码').fill('E9001')
  await drawer.getByLabel('姓名', { exact: true }).fill('新人 次郎')
  await drawer.getByLabel('姓名（片假名）').fill('しんじん じろう')
  // 日历中选择本月 10 日入职、5 日离职
  const pick = async (label: string, day: string) => {
    await drawer.getByLabel(label).click()
    await page
      .getByRole('dialog')
      .last()
      .getByRole('button')
      .filter({ hasText: new RegExp(`^${day}$`) })
      .click()
  }
  await pick('入职日', '10')
  await pick('离职日', '5')
  await drawer.getByRole('button', { name: '确定' }).click()
  await expect(drawer.getByText('离职日不能早于入职日')).toBeVisible()

  // 清除离职日后可以保存
  await drawer.getByRole('button', { name: '清除日期' }).last().click()
  await drawer.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('创建成功')).toBeVisible()
  await page.getByPlaceholder('编码、姓名、片假名、罗马字、邮箱').fill('E9001')
  await page.getByRole('button', { name: '查询' }).click()
  await expect(page.getByRole('row', { name: /新人 次郎/ })).toContainText('シンジン ジロウ')
})

test('部门：新建下级部门，有下级的部门不能删除', async ({ page }) => {
  await login(page)
  await openMenu(page, '部门')
  await expect(page.getByRole('heading', { name: '部门管理' })).toBeVisible()
  const row = page.getByRole('row', { name: /開発第二部/ })
  await row.getByRole('button', { name: '新建下级部门' }).click()
  const dialog = page.getByRole('dialog', { name: '新建部门' })
  await expect(dialog.getByRole('combobox', { name: '上级部门' })).toContainText('開発第二部')
  await dialog.getByLabel('部门编码').fill('DEV21')
  await dialog.getByLabel('部门名称').fill('第二部 第一課')
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('创建成功')).toBeVisible()
  await expect(page.getByRole('cell', { name: '第二部 第一課' })).toBeVisible()

  await page
    .getByRole('row', { name: /開発第二部/ })
    .getByRole('button', { name: '删除' })
    .click()
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: /删除|确定/ })
    .click()
  await expect(page.getByText('请先删除下级部门')).toBeVisible()
})

test('只读用户：可以查看社员详细，不能新建和编辑', async ({ page }) => {
  await login(page, 'viewer', 'viewer123')
  await expect(page.getByText('共 16 条')).toBeVisible()
  await expect(page.getByRole('button', { name: '新建社员' })).toHaveCount(0)
  await expect(page.getByRole('columnheader', { name: '操作' })).toHaveCount(0)
  await page.getByRole('button', { name: /山田 太郎/ }).click()
  const detail = page.getByRole('dialog', { name: '山田 太郎' })
  await expect(detail).toContainText('Taro Yamada')
  await expect(detail).toContainText('開発本部')
})

test('从社员画面创建登录账号，用新账号登录', async ({ page }) => {
  await login(page)
  await page.getByPlaceholder('编码、姓名、片假名、罗马字、邮箱').fill('E0003')
  await page.getByRole('button', { name: '查询' }).click()
  const row = page.getByRole('row', { name: /鈴木 一郎/ })
  await expect(row).toBeVisible()
  await row.getByRole('button', { name: '创建登录账号' }).click()

  const dialog = page.getByRole('dialog', { name: '为「鈴木 一郎」创建登录账号' })
  // 用户名默认取公司邮箱的 @ 前部分
  await expect(dialog.getByLabel('用户名')).toHaveValue('ichiro.suzuki')
  await dialog.getByLabel('初始密码').fill('short')
  await dialog.getByLabel('閲覧者').check()
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(dialog.getByText(/密码至少/)).toBeVisible()
  await dialog.getByLabel('初始密码').fill('suzuki-pass')
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('已创建登录账号')).toBeVisible()
  await expect(row).toContainText('ichiro.suzuki')
  await expect(row.getByRole('button', { name: '创建登录账号' })).toHaveCount(0)

  // 退出后用新账号登录（mock 模式下刷新页面会重置数据，所以不用 page.goto）
  await page.getByRole('button', { name: '用户菜单' }).click()
  await page.getByRole('menuitem', { name: '退出登录' }).click()
  await page.getByLabel('用户名').fill('ichiro.suzuki')
  await page.getByLabel('密码').fill('suzuki-pass')
  await page.getByRole('button', { name: '登录' }).click()
  await expect(page.getByRole('heading', { name: '社员管理' })).toBeVisible()
  await expect(page.getByRole('button', { name: '新建社员' })).toHaveCount(0)
})

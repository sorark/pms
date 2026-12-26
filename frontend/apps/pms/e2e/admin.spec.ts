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

/** 退出后以其他用户登录（不刷新页面，保留 mock 数据） */
async function switchUser(page: Page, username: string, password = 'viewer123') {
  await page.getByRole('button', { name: '用户菜单' }).click()
  await page.getByRole('menuitem', { name: '退出登录' }).click()
  await page.getByLabel('用户名').fill(username)
  await page.getByLabel('密码').fill(password)
  await page.getByRole('button', { name: '登录' }).click()
  await expect(nav(page)).toBeVisible()
}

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

/** 菜单分组（折叠时先展开） */
async function openMenu(page: Page, group: string, name: string) {
  const button = nav(page).getByRole('button', { name: group })
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click()
  await nav(page).getByRole('link', { name, exact: true }).click()
}

/** 登录后从菜单打开社员一览（首页为 dashboard） */
async function loginToEmployees(page: Page, username = 'admin', password = 'admin123') {
  await login(page, username, password)
  await openMenu(page, '人员管理', '社员')
  await expect(page.getByRole('heading', { name: '社员管理' })).toBeVisible()
}

test('首页：显示我的待办，有权限时显示经营', async ({ page }) => {
  // 一般社員：自分の待ち作業だけ（経営は表示しない）
  await login(page, 'member', 'viewer123')
  await expect(page.getByRole('heading', { name: /(早上|下午|晚上)好，中村 愛/ })).toBeVisible()
  // 承認権限がないので承認待ちは出さない
  await expect(page.getByTestId('stat-worktime')).toBeVisible()
  await expect(page.getByTestId('stat-approvals')).toHaveCount(0)
  const my = page.getByRole('region', { name: '我的待办' })
  await expect(my).toContainText('作业时间')
  await expect(my.getByRole('link', { name: /未申请/ })).toBeVisible()
  await expect(page.getByRole('region', { name: '经营' })).toHaveCount(0)

  // 部長：経営（粗利の推移）も表示
  await switchUser(page, 'bucho')
  await expect(page.getByRole('region', { name: '经营' })).toBeVisible()
  await expect(page.getByTestId('stat-approvals')).toBeVisible()
  await expect(page.getByTestId('profit-trend')).toBeVisible()
})

test('登录后进入首页；社员一览按部门筛选包含下级部门', async ({ page }) => {
  await login(page)
  await expect(page).toHaveURL(/\/dashboard/)
  await openMenu(page, '人员管理', '社员')
  await expect(page.getByRole('heading', { name: '社员管理' })).toBeVisible()
  await expect(page.getByText('共 16 条')).toBeVisible()

  await page.getByRole('combobox', { name: '部门' }).click()
  await page.getByPlaceholder('输入关键字搜索').fill('BIZ')
  await page.getByRole('option', { name: /事業本部/ }).click()
  await page.getByRole('button', { name: '查询' }).click()
  await expect(page.getByText('共 12 条')).toBeVisible()
})

test('新建社员（独立页面）：离开输入框时平假名转为片假名，退职日早于入职日时显示在退职日下', async ({
  page,
}) => {
  await loginToEmployees(page)
  await page.getByRole('link', { name: '新建社员' }).click()
  await expect(page).toHaveURL(/\/employees\/new/)
  await expect(page.getByRole('heading', { name: '新建社员' })).toBeVisible()
  // 表单按分组显示
  const basic = page.getByRole('region', { name: '基本信息' })
  await basic.getByLabel('社员编码').fill('E9001')
  await basic.getByLabel('姓名', { exact: true }).fill('新人 次郎')
  await basic.getByLabel('姓名（片假名）').fill('しんじん じろう')
  // 离开输入框时转为片假名
  await basic.getByLabel('罗马字').click()
  await expect(basic.getByLabel('姓名（片假名）')).toHaveValue('シンジン ジロウ')
  // 日历中选择本月 10 日入职、5 日离职
  const pick = async (label: string, day: string) => {
    await page.getByLabel(label).click()
    await page
      .getByRole('dialog')
      .last()
      .getByRole('button')
      .filter({ hasText: new RegExp(`^${day}$`) })
      .click()
  }
  await pick('入职日', '10')
  await pick('离职日', '5')
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page.getByText('离职日不能早于入职日')).toBeVisible()

  // 清除离职日后可以保存，保存后进入详细页面
  await page.getByRole('button', { name: '清除日期' }).last().click()
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page.getByText('创建成功')).toBeVisible()
  await expect(page.getByRole('heading', { name: '新人 次郎' })).toBeVisible()
  await expect(page.getByText('E9001 · シンジン ジロウ')).toBeVisible()

  // 面包屑的「社员」可以返回一览
  await page
    .getByRole('navigation', { name: 'breadcrumb' })
    .getByRole('link', { name: '社员' })
    .click()
  await page.getByPlaceholder('编码、姓名、片假名、罗马字、邮箱').fill('E9001')
  await page.getByRole('button', { name: '查询' }).click()
  await expect(page.getByRole('row', { name: /新人 次郎/ })).toContainText('シンジン ジロウ')
})

test('新建社员时同时创建登录用户', async ({ page }) => {
  await loginToEmployees(page)
  await page.getByRole('link', { name: '新建社员' }).click()
  await page.getByLabel('社员编码').fill('E9003')
  await page.getByLabel('姓名', { exact: true }).fill('同時 五郎')
  await page.getByLabel('姓名（片假名）').fill('ドウジ ゴロウ')
  await page.getByLabel('公司邮箱').fill('goro@example.com')
  await page.getByLabel('入职日').click()
  await page.getByRole('dialog').last().getByRole('button').filter({ hasText: /^10$/ }).click()

  const account = page.getByRole('region', { name: '登录用户' })
  await expect(account.getByLabel('用户名')).toHaveCount(0)
  await account.getByLabel('同时创建登录用户').click()
  // 创建新用户时不能再关联已有用户
  await expect(account.getByRole('combobox', { name: '关联已有用户' })).toHaveCount(0)
  // 权限规则自动分配的角色（正式员工 → 基本利用）：勾选・不可改
  const basic = account.getByRole('checkbox', { name: /基本利用/ })
  await expect(basic).toBeChecked()
  await expect(basic).toBeDisabled()
  await expect(account.getByText(/由权限规则按部门・职务・员工类别自动分配/)).toBeVisible()
  await account.getByLabel('用户名').fill('viewer')
  await account.getByLabel('社員閲覧').check()
  await page.getByRole('button', { name: '保存' }).click()
  // 用户名重复：显示在用户名下，社员也没有保存
  await expect(account.getByText('用户名已存在')).toBeVisible()

  await account.getByLabel('用户名').fill('goro')
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page.getByText('创建成功')).toBeVisible()
  await expect(page.getByRole('heading', { name: '同時 五郎' })).toBeVisible()
  // 接着发设置密码链接：有公司邮箱时可以邮件发送
  const linkDialog = page.getByTestId('password-link-dialog')
  await expect(
    linkDialog.getByText('已创建用户「同時 五郎」。请把设置密码链接发给本人。'),
  ).toBeVisible()
  await expect(linkDialog.getByText('收件地址：goro@example.com')).toBeVisible()
  await linkDialog.getByRole('button', { name: '发送邮件' }).click()
  await expect(linkDialog.getByText(/已发送到 goro@example\.com/)).toBeVisible()
  await linkDialog.getByRole('button', { name: '关闭' }).last().click()
  await expect(page).not.toHaveURL(/passwordLink/)
  await expect(page.getByText('goro', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '创建登录用户' })).toHaveCount(0)
})

test('编辑社员后返回详细页面，修改历史中可以看到变更', async ({ page }) => {
  await loginToEmployees(page)
  await page
    .getByRole('row', { name: /山田 太郎/ })
    .getByRole('link', { name: '编辑' })
    .click()
  await expect(page.getByRole('heading', { name: '编辑社员「山田 太郎」' })).toBeVisible()
  await page.getByLabel('电话号码').fill('03-1111-2222')
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page.getByText('保存成功')).toBeVisible()
  await expect(page.getByRole('heading', { name: '山田 太郎' })).toBeVisible()
  await expect(page.getByText('03-1111-2222')).toBeVisible()

  await page.getByRole('tab', { name: '修改历史' }).click()
  await expect(page).toHaveURL(/tab=history/)
  await expect(page.getByText('03-1111-2222')).toBeVisible()
})

test('编辑还没有用户的社员时可以创建登录用户', async ({ page }) => {
  await loginToEmployees(page)
  await page
    .getByRole('row', { name: /高橋 美咲/ })
    .getByRole('link', { name: '编辑' })
    .click()
  const account = page.getByRole('region', { name: '登录用户' })
  await account.getByLabel('同时创建登录用户').click()
  // 用户名默认取公司邮箱的 @ 前部分
  await expect(account.getByLabel('用户名')).toHaveValue('misaki.takahashi')
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page.getByText('保存成功')).toBeVisible()
  // 设置密码链接可以稍后再发（详细画面的「设置密码链接」按钮）
  await page.getByTestId('password-link-dialog').getByRole('button', { name: '稍后再发' }).click()
  await expect(page.getByRole('button', { name: '设置密码链接' })).toBeVisible()
  await expect(page.getByText('misaki.takahashi', { exact: true })).toBeVisible()

  // 已有用户的社员：编辑页面不显示「同时创建登录用户」
  await page.getByRole('link', { name: '编辑' }).click()
  await expect(page.getByRole('combobox', { name: '关联已有用户' })).toBeVisible()
  await expect(page.getByLabel('同时创建登录用户')).toHaveCount(0)
})

test('有未保存的修改时，离开页面前确认', async ({ page }) => {
  await loginToEmployees(page)
  await page.getByRole('link', { name: '新建社员' }).click()
  const breadcrumb = page.getByRole('navigation', { name: 'breadcrumb' })
  // 没有修改时直接离开
  await breadcrumb.getByRole('link', { name: '社员' }).click()
  await expect(page.getByRole('heading', { name: '社员管理' })).toBeVisible()

  await page.getByRole('link', { name: '新建社员' }).click()
  await page.getByLabel('社员编码').fill('E9009')
  await breadcrumb.getByRole('link', { name: '社员' }).click()
  const dialog = page.getByRole('alertdialog', { name: '离开此页面？' })
  await dialog.getByRole('button', { name: '继续编辑' }).click()
  await expect(page.getByLabel('社员编码')).toHaveValue('E9009')

  await page.getByRole('button', { name: '取消' }).click()
  await dialog.getByRole('button', { name: '离开' }).click()
  await expect(page.getByRole('heading', { name: '社员管理' })).toBeVisible()
})

test('基础数据：部门・职务的维护画面只对有编辑权限的人显示，公司日历全员可看', async ({ page }) => {
  await login(page, 'viewer', 'viewer123')
  const button = nav(page).getByRole('button', { name: '基础数据' })
  await button.click()
  await expect(nav(page).getByRole('link', { name: '公司日历', exact: true })).toBeVisible()
  await expect(nav(page).getByRole('link', { name: '部门', exact: true })).toHaveCount(0)
  await expect(nav(page).getByRole('link', { name: '职务', exact: true })).toHaveCount(0)
  await page.goto('/depts')
  await expect(page.getByText('没有访问该页面的权限')).toBeVisible()
})

test('部门：新建下级部门，有下级的部门不能删除', async ({ page }) => {
  await login(page)
  await openMenu(page, '基础数据', '部门')
  await expect(page.getByRole('heading', { name: '部门管理' })).toBeVisible()
  const row = page.getByRole('row', { name: /第二開発部/ })
  await row.getByRole('button', { name: '新建下级部门' }).click()
  const dialog = page.getByRole('dialog', { name: '新建部门' })
  await expect(dialog.getByRole('combobox', { name: '上级部门' })).toContainText('第二開発部')
  await dialog.getByLabel('部门编码').fill('SS21')
  await dialog.getByLabel('部门名称').fill('第二部 第一課')
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('创建成功')).toBeVisible()
  await expect(page.getByRole('cell', { name: '第二部 第一課' })).toBeVisible()

  await page
    .getByRole('row', { name: /第二開発部/ })
    .getByRole('button', { name: '删除' })
    .click()
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: /删除|确定/ })
    .click()
  await expect(page.getByText('请先删除下级部门')).toBeVisible()
})

test('只读用户：可以查看社员详细，不能新建和编辑', async ({ page }) => {
  await loginToEmployees(page, 'viewer', 'viewer123')
  await expect(page.getByText('共 16 条')).toBeVisible()
  await expect(page.getByRole('link', { name: '新建社员' })).toHaveCount(0)
  await expect(page.getByRole('columnheader', { name: '操作' })).toHaveCount(0)
  await page.getByRole('link', { name: /山田 太郎/ }).click()
  await expect(page.getByRole('heading', { name: '山田 太郎' })).toBeVisible()
  await expect(page.getByText('Taro Yamada')).toBeVisible()
  await expect(page.getByText('本社', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: '编辑' })).toHaveCount(0)
  // 修改历史を見られない人には「基本信息」だけなのでタブ自体を出さない
  await expect(page.getByRole('tab')).toHaveCount(0)
  // 返回：一覧に戻る
  await page.getByRole('button', { name: '返回' }).click()
  await expect(page.getByText('共 16 条')).toBeVisible()
})

test('从社员画面创建登录用户，用新用户登录', async ({ page }) => {
  await loginToEmployees(page)
  await page.getByPlaceholder('编码、姓名、片假名、罗马字、邮箱').fill('E0007')
  await page.getByRole('button', { name: '查询' }).click()
  await page.getByRole('link', { name: /渡辺 翔/ }).click()
  await expect(page.getByRole('heading', { name: '渡辺 翔' })).toBeVisible()
  await page.getByRole('button', { name: '创建登录用户' }).click()

  const dialog = page.getByRole('dialog', { name: '为「渡辺 翔」创建登录用户' })
  // 用户名默认取公司邮箱的 @ 前部分
  await expect(dialog.getByLabel('用户名')).toHaveValue('sho.watanabe')
  await expect(dialog.getByLabel(/密码/)).toHaveCount(0)
  await dialog.getByLabel('社員閲覧').check()
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('已创建登录用户')).toBeVisible()
  await expect(page.getByText('sho.watanabe', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '创建登录用户' })).toHaveCount(0)

  // 接着生成设置密码链接，本人设置密码后登录
  const linkDialog = page.getByTestId('password-link-dialog')
  await linkDialog.getByRole('button', { name: '生成链接' }).click()
  const url = await linkDialog.getByTestId('password-link-url').inputValue()
  await page.keyboard.press('Escape')
  await setPasswordByLink(page, url, 'watanabe-pass')
  await page.getByLabel('用户名').fill('sho.watanabe')
  await page.getByLabel('密码').fill('watanabe-pass')
  await page.getByRole('button', { name: '登录' }).click()
  await expect(page).toHaveURL(/\/dashboard/)
  await openMenu(page, '人员管理', '社员')
  await expect(page.getByRole('heading', { name: '社员管理' })).toBeVisible()
  await expect(page.getByRole('link', { name: '新建社员' })).toHaveCount(0)
})

test('振込口座：経理担当が登録・変更すると本人に通知、閲覧者には表示されない', async ({ page }) => {
  // 口座は財務経理部の経理担当（権限ルールで付与）
  await loginToEmployees(page, 'keiri', 'viewer123')
  // 未登録の社員に登録（名義の初期値は社員のカナ、確認画面あり）
  await page.getByPlaceholder('编码、姓名、片假名、罗马字、邮箱').fill('E0007')
  await page.getByRole('button', { name: '查询' }).click()
  await page.getByRole('link', { name: /渡辺 翔/ }).click()
  const card = page.getByTestId('bank-account')
  await expect(card.getByText('未登记')).toBeVisible()
  await card.getByRole('button', { name: '登记' }).click()
  const dialog = page.getByRole('dialog', { name: /的振込口座/ })
  // 金融機関・支店はマスタから検索して選ぶ（支店は金融機関を選ぶまで選べない）
  const branch = dialog.getByRole('combobox', { name: '支店' })
  await expect(branch).toBeDisabled()
  await dialog.getByRole('combobox', { name: '金融机构' }).click()
  await page.getByPlaceholder('输入关键字搜索').fill('みずほ')
  await page.getByRole('option', { name: '0001 みずほ銀行' }).click()
  await dialog.getByLabel('口座号码').fill('123')
  await dialog.getByRole('button', { name: '下一步' }).click()
  // 支店が未選択（項目の下に表示、名称のエラーは出ない）
  await expect(dialog.getByText('必填')).toHaveCount(1)
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  await branch.click()
  await page.getByPlaceholder('输入关键字搜索').fill('とうきよう')
  await page.getByRole('option', { name: '001 東京営業部' }).click()
  await expect(branch).toHaveText('001 東京営業部')
  await dialog.getByRole('button', { name: '下一步' }).click()
  await expect(dialog.getByText('请确认以下内容')).toBeVisible()
  await expect(dialog.getByText('001 東京営業部').first()).toBeVisible()
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(dialog).toBeHidden()
  await expect(card.getByText('0000123')).toBeVisible()
  await expect(card.getByText('0001 みずほ銀行')).toBeVisible()

  // 本人（viewer = E0005 田中 健太）の口座を変更
  await openMenu(page, '人员管理', '社员')
  await page.getByPlaceholder('编码、姓名、片假名、罗马字、邮箱').fill('E0005')
  await page.getByRole('button', { name: '查询' }).click()
  await page.getByRole('link', { name: /田中 健太/ }).click()
  await card.getByRole('button', { name: '编辑' }).click()
  // 金融機関を変えると支店は選び直し
  await expect(dialog.getByRole('combobox', { name: '支店' })).toHaveText('001 東京営業部')
  await dialog.getByRole('combobox', { name: '金融机构' }).click()
  await page.getByPlaceholder('输入关键字搜索').fill('0005')
  await page.getByRole('option', { name: '0005 三菱ＵＦＪ銀行' }).click()
  await expect(dialog.getByRole('combobox', { name: '支店' })).toHaveText('选择支店')
  await dialog.getByRole('combobox', { name: '支店' }).click()
  await page.getByPlaceholder('输入关键字搜索').fill('shibuya')
  await page.getByRole('option', { name: '135 渋谷' }).click()
  await dialog.getByLabel('口座号码').fill('7654321')
  await dialog.getByRole('button', { name: '下一步' }).click()
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(card.getByText('7654321')).toBeVisible()
  await expect(card.getByText('0005 三菱ＵＦＪ銀行')).toBeVisible()
  await expect(card.getByText('135 渋谷')).toBeVisible()

  // 本人には通知、口座は見えない（employee:bank なし）
  await page.getByRole('button', { name: '用户菜单' }).click()
  await page.getByRole('menuitem', { name: '退出登录' }).click()
  await page.getByLabel('用户名').fill('viewer')
  await page.getByLabel('密码').fill('viewer123')
  await page.getByRole('button', { name: '登录' }).click()
  await expect(nav(page)).toBeVisible()
  await page.getByRole('button', { name: '通知（1 条未读）' }).click()
  await expect(page.getByText('加藤 由美 修改了你的振込口座。如有疑问请联系管理员。')).toBeVisible()
  await page.keyboard.press('Escape')
  await openMenu(page, '人员管理', '社员')
  await page.getByRole('link', { name: /田中 健太/ }).click()
  await expect(page.getByRole('heading', { name: '田中 健太' })).toBeVisible()
  await expect(page.getByTestId('bank-account')).toHaveCount(0)
})

test('マイページ：本人が連絡先を変更すると人事担当に通知、口座は申請のみ', async ({ page }) => {
  await login(page, 'viewer', 'viewer123')
  // 右上角的姓名下显示本人的部署・役職
  await expect(page.getByTestId('user-info')).toHaveText('第一開発部 · 主任')
  // 承認権限がない：「待我承认」メニューとホームの承認待ちは出さない（我的申请は出す）
  await expect(page.getByTestId('stat-worktime')).toBeVisible()
  await expect(page.getByTestId('stat-approvals')).toHaveCount(0)
  await nav(page).getByRole('button', { name: '申请与承认' }).click()
  await expect(nav(page).getByRole('link', { name: '我的申请' })).toBeVisible()
  await expect(nav(page).getByRole('link', { name: /待我承认/ })).toHaveCount(0)
  await openMenu(page, '我的业务', '我的信息')
  await expect(page.getByRole('heading', { name: '我的信息' })).toBeVisible()
  await expect(page.getByText('E0005')).toBeVisible()
  // 年休の残日数、明細は年休画面へ
  const leave = page.getByTestId('my-leave')
  await expect(leave.getByText('余额')).toBeVisible()
  await expect(leave.getByRole('link', { name: '查看明细' })).toHaveAttribute('href', /\/leaves\//)
  const bank = page.getByTestId('my-bank-account')
  await expect(bank.getByText('1234564')).toBeVisible()
  // 口座は直接編集できず、変更は申請
  await expect(bank.getByRole('button', { name: '编辑' })).toHaveCount(0)
  await expect(bank.getByRole('button', { name: '申请变更' })).toBeVisible()

  const contact = page.getByTestId('my-contact')
  await contact.getByRole('button', { name: '编辑' }).click()
  const dialog = page.getByRole('dialog', { name: '修改联系方式' })
  await dialog.getByLabel('邮政编码').fill('1000001')
  await dialog.getByLabel('最近车站').fill('東京')
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(dialog).toBeHidden()
  await expect(contact.getByText('100-0001')).toBeVisible()

  // 人事担当（employee:edit）に通知。リンクで社員詳細へ
  await page.getByRole('button', { name: '用户菜单' }).click()
  await page.getByRole('menuitem', { name: '退出登录' }).click()
  await page.getByLabel('用户名').fill('hr')
  await page.getByLabel('密码').fill('viewer123')
  await page.getByRole('button', { name: '登录' }).click()
  await page.getByRole('button', { name: '通知（1 条未读）' }).click()
  await page.getByText('田中 健太 修改了联系方式').click()
  await expect(page.getByRole('heading', { name: '田中 健太' })).toBeVisible()
  await expect(page.getByText('100-0001')).toBeVisible()
})

test('マイページ：社員が紐付いていないユーザーには案内を表示', async ({ page }) => {
  await login(page)
  await openMenu(page, '我的业务', '我的信息')
  await expect(page.getByText('当前用户没有关联社员信息。如需使用请联系人事负责人')).toBeVisible()
  await expect(page.getByTestId('user-info')).toHaveCount(0)
})

test('社員情報変更申請：本人が氏名の変更を申請 → 人事担当が承認 → マイページに反映', async ({
  page,
}) => {
  const relogin = async (username: string) => {
    await page.getByRole('button', { name: '用户菜单' }).click()
    await page.getByRole('menuitem', { name: '退出登录' }).click()
    await page.getByLabel('用户名').fill(username)
    await page.getByLabel('密码').fill('viewer123')
    await page.getByRole('button', { name: '登录' }).click()
    await expect(nav(page)).toBeVisible()
  }
  await login(page, 'viewer', 'viewer123')
  await openMenu(page, '我的业务', '我的信息')
  const profile = page.getByTestId('my-profile')
  await profile.getByRole('button', { name: '申请变更' }).click()
  const dialog = page.getByRole('dialog', { name: '姓名等变更申请' })
  await dialog.getByLabel('姓名', { exact: true }).fill('鈴木 健太')
  await dialog.getByLabel('姓名（片假名）').fill('すずき けんた')
  await dialog.getByLabel('申请理由').fill('结婚改姓')
  await dialog.getByRole('button', { name: '下一步' }).click()
  await expect(dialog.getByText('スズキ ケンタ')).toBeVisible()
  await dialog.getByRole('button', { name: '提交申请' }).click()
  await expect(dialog).toBeHidden()
  // 申请中は再度申請できず、申請を開くボタンになる
  await expect(profile.getByRole('link', { name: '申请中' })).toBeVisible()

  // 人事担当：待我承认 → 変更前後を確認して承認
  await relogin('hr')
  await nav(page).getByRole('button', { name: '申请与承认' }).click()
  await nav(page)
    .getByRole('link', { name: /待我承认/ })
    .click()
  await page.getByRole('link', { name: 'E0005 田中 健太' }).click()
  await expect(page.getByRole('heading', { name: '姓名等变更：E0005 田中 健太' })).toBeVisible()
  await expect(page.getByText('结婚改姓')).toBeVisible()
  // 変更のあった行が強調される（氏名・カナが変更、性別などは変更なし）
  await expect(page.locator('li[data-changed="true"]')).toHaveCount(2)
  await page.getByRole('main').getByRole('button', { name: '承认', exact: true }).click()
  await page.getByRole('dialog', { name: '承认' }).getByRole('button', { name: '承认' }).click()
  await expect(page.getByText('已承认').first()).toBeVisible()

  // 本人：マイページに反映
  await relogin('viewer')
  await openMenu(page, '我的业务', '我的信息')
  await expect(profile.getByText('鈴木 健太')).toBeVisible()
  await expect(profile.getByText('スズキ ケンタ')).toBeVisible()
  await expect(profile.getByRole('button', { name: '申请变更' })).toBeVisible()
})

test('角色管理の自動付与：総務部のシステム運用担当が条件を試算して追加し、対象者を確認', async ({
  page,
}) => {
  await login(page, 'sysops', 'viewer123')
  await nav(page).getByRole('button', { name: '系统管理' }).click()
  await nav(page).getByRole('link', { name: '角色管理' }).click()
  const hrRow = page.getByRole('row', { name: /人事管理/ })
  await expect(hrRow.getByTestId('auto-assign')).toContainText('人事部（含下级部门）')
  await expect(page.getByRole('row', { name: /社員閲覧/ })).toContainText('仅手动分配')

  // 対象者：人事部の条件 → 佐藤 花子
  await hrRow.getByRole('button', { name: '查看「人事部（含下级部门）」的适用对象' }).click()
  const members = page.getByRole('dialog', { name: '适用对象' })
  await expect(members.getByText('佐藤 花子')).toBeVisible()
  await page.keyboard.press('Escape')

  // 社員閲覧に条件を追加：条件なしはエラー、条件を入れると対象者を試算
  await page.getByRole('button', { name: '「社員閲覧」的自动分配设置' }).click()
  const settings = page.getByRole('dialog', { name: '「社員閲覧」的自动分配' })
  await expect(settings.getByText('还没有条件')).toBeVisible()
  await settings.getByRole('button', { name: '添加条件' }).click()
  const form = page.getByRole('dialog', { name: '添加条件' })
  await expect(form.getByTestId('rule-preview')).toContainText('指定条件后显示符合的用户')
  await form.getByRole('button', { name: '确定' }).click()
  await expect(form.getByRole('alert')).toHaveText('请至少指定部门、职位、员工类别中的一项')

  await form.getByRole('combobox', { name: '职位' }).click()
  await page.getByRole('option', { name: /課長/ }).click()
  // 「该职位及以上」默认开启：課長以上 = 佐藤（部長）・鈴木（事業部長）・伊藤（課長）
  await expect(form.getByTestId('rule-preview')).toContainText('符合条件的用户：3 人')
  await form.getByLabel('正式员工').check()
  await form.getByLabel('备注').fill('管理職は社員を閲覧')
  await form.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('创建成功')).toBeVisible()
  await expect(settings.getByTestId('role-rule')).toContainText('課長及以上・正式员工')
  await expect(settings.getByTestId('role-rule')).toContainText('管理職は社員を閲覧')
  await page.keyboard.press('Escape')
  await expect(
    page.getByRole('row', { name: /社員閲覧/ }).getByTestId('auto-assign'),
  ).toContainText('課長及以上・正式员工')
})

test('取引先：事業部長が登録（コード自動採番）・担当者を追加、一般社員は参照のみ', async ({
  page,
}) => {
  await login(page, 'bucho', 'viewer123')
  await nav(page).getByRole('button', { name: '基础数据' }).click()
  await nav(page).getByRole('link', { name: '取引先' }).click()
  await expect(page.getByRole('heading', { name: '取引先管理' })).toBeVisible()
  await expect(page.getByText('共 5 条')).toBeVisible()

  await page.getByRole('link', { name: '新建取引先' }).click()
  await page.getByLabel('取引先名', { exact: true }).fill('株式会社テスト商事')
  await page.getByLabel('取引先名（假名）').fill('てすとしょうじ')
  // 区分を外すと表单上方にエラー
  await page.getByLabel('顾客').uncheck()
  await page.getByLabel('締日').click()
  await page.getByRole('option', { name: '20日', exact: true }).click()
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page.getByRole('alert')).toContainText('请至少选择顾客、协力会社中的一项')
  await expect(page.getByText('締日、支付月、支付日请一起填写', { exact: true })).toBeVisible()
  await page.getByLabel('协力会社').check()
  await page.getByLabel('支付月').click()
  await page.getByRole('option', { name: '次月', exact: true }).click()
  await page.getByLabel('支付日').click()
  await page.getByRole('option', { name: '月末' }).click()
  await page.getByRole('combobox', { name: '本公司担当' }).click()
  await page.getByPlaceholder('输入关键字搜索').fill('鈴木')
  await page.getByRole('option', { name: 'E0003 鈴木 一郎' }).click()
  await page.getByRole('button', { name: '保存' }).click()

  // 詳細：コードは自動採番、支払条件の表示
  await expect(page.getByRole('heading', { name: '株式会社テスト商事' })).toBeVisible()
  await expect(page.getByText('T006 · テストショウジ')).toBeVisible()
  await expect(page.getByText('20日截止，次月月末支付')).toBeVisible()

  // 担当者を追加（最初の担当者は主担当）
  const contacts = page.getByTestId('partner-contacts')
  await expect(contacts.getByText('还没有担当者')).toBeVisible()
  await contacts.getByRole('button', { name: '添加担当者' }).click()
  const dialog = page.getByRole('dialog', { name: '添加担当者' })
  await dialog.getByLabel('姓名', { exact: true }).fill('青木 学')
  await dialog.getByLabel('邮箱').fill('aoki@example.com')
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(dialog).toBeHidden()
  await expect(contacts.getByText('青木 学')).toBeVisible()
  await expect(contacts.getByText('主担当', { exact: true })).toBeVisible()

  // 一般社員：参照のみ（登録・編集ボタンなし）。mock はページ読み込みで初期データに戻る
  await page.getByRole('button', { name: '用户菜单' }).click()
  await page.getByRole('menuitem', { name: '退出登录' }).click()
  await login(page, 'member', 'viewer123')
  await page.goto('/partners')
  await expect(page.getByText('共 5 条')).toBeVisible()
  await expect(page.getByRole('link', { name: '新建取引先' })).toHaveCount(0)
  await page.getByRole('link', { name: /株式会社さくらシステムズ/ }).click()
  await expect(page.getByText('桜井 一郎')).toBeVisible()
  await expect(page.getByRole('button', { name: '添加担当者' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: '编辑' })).toHaveCount(0)
})

test('取引先の振込口座・所属社員：経理担当が協力会社の口座を登録、社員の所属会社から取引先へ', async ({
  page,
}) => {
  // 経理担当：取引先の参照（財務経理部の取引先管理）、口座（partner:bank）、社員の参照
  await login(page, 'keiri', 'viewer123')
  await nav(page).getByRole('button', { name: '基础数据' }).click()
  await nav(page).getByRole('link', { name: '取引先' }).click()
  await page.getByRole('link', { name: /有限会社システムワークス/ }).click()
  await expect(page.getByRole('heading', { name: '有限会社システムワークス' })).toBeVisible()

  // 所属社員（BP）
  const staff = page.getByTestId('partner-employees')
  await expect(staff.getByText('井上 亮')).toBeVisible()
  await expect(staff.getByText('林 正人')).toBeVisible()

  // 口座を登録（名義の初期値は取引先のカナ、確認画面あり）
  const card = page.getByTestId('partner-bank-account')
  await expect(card.getByText('未登记')).toBeVisible()
  await card.getByRole('button', { name: '登记' }).click()
  const dialog = page.getByRole('dialog', { name: /的振込口座/ })
  await expect(dialog.getByLabel('口座名义（片假名）')).toHaveValue('システムワークス')
  await dialog.getByRole('combobox', { name: '金融机构' }).click()
  await page.getByPlaceholder('输入关键字搜索').fill('0009')
  await page.getByRole('option', { name: '0009 三井住友銀行' }).click()
  await dialog.getByRole('combobox', { name: '支店' }).click()
  await page.getByPlaceholder('输入关键字搜索').fill('220')
  await page.getByRole('option', { name: '220 神田駅前' }).click()
  await dialog.getByLabel('口座号码').fill('12')
  await dialog.getByRole('button', { name: '下一步' }).click()
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(dialog).toBeHidden()
  await expect(card.getByText('0000012')).toBeVisible()

  // 社員の所属会社から取引先の詳細へ
  await staff.getByRole('link', { name: '井上 亮' }).click()
  await expect(page.getByRole('heading', { name: '井上 亮' })).toBeVisible()
  await page.getByRole('link', { name: '有限会社システムワークス' }).click()
  await expect(page.getByRole('heading', { name: '有限会社システムワークス' })).toBeVisible()
  await expect(card.getByText('0000012')).toBeVisible()

  // 顧客だけの取引先には登録できない
  await nav(page).getByRole('link', { name: '取引先' }).click()
  await page.getByRole('link', { name: /株式会社さくらシステムズ/ }).click()
  await expect(card.getByText('只有协力会社可以登记')).toBeVisible()
  await expect(card.getByRole('button', { name: '登记' })).toHaveCount(0)
})

test('受注の契約更新：前の受注をコピーして次の期間（同じ長さ）の受注を登録', async ({ page }) => {
  await login(page, 'bucho', 'viewer123')
  await page.goto('/orders')
  await page.getByRole('link', { name: '基幹システム保守・開発支援' }).click()
  await page.getByRole('link', { name: '契约更新' }).click()
  await expect(
    page.getByRole('heading', { name: '契约更新：基幹システム保守・開発支援' }),
  ).toBeVisible()
  await expect(page.getByLabel('件名')).toHaveValue('基幹システム保守・開発支援')
  await expect(page.getByLabel('品目（第 2 行）')).toHaveValue('PG（開発支援）')
  await page.getByRole('button', { name: '保存' }).click()

  // 2026-04-01〜2027-03-31 の次は 2027-04-01〜2028-03-31（見込み）
  await expect(page.getByRole('heading', { name: '基幹システム保守・開発支援' })).toBeVisible()
  await expect(page.getByRole('main')).toContainText('2028-03-31')
  await expect(page.getByRole('main')).toContainText('预计')
})

test('受注：事業部長が明細付きで見込み登録（番号は自動採番、金額は保存時に計算）→ 承認申請 → 承認で受注、取引先詳細にも表示、一般社員は参照のみ', async ({
  page,
}) => {
  await login(page, 'bucho', 'viewer123')
  await nav(page).getByRole('button', { name: '受注管理' }).click()
  await nav(page).getByRole('link', { name: '受注' }).click()
  await expect(page.getByRole('heading', { name: '受注管理' })).toBeVisible()
  await expect(page.getByText('共 7 条')).toBeVisible()

  await page.getByRole('link', { name: '新建受注' }).click()
  const basic = page.getByRole('region', { name: '基本信息' })
  // プロジェクトを選ぶと顧客・部署・営業担当がプロジェクトから入る
  await basic.getByRole('combobox', { name: '项目' }).click()
  await page.getByPlaceholder('输入关键字搜索').fill('さくら')
  await page.getByRole('option', { name: /さくらシステムズ 基幹システム/ }).click()
  await expect(basic.getByRole('combobox', { name: '顾客' })).toContainText(
    '株式会社さくらシステムズ',
  )
  await basic.getByLabel('件名').fill('E2E テスト案件')
  // 受注にするのは承認：新建では見込み・失注・取消だけ選べる
  await basic.getByLabel('状态').click()
  await expect(page.getByRole('option', { name: '受注', exact: true })).toHaveCount(0)
  await page.getByRole('option', { name: '预计', exact: true }).click()

  // 日历中选择本月的日期（15〜22 日不会与前后月份的日期重复）
  const pick = async (scope: ReturnType<Page['getByRole']>, label: string, day: string) => {
    await scope.getByLabel(label).click()
    await page
      .getByRole('dialog')
      .last()
      .getByRole('button')
      .filter({ hasText: new RegExp(`^${day}$`) })
      .click()
  }
  const period = page.getByRole('region', { name: '期间・担当' })
  await pick(period, '开始日', '15')
  await pick(period, '结束日', '22')
  await expect(period.getByRole('combobox', { name: '担当部门' })).toContainText('第一開発部')
  await expect(period.getByRole('combobox', { name: '营业担当' })).toContainText('鈴木 一郎')

  // 明細 1 行目：人月・上下割（期間・備考は行の下に常に表示、精算条件は上下割を選ぶと加わる）
  const cell = (label: string, row: number) => page.getByLabel(`${label}（第 ${row} 行）`)
  const detail1 = page.getByRole('group', { name: '第 1 行的详细' })
  await cell('品目', 1).fill('SE')
  await cell('单价', 1).fill('800000')
  await cell('数量', 1).fill('6')
  await expect(detail1.getByLabel('超过单价')).toHaveCount(0)
  await cell('精算', 1).click()
  await page.getByRole('option', { name: '上下割' }).click()
  await detail1.getByLabel('基准时间（下限）').fill('140')
  await detail1.getByLabel('基准时间（上限）').fill('180')
  await detail1.getByLabel('超过单价').fill('5000')
  await detail1.getByLabel('备注', { exact: true }).fill('リモート可')
  // 2 行目：式（精算の項目は表示しない）
  await page.getByRole('button', { name: '添加明细' }).click()
  await cell('品目', 2).fill('PG')
  await cell('单位', 2).click()
  await page.getByRole('option', { name: '式', exact: true }).click()
  await expect(cell('精算', 2)).toBeDisabled()
  await expect(cell('精算', 2)).toHaveText('无精算')
  await expect(
    page.getByRole('group', { name: '第 2 行的详细' }).getByLabel('超过单价'),
  ).toHaveCount(0)
  await cell('单价', 2).fill('3333')
  await cell('数量', 2).fill('0.33')

  // 控除単価が未入力：該当する行に表示
  await page.getByRole('button', { name: '保存' }).click()
  await expect(detail1.getByLabel('控除单价')).toHaveAttribute('aria-invalid', 'true')
  await pick(basic, '受注日', '16')
  await detail1.getByLabel('控除单价').fill('5700')
  await page.getByRole('button', { name: '保存' }).click()

  // 詳細：番号は自動採番、金額は 800,000 × 6 + 3,333 × 0.33（切り捨て 1,099）
  await expect(page.getByText('创建成功')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'E2E テスト案件' })).toBeVisible()
  await expect(page.getByText(/J2026-0007 · T001 株式会社さくらシステムズ/)).toBeVisible()
  const lines = page.getByTestId('order-lines')
  await expect(lines).toContainText('4,801,099')
  await expect(lines.getByRole('row', { name: /PG/ })).toContainText('1,099')
  await expect(lines.getByRole('row', { name: /SE/ })).toContainText(
    '140～180h（超过 5,000／控除 5,700）',
  )

  // 承認申請：承認待ちの間は変更できない
  await page.getByRole('button', { name: '申请承认' }).click()
  await page.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('已提交承认申请')).toBeVisible()
  await expect(page.getByRole('link', { name: '承认中' })).toBeVisible()
  await expect(page.getByRole('link', { name: '编辑' })).toHaveCount(0)

  // 管理员が承認 → 受注
  await switchUser(page, 'admin', 'admin123')
  await nav(page).getByRole('button', { name: '申请与承认' }).click()
  await nav(page)
    .getByRole('link', { name: /待我承认/ })
    .click()
  await page.getByRole('link', { name: /E2E テスト案件/ }).click()
  await expect(page.getByTestId('order-approval-detail')).toContainText('4,801,099')
  await page.getByRole('main').getByRole('button', { name: '承认', exact: true }).click()
  await page.getByRole('dialog', { name: '承认' }).getByRole('button', { name: '承认' }).click()
  await expect(page.getByText('已承认').first()).toBeVisible()
  await page.getByRole('link', { name: '打开受注' }).click()
  await expect(page.getByRole('heading', { name: 'E2E テスト案件' })).toBeVisible()
  await expect(page.getByRole('link', { name: '承认中' })).toHaveCount(0)
  await expect(page.getByTestId('order-basic')).toContainText(/状态\s*受注/)

  // 取引先詳細の「受注」にも表示
  await page.getByRole('link', { name: '株式会社さくらシステムズ' }).click()
  const orders = page.getByTestId('partner-orders')
  await expect(orders.getByRole('link', { name: 'E2E テスト案件' })).toBeVisible()
  await expect(orders.getByRole('link', { name: '基幹システム保守・開発支援' })).toBeVisible()

  // 一般社員：参照のみ。mock はページ読み込みで初期データに戻る
  await page.getByRole('button', { name: '用户菜单' }).click()
  await page.getByRole('menuitem', { name: '退出登录' }).click()
  await login(page, 'member', 'viewer123')
  await page.goto('/orders')
  await expect(page.getByText('共 7 条')).toBeVisible()
  await expect(page.getByRole('link', { name: '新建受注' })).toHaveCount(0)
  await page.getByRole('link', { name: /物流システム改修/ }).click()
  await expect(page.getByText('750,000')).toBeVisible()
  await expect(page.getByRole('link', { name: '编辑' })).toHaveCount(0)
})

test('プロジェクト：一覧・詳細に受注を表示、社内プロジェクトは顧客なしで登録、一般社員は参照のみ', async ({
  page,
}) => {
  await login(page, 'bucho', 'viewer123')
  // 项目是单独的菜单项（不在受注管理下）
  await nav(page).getByRole('link', { name: '项目' }).click()
  await expect(page.getByRole('heading', { name: '项目管理' })).toBeVisible()
  await expect(page.getByText('共 7 条')).toBeVisible()

  // 詳細：このプロジェクトの受注
  await page.getByRole('link', { name: /さくらシステムズ 基幹システム/ }).click()
  const orders = page.getByTestId('project-orders')
  await expect(orders.getByRole('link', { name: '基幹システム保守・開発支援' })).toBeVisible()
  await expect(orders.getByRole('link', { name: '基幹システム保守（年間）' })).toBeVisible()
  // 発注：受注の発注はプロジェクトの発注
  await expect(
    page
      .getByTestId('project-purchases')
      .getByRole('link', { name: /基幹システム保守・開発支援（PG 要員）/ }),
  ).toBeVisible()
  // 実績：受注経由の作業時間・経費
  await expect(page.getByTestId('project-work')).toBeVisible()
  await expect(page.getByTestId('project-expenses')).toBeVisible()
  // 受注があるので削除できない
  await page.getByRole('button', { name: '删除' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('存在受注，不能删除')).toBeVisible()

  // 社内プロジェクト：顧客の項目は表示しない
  await page.goto('/projects')
  await page.getByRole('button', { name: '新建项目' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('项目名').fill('E2E 社内ツール')
  await dialog.getByLabel('种类').click()
  await page.getByRole('option', { name: '社内' }).click()
  await expect(dialog.getByRole('combobox', { name: '顾客' })).toHaveCount(0)
  await dialog.getByRole('combobox', { name: '担当部门' }).click()
  await page.getByPlaceholder('输入关键字搜索').fill('第一')
  await page.getByRole('option').filter({ hasText: '第一開発部' }).click()
  await dialog.getByRole('combobox', { name: '负责人' }).click()
  await page.getByPlaceholder('输入关键字搜索').fill('鈴木')
  await page.getByRole('option', { name: 'E0003 鈴木 一郎' }).click()
  await dialog.getByLabel('开始日').click()
  await page.getByRole('dialog').last().getByRole('button').filter({ hasText: /^15$/ }).click()
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(page.getByRole('heading', { name: 'E2E 社内ツール' })).toBeVisible()
  await expect(page.getByText(/P2026-0007 · 社内/)).toBeVisible()
  // 社内プロジェクトには受注を登録しない
  await expect(page.getByRole('link', { name: '新建受注' })).toHaveCount(0)
  // 受注のない発注（社内の外注など）はプロジェクトを指定して作れる
  await page.getByTestId('project-purchases').getByRole('link', { name: '新建发注' }).click()
  await expect(page).toHaveURL(/\/purchase-orders\/new\?projectId=/)
  await expect(page.getByRole('combobox', { name: '项目' })).toContainText('E2E 社内ツール')
  await page.goBack()

  // 一般社員：参照のみ
  await page.getByRole('button', { name: '用户菜单' }).click()
  await page.getByRole('menuitem', { name: '退出登录' }).click()
  await login(page, 'member', 'viewer123')
  await page.goto('/projects')
  await expect(page.getByText('共 7 条')).toBeVisible()
  await expect(page.getByRole('button', { name: '新建项目' })).toHaveCount(0)
  await page.getByRole('link', { name: /さくらシステムズ 基幹システム/ }).click()
  await expect(page.getByTestId('project-orders')).toBeVisible()
  await expect(page.getByTestId('project-work')).toHaveCount(0)
  await expect(page.getByTestId('project-budget')).toHaveCount(0)
  await expect(page.getByTestId('project-purchases')).toHaveCount(0)
})

test('予算・実績：人事が原価単価を登録 → 部門長がプロジェクトの予算と労務費を確認し、予算を変更', async ({
  page,
}) => {
  // 人事管理：社員（正社員）の原価単価
  await login(page, 'hr', 'viewer123')
  await page.goto('/employees/e-E0005')
  const rates = page.getByTestId('employee-cost-rates')
  await expect(rates.getByRole('row').filter({ hasText: '2026-10' })).toContainText('3,800')
  await expect(rates.getByRole('row').filter({ hasText: '2026-04 〜 2026-09' })).toBeVisible()
  await rates.getByRole('button', { name: '登记单价' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('时间单价').fill('4000')
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(dialog).toBeHidden()
  await expect(rates.getByText('4,000')).toBeVisible()
  // BP には原価単価の欄がない
  await page.goto('/employees/e-B0001')
  await expect(page.getByText('山本 直樹').first()).toBeVisible()
  await expect(page.getByTestId('employee-cost-rates')).toHaveCount(0)

  // 部門長：予算と実績（労務費 = 承認済みの作業時間 × 単価）
  await switchUser(page, 'bucho')
  await page.goto('/projects/pj-1')
  const budget = page.getByTestId('project-budget')
  const summary = budget.getByTestId('project-budget-summary')
  await expect(summary.getByRole('row', { name: /売上/ })).toContainText('24,000,000')
  await expect(summary.getByRole('row', { name: /工数/ })).toContainText('4.5%')
  await expect(budget.getByText('543,400').first()).toBeVisible()
  await budget.getByRole('button', { name: '设定预算' }).click()
  await dialog.getByLabel('売上').fill('30000000')
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(dialog).toBeHidden()
  await expect(summary.getByRole('row', { name: /売上/ })).toContainText('30,000,000')
})

test('給与：人事が給与一覧から社員の給与設定（手当・固定残業）と住民税を登録、部門長には表示されない', async ({
  page,
}) => {
  await login(page, 'hr', 'viewer123')
  await openMenu(page, '工资管理', '工资一览')
  await expect(page.getByRole('heading', { name: '工资一览' })).toBeVisible()
  await page.goto('/salaries?month=2026-11&keyword=E0005')
  const row = page.getByRole('row').filter({ hasText: 'E0005' })
  await expect(row).toContainText('300,000')
  await expect(row).toContainText('（200h 以内）')
  await row.getByRole('link').click()

  // 社員詳細：最新の設定を引き継いで新しい設定を登録
  const salaries = page.getByTestId('employee-salaries')
  await expect(salaries.getByRole('row').filter({ hasText: '2026-04 〜 2026-09' })).toBeVisible()
  await salaries.getByRole('button', { name: '登记给与设定' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('适用开始月').click()
  await page.getByRole('option', { name: '2027-04' }).click()
  await dialog.getByLabel('基本给').fill('320000')
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(dialog).toBeHidden()
  await expect(salaries.getByRole('row').filter({ hasText: '2027-04' })).toContainText('375,000')
  await expect(salaries.getByRole('row').filter({ hasText: '2026-10 〜 2027-03' })).toBeVisible()

  const taxes = page.getByTestId('employee-resident-taxes')
  await expect(taxes.getByRole('row').filter({ hasText: '2026 年度' })).toContainText('144,800')

  // 部門長には給与の情報が出ない
  await switchUser(page, 'bucho')
  await page.goto('/employees/e-E0005')
  await expect(page.getByText('田中').first()).toBeVisible()
  await expect(page.getByTestId('employee-salaries')).toHaveCount(0)
  await expect(nav(page).getByRole('button', { name: '工资管理' })).toHaveCount(0)
})

test('給与計算：人事が 2026-11 の明細を確認（基本給・社保・源泉税）→ 確定で変更不可 → 差し戻し、税額表を取り込む', async ({
  page,
}) => {
  await login(page, 'hr', 'viewer123')
  await openMenu(page, '工资管理', '工资计算')
  await expect(page.getByRole('heading', { name: '工资计算' })).toBeVisible()
  const runRow = page.getByRole('row').filter({ hasText: '2026-11' })
  await expect(runRow).toContainText('2026-12-25')
  await expect(runRow).toContainText('草稿')
  await runRow.getByRole('link', { name: '2026-11' }).click()
  await expect(page.getByRole('heading', { name: '2026-11 工资计算' })).toBeVisible()

  // 明細：昇給後の基本給、社会保険・源泉税・住民税が控除される
  const slipRow = page.getByRole('row').filter({ hasText: 'E0005' })
  await slipRow.getByRole('button').first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByTestId('payslip-earnings')).toContainText('300,000')
  const deductions = dialog.getByTestId('payslip-deductions')
  for (const name of ['健康保险', '厚生年金', '雇用保险', '源泉所得税', '住民税'])
    await expect(deductions).toContainText(name)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()

  // 確定すると編集・再計算はできず、差し戻すと戻る
  await page.getByRole('button', { name: '确定', exact: true }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '确定' }).click()
  await expect(page.getByRole('button', { name: '退回草稿' })).toBeVisible()
  await expect(page.getByRole('button', { name: '重新计算' })).toHaveCount(0)
  await page.getByRole('button', { name: '退回草稿' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '确定' }).click()
  await expect(page.getByRole('button', { name: '重新计算' })).toBeVisible()

  // 料率・税額表：CSV を取り込むと、その年の税額表が置き換わる
  await openMenu(page, '工资管理', '料率・税额表')
  await expect(page.getByTestId('payroll-rates')).toContainText('2026-04')
  await page.getByTestId('tax-table-file').setInputFiles({
    name: 'tax.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      '以上,未満,甲0,甲1,甲2,甲3,甲4,甲5,甲6,甲7,乙\n0,88000,0,0,0,0,0,0,0,0,3.063\n',
    ),
  })
  await expect(page.getByText('已导入税额表')).toBeVisible()
  // 旧形式の Excel（.xls、令和 8 年分は .xls だけ公開）もそのまま取り込める（解析は后台 XlsText）
  await page.getByTestId('tax-table-file').setInputFiles({
    name: '01-07.xls',
    mimeType: 'application/vnd.ms-excel',
    buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
  })
  await expect(page.getByText('已导入税额表')).toHaveCount(2)
})

test('給与明細：人事が確定すると本人に通知され、本人は「我的工资明细」で確認できる', async ({
  page,
}) => {
  await login(page, 'hr', 'viewer123')
  await page.goto('/payroll')
  await page.getByRole('row').filter({ hasText: '2026-11' }).getByRole('link').click()
  await page.getByRole('button', { name: '导出 CSV' }).click()
  await expect(page.getByText(/导出工资计算/).first()).toBeVisible()
  // 確定前は本人に見えない
  await switchUser(page, 'viewer')
  await openMenu(page, '我的业务', '我的工资明细')
  await expect(page.getByText('还没有确定的工资明细')).toBeVisible()

  await switchUser(page, 'hr')
  await page.goto('/payroll')
  await page.getByRole('row').filter({ hasText: '2026-11' }).getByRole('link').click()
  await page.getByRole('button', { name: '确定', exact: true }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '确定' }).click()
  await expect(page.getByRole('button', { name: '退回草稿' })).toBeVisible()

  await switchUser(page, 'viewer')
  await page.getByRole('button', { name: /通知/ }).first().click()
  await page.getByText('2026-11 勤务月的工资明细（支付日 2026-12-25）已发布').click()
  await expect(page).toHaveURL(/\/payslips/)
  const row = page.getByRole('row').filter({ hasText: '2026-11' })
  await expect(row).toContainText('2026-12-25')
  await row.getByRole('button', { name: '2026-11' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByTestId('payslip-earnings')).toContainText('300,000')
  await expect(dialog.getByRole('button', { name: '明细 PDF' })).toBeVisible()
})

test('発注：事業部長が受注詳細から発注を作成（明細は受注明細と対応、粗利を表示）→ 承認申請 → 承認で発注済み・送付記録、一般社員には表示されない', async ({
  page,
}) => {
  await login(page, 'bucho', 'viewer123')
  await nav(page).getByRole('button', { name: '发注管理' }).click()
  await nav(page).getByRole('link', { name: '发注' }).click()
  await expect(page.getByRole('heading', { name: '发注管理' })).toBeVisible()
  await expect(page.getByText('共 3 条')).toBeVisible()

  // 受注詳細の「発注・粗利」：受注 18,000,000 − 発注 7,200,000
  await nav(page).getByRole('button', { name: '受注管理' }).click()
  await nav(page).getByRole('link', { name: '受注' }).click()
  await expect(page.getByRole('heading', { name: '受注管理' })).toBeVisible()
  await page.getByRole('link').filter({ hasText: '基幹システム保守・開発支援' }).first().click()
  const card = page.getByTestId('order-purchases')
  await expect(card.getByTestId('gross-profit')).toContainText('10,800,000')
  await expect(card.getByTestId('gross-profit')).toContainText('60.0%')

  // 「新建发注」：受注の内容と明細を引き継ぐ（単価は空欄）
  await card.getByRole('link', { name: '新建发注' }).click()
  await expect(page).toHaveURL(/\/purchase-orders\/new\?salesOrderId=/)
  const basic = page.getByRole('region', { name: '基本信息' })
  await expect(basic.getByLabel('件名')).toHaveValue('基幹システム保守・開発支援')
  await basic.getByRole('combobox', { name: '发注先' }).click()
  await page.getByPlaceholder('输入关键字搜索').fill('テック')
  await page.getByRole('option', { name: 'T002 株式会社テックパートナーズ' }).click()
  const cell = (label: string, row: number) => page.getByLabel(`${label}（第 ${row} 行）`)
  await expect(cell('品目', 1)).toHaveValue('SE（開発支援）')
  await expect(cell('单价', 1)).toHaveValue('')
  // PG はすでに発注済み：行を削除
  await page.getByRole('button', { name: '删除第 2 行' }).click()
  await cell('单价', 1).fill('650000')
  const detail1 = page.getByRole('group', { name: '第 1 行的详细' })
  await detail1.getByLabel('超过单价').fill('4000')
  await detail1.getByLabel('控除单价').fill('4600')
  await page.getByRole('button', { name: '保存' }).click()

  // 詳細：番号は自動採番、明細の粗利 = 800,000 − 650,000（18.8%）
  await expect(page.getByText('创建成功')).toBeVisible()
  await expect(page.getByText(/H2026-0003 · T002 株式会社テックパートナーズ/)).toBeVisible()
  const lines = page.getByTestId('purchase-lines')
  await expect(lines).toContainText('7,800,000')
  await expect(lines.getByTestId('line-margin')).toContainText('150,000')
  await expect(lines.getByTestId('line-margin')).toContainText('18.8%')

  // 支払条件は発注先の設定（月末締め翌月末払い）、宛先は主担当
  await expect(page.getByText('竹内 美穂')).toBeVisible()

  // 承認申請：承認待ちの間は変更できない
  await page.getByRole('button', { name: '申请承认' }).click()
  await page.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('已提交承认申请')).toBeVisible()
  await expect(page.getByRole('link', { name: '承认中' })).toBeVisible()
  await expect(page.getByRole('link', { name: '编辑' })).toHaveCount(0)

  // 管理员が承認 → 発注済み、注文書の送付ができる
  await switchUser(page, 'admin', 'admin123')
  await nav(page).getByRole('button', { name: '申请与承认' }).click()
  await nav(page)
    .getByRole('link', { name: /待我承认/ })
    .click()
  await page.getByRole('link', { name: /基幹システム保守・開発支援/ }).click()
  await expect(page.getByTestId('purchase-approval-detail')).toContainText('7,800,000')
  await page.getByRole('main').getByRole('button', { name: '承认', exact: true }).click()
  await page.getByRole('dialog', { name: '承认' }).getByRole('button', { name: '承认' }).click()
  await expect(page.getByText('已承认').first()).toBeVisible()
  await page.getByRole('link', { name: '打开发注' }).click()
  await expect(page.getByText('已发注').first()).toBeVisible()
  const deliveries = page.getByTestId('purchase-deliveries')
  await deliveries.getByRole('button', { name: '记录送付' }).click()
  const record = page.getByRole('dialog', { name: /记录送付/ })
  await record.getByLabel('邮寄').check()
  await record.getByRole('button', { name: '确定' }).click()
  await expect(deliveries.getByRole('row', { name: /邮寄/ })).toBeVisible()

  // 受注に戻ると粗利が更新されている：18,000,000 − (7,200,000 + 7,800,000)
  await page
    .getByRole('link', { name: /基幹システム保守・開発支援$/ })
    .first()
    .click()
  await expect(page.getByTestId('gross-profit')).toContainText('3,000,000')
  await expect(page.getByTestId('gross-profit')).toContainText('16.7%')

  // 一般社員：発注のメニュー・受注詳細のカードは表示されない
  await page.getByRole('button', { name: '用户菜单' }).click()
  await page.getByRole('menuitem', { name: '退出登录' }).click()
  await login(page, 'member', 'viewer123')
  await nav(page).getByRole('button', { name: '受注管理' }).click()
  await expect(nav(page).getByRole('link', { name: '受注' })).toBeVisible()
  await expect(nav(page).getByRole('link', { name: '发注' })).toHaveCount(0)
})

test('仕入：事業部長が発注から登録 → 稼働時間を入力（精算・端数処理）→ 経理担当が確定、発注詳細にも表示', async ({
  page,
}) => {
  await login(page, 'bucho', 'viewer123')
  await nav(page).getByRole('button', { name: '发注管理' }).click()
  await nav(page).getByRole('link', { name: '仕入' }).click()
  await expect(page.getByRole('heading', { name: '仕入管理' })).toBeVisible()
  await expect(page.getByText('共 4 条')).toBeVisible()

  // 12 月はまだ仕入がない発注から登録すると、明細を引き継いだ下書きの編集画面へ
  await page.getByRole('link', { name: '从发注登记' }).click()
  await page.getByLabel('对象月').click()
  await page.getByRole('option', { name: '2026-12' }).click()
  const row = page.getByRole('row', { name: /基幹システム保守・開発支援/ })
  await row.getByRole('button', { name: '登记' }).click()
  await expect(page.getByRole('heading', { name: '编辑仕入（2026-12）' })).toBeVisible()
  await page.getByRole('textbox', { name: '稼働時間' }).fill('130.25')
  await page.getByLabel('消费税尾数处理').click()
  await page.getByRole('option', { name: '进位' }).click()
  await page.getByRole('button', { name: '保存' }).click()
  // 控除 9.75h × 4,300 = 41,925 → 558,075、消費税 55,807.5 は切り上げ
  const totals = page.getByTestId('supplier-bill-totals')
  await expect(totals).toContainText('558,075')
  await expect(totals).toContainText('613,883')
  await expect(page.getByRole('button', { name: '确定' })).toHaveCount(0)

  // 経理担当が確定すると変更できない
  await switchUser(page, 'keiri')
  await nav(page).getByRole('button', { name: '发注管理' }).click()
  await nav(page).getByRole('link', { name: '仕入' }).click()
  // 一覧は対象月の新しい順：先頭が 12 月分
  await expect(page.getByText('共 5 条')).toBeVisible()
  await page
    .getByRole('link', { name: /基幹システム保守・開発支援/ })
    .first()
    .click()
  await expect(page.getByRole('heading', { name: /2026-12/ })).toBeVisible()
  await page.getByRole('button', { name: '确定' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('已确定仕入')).toBeVisible()
  await expect(page.getByRole('link', { name: '编辑' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '退回草稿' })).toBeVisible()

  // 発注詳細の「仕入」
  await page.getByRole('link', { name: /H\d{4}-0001/ }).click()
  const card = page.getByTestId('purchase-bills')
  await expect(card.getByRole('row', { name: /^2026-12 B/ })).toContainText('已确定')
})

test('請求：事業部長が受注から下書きを作成 → 実績時間を入力 → 確定を申請 → 経理担当が承認（採番）、受注詳細にも表示、PDF を開ける', async ({
  page,
}) => {
  await login(page, 'bucho', 'viewer123')
  await nav(page).getByRole('button', { name: '受注管理' }).click()
  await nav(page).getByRole('link', { name: '请求' }).click()
  await expect(page.getByRole('heading', { name: '请求管理' })).toBeVisible()
  await expect(page.getByText('共 2 条')).toBeVisible()

  // 対象月 2026-11：開発支援は請求済み（演示数据の下書き）、派遣はまだ
  await page.getByRole('link', { name: '从受注生成' }).click()
  await expect(page.getByRole('heading', { name: '从受注生成请求书' })).toBeVisible()
  await page.getByLabel('对象月').click()
  await page.getByRole('option', { name: '2026-11' }).click()
  const support = page.getByRole('row', { name: /基幹システム保守・開発支援/ })
  await expect(support).toContainText('已请求')
  const dispatch = page.getByRole('row', { name: /データ入力支援（派遣）/ })
  await expect(dispatch).toContainText('未请求')
  await dispatch.getByRole('checkbox').click()
  await page.getByRole('button', { name: '生成草稿（1 件）' }).click()
  await expect(page.getByText('已生成 1 张草稿')).toBeVisible()
  await expect(page.getByText('共 2 条')).toBeVisible()

  // 時間単位の明細：実績時間を数量に入力
  await page.getByRole('link', { name: /データ入力支援（派遣）/ }).click()
  await expect(page.getByText('（确认时采番） · T004 株式会社みらいデータ')).toBeVisible()
  await page.getByRole('link', { name: '编辑' }).click()
  await page.getByLabel('数量（第 1 行）').fill('160')
  await page.getByRole('button', { name: '保存' }).click()
  const totals = page.getByTestId('invoice-totals')
  // 4,500 × 160 = 720,000、消費税 72,000
  await expect(totals).toContainText('720,000')
  await expect(totals).toContainText('792,000')

  // 確定を申請：承認待ちの間は変更できない
  await page.getByRole('button', { name: '申请确认' }).click()
  await page.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('已提交确认申请')).toBeVisible()
  await expect(page.getByRole('link', { name: '确认承认中' })).toBeVisible()
  await expect(page.getByRole('link', { name: '编辑' })).toHaveCount(0)

  // 経理担当：待我承认 → 請求書の内容を確認して承認 → 確定（採番）
  await switchUser(page, 'keiri')
  await nav(page).getByRole('button', { name: '申请与承认' }).click()
  await nav(page)
    .getByRole('link', { name: /待我承认/ })
    .click()
  await page.getByRole('link', { name: /データ入力支援（派遣）/ }).click()
  await expect(page.getByTestId('invoice-issue-detail')).toContainText('792,000')
  await page.getByRole('main').getByRole('button', { name: '承认', exact: true }).click()
  await page.getByRole('dialog', { name: '承认' }).getByRole('button', { name: '承认' }).click()
  await expect(page.getByText('已承认').first()).toBeVisible()
  await page.getByRole('link', { name: '打开请求书' }).click()
  await expect(page.getByText(/S\d{4}-0002 · T004 株式会社みらいデータ/)).toBeVisible()
  await expect(page.getByRole('link', { name: '编辑' })).toHaveCount(0)

  // 受注詳細の「請求」：確定した金額
  await page.getByRole('link', { name: /データ入力支援（派遣）/ }).click()
  const card = page.getByTestId('order-invoices')
  await expect(card.getByRole('link', { name: /S\d{4}-0002/ })).toBeVisible()
  await expect(card).toContainText('720,000')

  // 請求書 PDF：新しいタブで開く（接口需要登录凭证，用 blob URL）
  await card.getByRole('link', { name: /S\d{4}-0002/ }).click()
  // （headless では PDF ビューアがないため、タブの表示ではなく取得した内容を確認）
  const popup = page.waitForEvent('popup')
  const pdf = page.waitForResponse((r) => r.url().endsWith('/pdf'))
  await page.getByRole('button', { name: 'PDF' }).click()
  await popup
  const res = await pdf
  expect(res.status()).toBe(200)
  expect(res.headers()['content-type']).toBe('application/pdf')
  expect((await res.body()).toString('latin1')).toMatch(/^%PDF-[\s\S]*No\. S\d{4}-0002/)
})

test('入金・消込：経理担当が一部入金に変更 → 請求書は一部入金・期限超過 → 残りを手数料込みで消込して入金済み', async ({
  page,
}) => {
  await login(page, 'keiri', 'viewer123')
  await nav(page).getByRole('button', { name: '受注管理' }).click()
  await nav(page).getByRole('link', { name: '入金・売掛金' }).click()
  await page.getByRole('tab', { name: '入金' }).click()
  await expect(page.getByRole('heading', { name: '入金管理' })).toBeVisible()
  const demo = page.getByRole('row', { name: /株式会社さくらシステムズ/ })
  await expect(demo).toContainText('1,621,840')

  // 演示の入金を 1,000,000 に変更（消込も 1,000,000、手数料なし）
  await demo.getByRole('link', { name: '编辑' }).click()
  await expect(page.getByRole('heading', { name: '编辑入金' })).toBeVisible()
  await page.getByLabel('入金额', { exact: true }).fill('1000000')
  await page.getByLabel('消込额（第 1 行）').fill('1000000')
  await page.getByLabel('振込手数料（第 1 行）').fill('')
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page.getByRole('heading', { name: '入金管理' })).toBeVisible()

  // 請求書：一部入金・期限超過、残高 622,500
  await page.getByRole('link', { name: /S\d{4}-0001/ }).click()
  const card = page.getByTestId('invoice-payments')
  await expect(card).toContainText('部分入金')
  await expect(card).toContainText('期限超过')
  await expect(card).toContainText('622,500')

  // 残りを入金：振込手数料 660 円を差し引いて 621,840
  await card.getByRole('link', { name: '登记入金' }).click()
  await expect(page.getByRole('heading', { name: '登记入金' })).toBeVisible()
  await page.getByLabel('入金额', { exact: true }).fill('621840')
  const open = page.getByRole('region', { name: '未结清的请求书' })
  await expect(open.getByRole('row', { name: /S\d{4}-0001/ })).toContainText('622,500')
  await open.getByRole('button', { name: /^消込 S\d{4}-0001/ }).click()
  await expect(page.getByLabel('消込额（第 1 行）')).toHaveValue(/^622,?500$/)
  await page.getByLabel('消込额（第 1 行）').fill('621840')
  await page.getByLabel('振込手数料（第 1 行）').fill('660')
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page.getByText('共 2 条')).toBeVisible()

  // 請求一覧：入金済み
  await nav(page).getByRole('link', { name: '请求' }).click()
  await expect(page.getByRole('heading', { name: '请求管理' })).toBeVisible()
  await expect(page.getByRole('row', { name: /S\d{4}-0001/ })).toContainText('已入金')
})

test('請求書の送付：経理担当が PDF 付きメールを送信（宛先・CC・文面は初期値）→ 郵送も記録 → 一覧は送付済み', async ({
  page,
}) => {
  await login(page, 'keiri', 'viewer123')
  await nav(page).getByRole('button', { name: '受注管理' }).click()
  await nav(page).getByRole('link', { name: '请求' }).click()
  await expect(page.getByRole('heading', { name: '请求管理' })).toBeVisible()
  const row = page.getByRole('row', { name: /S\d{4}-0001/ })
  await expect(row).toContainText('未送付')
  await row.getByRole('link', { name: /基幹システム保守・開発支援/ }).click()

  const card = page.getByTestId('invoice-deliveries')
  await expect(card).toContainText('还没有送付记录')
  await card.getByRole('button', { name: '邮件发送' }).click()
  const dialog = page.getByRole('dialog', { name: /邮件发送/ })
  await expect(dialog).toContainText(/請求書_S\d{4}-0001_株式会社さくらシステムズ\.pdf/)
  await expect(dialog.getByLabel('收件人')).toHaveValue('ichiro.sakurai@sakura-systems.example.com')
  await expect(dialog.getByLabel('抄送')).toHaveValue('keiri@example.com')
  await expect(dialog.getByLabel('标题')).toHaveValue(/【請求書送付】基幹システム保守・開発支援/)
  await expect(dialog.getByLabel('正文')).toHaveValue(/桜井 一郎 様/)
  await dialog.getByLabel('收件人').fill('ichiro.sakurai@sakura-systems.example.com, wrong')
  await dialog.getByRole('button', { name: '下一步' }).click()
  await expect(dialog).toContainText('邮箱格式不正确：wrong')
  await dialog.getByLabel('收件人').fill('ichiro.sakurai@sakura-systems.example.com')
  // 送信前に内容を確認
  await dialog.getByRole('button', { name: '下一步' }).click()
  await expect(dialog).toContainText('发送后不能撤回')
  await dialog.getByRole('button', { name: '发送' }).click()
  await expect(dialog).toBeHidden()
  await expect(card.getByRole('row', { name: /邮件/ })).toContainText('ichiro.sakurai@')
  await expect(card.getByRole('row', { name: /邮件/ })).toContainText('已发送')

  // 郵送の記録
  await card.getByRole('button', { name: '记录送付' }).click()
  const record = page.getByRole('dialog', { name: /记录送付/ })
  await record.getByLabel('邮寄').check()
  await record.getByLabel('备注').fill('原本を郵送')
  await record.getByRole('button', { name: '确定' }).click()
  await expect(card.getByRole('row', { name: /邮寄/ })).toContainText('原本を郵送')

  await nav(page).getByRole('link', { name: '请求' }).click()
  await expect(page.getByRole('row', { name: /S\d{4}-0001/ })).toContainText('已送付')
})

test('売掛金残高：一部入金にすると残高が取引先別・年齢別に表示され、取引先から未結清の請求書を開ける', async ({
  page,
}) => {
  await login(page, 'keiri', 'viewer123')
  await nav(page).getByRole('button', { name: '受注管理' }).click()
  await nav(page).getByRole('link', { name: '入金・売掛金' }).click()
  await expect(page.getByRole('heading', { name: '売掛金残高' })).toBeVisible()
  await expect(page.getByText('没有未结清的请求书')).toBeVisible()

  // 演示の入金を 1,000,000 に変更（消込も 1,000,000、手数料なし）→ 残高 622,500
  await page.getByRole('tab', { name: '入金' }).click()
  // 入金の画面でもメニューは「入金・売掛金」
  await expect(nav(page).getByRole('link', { name: '入金・売掛金' })).toHaveClass(/font-medium/)
  const demo = page.getByRole('row', { name: /株式会社さくらシステムズ/ })
  await demo.getByRole('link', { name: '编辑' }).click()
  await page.getByLabel('入金额', { exact: true }).fill('1000000')
  await page.getByLabel('消込额（第 1 行）').fill('1000000')
  await page.getByLabel('振込手数料（第 1 行）').fill('')
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page.getByRole('heading', { name: '入金管理' })).toBeVisible()

  await page.getByRole('tab', { name: '売掛金' }).click()
  const row = page.getByRole('row', { name: /株式会社さくらシステムズ/ })
  await expect(row).toContainText('2026-11-30')
  await expect(row).toContainText('622,500')
  await expect(page.getByTestId('receivable-totals')).toContainText('合计')
  await expect(page.getByTestId('receivable-totals')).toContainText('622,500')

  await page.getByRole('button', { name: '导出 CSV' }).click()
  await expect(page.getByText(/导出売掛金残高/).first()).toBeVisible()

  await row.getByRole('link', { name: /株式会社さくらシステムズ/ }).click()
  await expect(page.getByRole('heading', { name: '请求管理' })).toBeVisible()
  await expect(page.getByRole('row', { name: /S\d{4}-0001/ })).toContainText('部分入金')
  await expect(page.getByText('共 1 条')).toBeVisible()
})

test('買掛金・支払：経理担当が支払予定の仕入をまとめて支払登録 → 仕入は支払済み → 全銀データをダウンロード', async ({
  page,
}) => {
  await login(page, 'keiri', 'viewer123')
  await nav(page).getByRole('button', { name: '发注管理' }).click()
  await nav(page).getByRole('link', { name: '支付・買掛金' }).click()
  await expect(page.getByRole('heading', { name: '買掛金', exact: true })).toBeVisible()
  await expect(page.getByTestId('payable-totals')).toContainText('601,920')

  // 演示数据：10 月分のうち 1 件が未払（支払予定日を過ぎている）
  const schedule = page.getByRole('region', { name: '支付预定' })
  const bill = schedule.getByRole('row', { name: /B\d{4}-\d{4}/ })
  await expect(bill).toHaveCount(1)
  await expect(bill).toContainText('已过预定日')
  const billNumber = (await bill.getByRole('link').textContent())!
  await bill.getByRole('checkbox').click()
  await page.getByRole('button', { name: '登记支付（1 件）' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '登记' }).click()
  await expect(page.getByText('已登记 1 件支付')).toBeVisible()
  await expect(schedule.getByText('没有支付预定')).toBeVisible()

  // 登録した支払（今日の日付）を選んで全銀データを作成
  await page.getByRole('button', { name: '查看支付' }).click()
  await expect(page.getByRole('heading', { name: '支付管理' })).toBeVisible()
  await expect(page.getByText('共 1 条')).toBeVisible()
  await page.getByRole('row').nth(1).getByRole('checkbox').click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: '全银数据（1 件）' }).click()
  expect((await download).suggestedFilename()).toMatch(/^zengin-\d{8}\.txt$/)

  // 仕入詳細：支払済み・支払の一覧
  await nav(page).getByRole('link', { name: '仕入' }).click()
  await page
    .getByRole('row', { name: new RegExp(billNumber) })
    .getByRole('link')
    .first()
    .click()
  const card = page.getByTestId('supplier-bill-payments')
  await expect(card).toContainText('已付清')
  await expect(card.getByRole('row')).toHaveCount(2)
})

test('月度粗利：部門長が期間を指定 → 部署別の粗利・推移 → 部署から受注別へ絞り込み、CSV 出力、一般社員には表示されない', async ({
  page,
}) => {
  await login(page, 'bucho', 'viewer123')
  await nav(page).getByRole('button', { name: '经营分析' }).click()
  await nav(page).getByRole('link', { name: '月度粗利' }).click()
  await expect(page.getByRole('heading', { name: '月度粗利' })).toBeVisible()

  await page.getByLabel('开始月').click()
  await page.getByRole('option', { name: '2026-09' }).click()
  await page.getByLabel('结束月').click()
  await page.getByRole('option', { name: '2026-12' }).click()
  await page.getByRole('button', { name: '查询' }).click()
  await expect(page.getByText(/^2026-09〜2026-12：/)).toBeVisible()

  // 売上 1,475,000 − 原価 1,148,720（10 月の仕入 1,147,200 + 11 月の受注に関連付けた経費 1,520）= 326,280（22.1%）
  const totals = page.getByTestId('profit-totals')
  await expect(totals).toContainText('1,475,000')
  await expect(totals).toContainText('1,148,720')
  await expect(totals).toContainText('326,280')
  await expect(totals).toContainText('22.1%')
  await expect(page.getByTestId('profit-trend')).toBeVisible()
  await expect(page.getByRole('row', { name: /デジタルサービス事業部/ })).toContainText('-')

  // 部署をクリックすると、その部署の受注別
  await page.getByRole('button', { name: /第一開発部/ }).click()
  await expect(page.getByRole('heading', { name: '受注别' })).toBeVisible()
  const order = page.getByRole('row', { name: /J2026-0001/ })
  await expect(order).toContainText('873,480')
  await expect(order).toContainText('59.2%')
  await expect(page.getByRole('row', { name: /J2026-0005/ })).toHaveCount(0)

  await page.getByRole('button', { name: '导出 CSV' }).click()
  await expect(page.getByText(/导出月度粗利/).first()).toBeVisible()

  // 一般社員のメニューには出ない
  await switchUser(page, 'member')
  // 分组内没有可见的菜单时，分组本身也不显示
  await expect(nav(page).getByRole('button', { name: '经营分析' })).toHaveCount(0)
})

test('作業時間：BP が平日を一括入力して提出 → 部長が承認 → 承認済みは変更できず、部長が差し戻すと本人に通知', async ({
  page,
}) => {
  await login(page, 'bp', 'viewer123')
  await page.goto('/worktime?month=2026-12')
  await expect(page.getByTestId('worktime-month')).toHaveText('2026-12')
  // 何も入力していない月は提出できない
  await expect(page.getByRole('button', { name: '提交', exact: true })).toBeDisabled()

  // 平日（2026-12 は 23 日、うち 29〜31 日は年末年始休暇で 20 日）に 9:00〜18:00・休憩 60 分の行を追加して保存：時間は後台で計算
  await page.getByRole('button', { name: '录入・修改' }).click()
  await page.getByRole('button', { name: '平日一括录入' }).click()
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page.getByText('作业时间已保存')).toBeVisible()
  await expect(page.getByTestId('worktime-summary')).toContainText('20 天')

  // 提出：承認中は入力できない
  await page.getByRole('button', { name: '提交', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '提交' }).click()
  await expect(page.getByText('已提交，等待承认')).toBeVisible()
  await expect(page.getByText('承认中，不能修改')).toBeVisible()
  await expect(page.getByRole('button', { name: '录入・修改' })).toHaveCount(0)

  // 部長が承認
  await switchUser(page, 'bucho')
  await nav(page).getByRole('button', { name: '申请与承认' }).click()
  await nav(page)
    .getByRole('link', { name: /待我承认/ })
    .click()
  await page.getByRole('link', { name: /B0001 山本 直樹 2026-12/ }).click()
  await expect(page.getByTestId('worktime-approval-detail')).toContainText('20')
  await page.getByRole('main').getByRole('button', { name: '承认', exact: true }).click()
  await page.getByRole('dialog', { name: '承认' }).getByRole('button', { name: '承认' }).click()
  await expect(page.getByText('已承认').first()).toBeVisible()

  // 社員別の作業時間：承認済み、部長は差し戻せる
  await page.getByRole('link', { name: '打开作业时间' }).click()
  await expect(page.getByRole('heading', { name: '山本 直樹 的作业时间' })).toBeVisible()
  await expect(page.getByText(/已承认（鈴木 一郎/)).toBeVisible()
  await page.getByRole('button', { name: '退回修改' }).click()
  const reopen = page.getByRole('dialog')
  await reopen.getByLabel('理由').fill('12/25 は休暇です')
  await reopen.getByRole('button', { name: '退回修改' }).click()
  await expect(page.getByText('已退回', { exact: true }).first()).toBeVisible()

  // 部長は作業時間一覧を開ける（worktime:view）：作業時間管理のメニューの下
  await openMenu(page, '作业时间', '作业时间一览')
  await expect(page.getByRole('heading', { name: '作业时间一览' })).toBeVisible()
  // プロジェクト別の時間（受注作業は受注のプロジェクト）。プロジェクト詳細へのリンク
  await page.getByLabel('对象月').click()
  await page.getByRole('option', { name: '2026-12' }).click()
  await page.getByRole('button', { name: '查询' }).click()
  await expect(page.getByRole('columnheader', { name: '项目' })).toBeVisible()
  await expect(page.locator('main a[href^="/projects/"]').first()).toBeVisible()

  // 本人：通知から作業時間を開くと、再び入力できる
  await switchUser(page, 'bp')
  await page.getByRole('button', { name: /通知/ }).click()
  await page.getByText(/2026-12 的作业时间被退回修改：12\/25 は休暇です/).click()
  await expect(page.getByTestId('worktime-month')).toHaveText('2026-12')
  await expect(page.getByRole('button', { name: '录入・修改' })).toBeVisible()
})

test('作業時間：一ヶ月の毎日を並べた表に作業報告書を読み込み（mock）、ファイルは添付として保存', async ({
  page,
}) => {
  // 中村（member）は受注「販売管理システム追加開発」の担当（担当明細が 1 つなので自動で選ばれる）
  await login(page, 'member', 'viewer123')
  // 一般社員には一覧のメニューは出ない
  await expect(nav(page).getByRole('link', { name: '作业时间一览' })).toHaveCount(0)
  await openMenu(page, '作业时间', '作业时间申请')
  await expect(page.getByRole('heading', { name: '作业时间申请' })).toBeVisible()
  await page.getByRole('button', { name: '下个月' }).click()
  await page.getByRole('button', { name: '上个月' }).click()

  await page.getByRole('button', { name: '录入・修改' }).click()
  // その月の毎日の行が並ぶ（2026-12 は 31 日）
  const month = (await page.getByTestId('worktime-month').textContent())!
  const days = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()
  await expect(
    page
      .getByRole('row', { name: /^第 \d+ 行$/ })
      .filter({ has: page.getByRole('combobox', { name: /^作业区分/ }) }),
  ).toHaveCount(days)

  // AI 読み取り（mock：1 行目が項目名の表）＋ 作業報告書ファイル
  await page.getByRole('button', { name: 'AI 读取' }).click()
  await page
    .getByLabel('粘贴表格、作业报告书等文字，或附加文件')
    .fill(
      `日期,开始,结束,休憩（分）\n${month}-01,9:00,18:00,60\n${month}-02,10:00,19:30,45\n2000-01-01,9:00,18:00,60`,
    )
  await page.getByTestId('ai-file').setInputFiles({
    name: 'report.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from('PK'),
  })
  await page.getByRole('button', { name: '读取', exact: true }).click()
  // 対象月以外の行は使わない
  await expect(page.getByText('已读取 2 行')).toBeVisible()
  await expect(page.getByRole('textbox', { name: '开始（第 2 行）' })).toHaveValue('10:00')
  await expect(page.getByRole('combobox', { name: '休憩（分）（第 2 行）' })).toContainText('45')
  await expect(page.getByText('report.xlsx')).toBeVisible()

  await page.getByRole('button', { name: '保存' }).click()
  await expect(page.getByText('作业时间已保存')).toBeVisible()
  // 8 時間 + 8.75 時間、空行は保存しない
  const summary = page.getByTestId('worktime-summary')
  await expect(summary).toContainText('合计时间16.75 小时')
  await expect(summary).toContainText('作业天数2 天')
  await expect(page.getByText('report.xlsx')).toBeVisible()
  await expect(page.getByRole('button', { name: '提交', exact: true })).toBeEnabled()
})

test('休暇：本人が作業時間で年休を設定（時刻は入力不可）→ 年休明細に申請中、人事は年休管理で確認', async ({
  page,
}) => {
  // 田中（viewer、正社員）
  await login(page, 'viewer', 'viewer123')
  await page.goto('/worktime?month=2026-12')
  await expect(page.getByTestId('worktime-month')).toHaveText('2026-12')
  await page.getByRole('button', { name: '录入・修改' }).click()
  // 会社カレンダーの休日（12/29 年末年始休暇）は作業区分を入れない
  await expect(page.getByRole('combobox', { name: '作业区分（第 29 行）' })).toContainText('—')
  // 2 日を 9:00〜20:00 にすると残業列に 2 時間（休憩は休憩時間帯から 60 分）
  // 時刻は直接入力（9 → 09:00、20 → 20:00）
  await page.getByRole('textbox', { name: '开始（第 2 行）', exact: true }).fill('9')
  await page.getByRole('textbox', { name: '结束（第 2 行）', exact: true }).fill('20')
  await page.getByRole('textbox', { name: '结束（第 2 行）', exact: true }).press('Tab')
  await expect(page.getByRole('textbox', { name: '开始（第 2 行）', exact: true })).toHaveValue(
    '09:00',
  )
  await expect(page.getByTestId('overtime-cell').nth(1)).toHaveText('2')
  await expect(page.getByTestId('work-hours-cell').nth(1)).toHaveText('10')
  // 表の上の合計も入力に合わせて変わる（1 日は年休なので数えない）
  const totals = page.getByTestId('worktime-live-totals')
  await expect(totals).toContainText('勤務日数1 天')
  await expect(totals).toContainText('勤務時間10 小时')
  await expect(totals).toContainText('残業2 小时')
  // 休暇は「休假」列：終日の年休は作業区分・時刻を入れない
  await page.getByRole('combobox', { name: '休假（第 1 行）' }).click()
  await page.getByRole('option', { name: '年休', exact: true }).click()
  await expect(page.getByRole('textbox', { name: '开始（第 1 行）', exact: true })).toBeDisabled()
  await expect(page.getByRole('combobox', { name: '作业区分（第 1 行）' })).toBeDisabled()
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page.getByText('作业时间已保存')).toBeVisible()
  await expect(page.getByTestId('worktime-summary')).toContainText('休假1 天')
  await expect(page.getByTestId('worktime-paid-leave')).toContainText('申请中 1 天')

  // 年休明細：取得記録に未承認の年休
  await page.getByRole('link', { name: '年休明细' }).click()
  await expect(page.getByRole('heading', { name: '田中 健太 的年休' })).toBeVisible()
  await expect(page.getByTestId('leave-balance')).toContainText('申请中')
  await expect(page.getByRole('row').filter({ hasText: /2026.12.01/ })).toContainText('未承认')

  // 人事：年休管理（leave:view）の一覧
  await switchUser(page, 'hr')
  await openMenu(page, '人员管理', '年休管理')
  await expect(page.getByRole('heading', { name: '年休管理' })).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'E0005' })).toBeVisible()
  // BP は対象外なので一覧に出ない
  await expect(page.getByRole('row').filter({ hasText: 'B0001' })).toHaveCount(0)
})

test('シフト表：シフトを追加して行ごとに選ぶと、そのシフトの標準作業時間で残業を計算', async ({
  page,
}) => {
  await login(page, 'viewer', 'viewer123')
  await page.goto('/worktime?month=2026-12')
  await expect(page.getByTestId('worktime-month')).toHaveText('2026-12')
  await page.getByRole('button', { name: '录入・修改' }).click()
  // シフトが 1 つのときは行のシフト列を出さない（表を横にはみ出さない）
  const rowShift = page.getByRole('combobox', { name: '班次（第 2 行）' })
  await expect(rowShift).toHaveCount(0)
  await page.getByRole('button', { name: '添加班次' }).click()
  await expect(rowShift).toBeVisible()
  await expect(page.getByTestId('worktime-shift-row')).toHaveCount(2)
  await page.getByRole('textbox', { name: '班次 2 名称' }).fill('遅番')
  const pick = async (name: string, option: string) => {
    await page.getByRole('combobox', { name, exact: true }).click()
    await page.getByRole('option', { name: option, exact: true }).click()
  }
  await pick('班次 2 标准开始', '13:00')
  await pick('班次 2 标准结束', '22:00')
  // 2 日は遅番で 13:00〜23:00：22:00 以降の 1 時間だけ残業
  await expect(rowShift).toBeEnabled()
  await rowShift.click()
  await page.getByRole('option', { name: '遅番', exact: true }).click()
  await page.getByRole('textbox', { name: '开始（第 2 行）', exact: true }).fill('1300')
  await page.getByRole('textbox', { name: '结束（第 2 行）', exact: true }).fill('23:00')
  await page.getByRole('textbox', { name: '结束（第 2 行）', exact: true }).press('Tab')
  await expect(page.getByTestId('work-hours-cell').nth(1)).toHaveText('10')
  await expect(page.getByTestId('overtime-cell').nth(1)).toHaveText('1')
  // 一日 1 行：コピーは翌日の行へ（日付はそのまま）、最終日はコピーできない
  await expect(page.getByRole('button', { name: /删除第/ })).toHaveCount(0)
  await page.getByRole('button', { name: '把第 2 行复制到下一行' }).click()
  await expect(page.getByRole('textbox', { name: '开始（第 3 行）', exact: true })).toHaveValue(
    '13:00',
  )
  await expect(page.getByRole('combobox', { name: '班次（第 3 行）' })).toContainText('遅番')
  await expect(page.getByTestId('overtime-cell').nth(2)).toHaveText('1')
  await expect(page.getByRole('button', { name: '把第 31 行复制到下一行' })).toBeDisabled()
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page.getByText('作业时间已保存')).toBeVisible()
  await expect(page.getByTestId('worktime-shifts')).toContainText('遅番：标准作业时间 13:00〜22:00')
  await expect(page.getByRole('row').filter({ hasText: '遅番' })).toHaveCount(2)
  await expect(page.getByRole('row').filter({ hasText: '遅番' }).first()).toContainText(
    '13:00〜23:00',
  )
})

test('会社カレンダー：土日以外の休日を年ごとに表示、総務は追加・修正できる', async ({ page }) => {
  await login(page, 'sysops', 'viewer123')
  await nav(page).getByRole('button', { name: '基础数据' }).click()
  await nav(page).getByRole('link', { name: '公司日历' }).click()
  await expect(page.getByRole('heading', { name: '公司日历' })).toBeVisible()
  await page.getByRole('button', { name: '下一年' }).click()
  await expect(page.getByRole('row').filter({ hasText: '2027/01/01' })).toContainText('元日')
  await expect(page.getByRole('button', { name: '添加休日' })).toBeVisible()

  // 祝日の取り込み：内閣府（mock）から 2028 年の祝日と年末年始
  await page.getByRole('button', { name: '导入祝日' }).click()
  const dialog = page.getByRole('dialog', { name: '导入祝日' })
  await expect(dialog.getByLabel('同时登记年末年始休暇（12/29〜1/3）')).toBeChecked()
  await dialog.getByRole('button', { name: '从内閣府下载并导入' }).click()
  await expect(page.getByText('已登记 21 天（数据截至 2028-11-23）')).toBeVisible()
  await page.getByRole('button', { name: '下一年' }).click()
  await expect(page.getByRole('row').filter({ hasText: '2028/03/20' })).toContainText('春分の日')
  // サーバーから接続できないとき：CSV をアップロード（Shift_JIS ではなく UTF-8 でも可）
  await page.getByRole('button', { name: '导入祝日' }).click()
  await dialog.getByTestId('holiday-csv').setInputFiles({
    name: 'syukujitsu.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('国民の祝日・休日月日,国民の祝日・休日名称\n2029/1/1,元日\n'),
  })
  await expect(page.getByText(/已登记 \d+ 天（数据截至 2029-01-01）/)).toBeVisible()

  // 一般社員は閲覧のみ
  await switchUser(page, 'member')
  await nav(page).getByRole('button', { name: '基础数据' }).click()
  await nav(page).getByRole('link', { name: '公司日历' }).click()
  await expect(page.getByRole('heading', { name: '公司日历' })).toBeVisible()
  await expect(page.getByRole('button', { name: '添加休日' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '导入祝日' })).toHaveCount(0)
})

test('作業実績：受注詳細に月・要員別の作業時間、請求書の明細に承認済み時間（稼働時間と違えば注意）', async ({
  page,
}) => {
  await login(page, 'bucho', 'viewer123')
  await nav(page).getByRole('button', { name: '受注管理' }).click()
  await nav(page).getByRole('link', { name: '受注' }).click()
  await page.getByRole('link').filter({ hasText: '基幹システム保守・開発支援' }).first().click()

  // 田中 143h は承認済み・上下割の精算幅内、山本 72h は未承認・下限未満
  const actuals = page.getByTestId('order-work-actuals')
  const tanaka = actuals.getByRole('row').filter({ hasText: 'E0005' })
  await expect(tanaka).toContainText('143 小时')
  await expect(tanaka).toContainText('精算幅内（140～180h）')
  await expect(tanaka).toContainText('已承认')
  const yamamoto = actuals.getByRole('row').filter({ hasText: 'B0001' })
  await expect(yamamoto).toContainText('不足下限 140h')
  await expect(yamamoto).toContainText('未承认')

  // 11 月の請求書（下書き）：稼働時間が未入力なので注意を表示
  await page
    .getByTestId('order-invoices')
    .getByRole('row')
    .filter({ hasText: '2026-11' })
    .getByRole('link')
    .click()
  await expect(page.getByTestId('approved-hours').first()).toHaveText(
    '作业实绩 143h（已承认）（与输入值不同）',
  )
})

test('作業報告書・稼働率：本人が承認済みの月の作業報告書（顧客提出用）を開く', async ({ page }) => {
  await login(page, 'viewer', 'viewer123')
  await page.goto('/worktime?month=2026-11')
  await expect(page.getByTestId('worktime-summary')).toContainText('稼働率100.0%')
  await page.getByRole('button', { name: '作業報告書' }).click()
  await expect(page.getByRole('menuitem', { name: '社内用（全部作业）' })).toBeVisible()
  const popup = page.waitForEvent('popup')
  await page.getByRole('menuitem', { name: /SE（開発支援）（提交客户用）/ }).click()
  await (await popup).close()
})

test('未提交提醒：经理在作业时间一览选中未提交的 BP 发送通知', async ({ page }) => {
  await login(page, 'keiri', 'viewer123')
  await page.goto('/worktimes?month=2026-11')
  const bp = page.getByRole('row', { name: /B0001/ })
  await expect(bp).toContainText('未提交')
  await bp.getByRole('checkbox').click()
  await page.getByRole('button', { name: '通知选中的未提交者（1）' }).click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText('通知 2026-11 作业时间未提交的人？')
  await dialog.getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('已通知 1 人')).toBeVisible()
})

test('経費精算：社員が明細を入力して申請 → 部長が承認 → 経理が確認（合計は後台で計算）', async ({
  page,
}) => {
  await login(page, 'member', 'viewer123')
  await openMenu(page, '费用精算', '经费精算')
  await expect(page.getByRole('heading', { name: '经费精算' })).toBeVisible()
  await page.getByRole('link', { name: '新建申请' }).click()
  await expect(page.getByRole('heading', { name: '新建申请' })).toBeVisible()

  const cell = (label: string, row: number) => page.getByLabel(`${label}（第 ${row} 行）`)
  await page.getByLabel('件名', { exact: true }).fill('勉強会の書籍')
  await cell('内容', 1).fill('『実践 TypeScript』')
  await cell('金额（含税）', 1).fill('1100')
  // 先选项目，受注只能从该项目的受注中选（未选项目时不能选）
  const detail1 = page.getByRole('group', { name: '第 1 行的详细' })
  await expect(detail1.getByRole('combobox', { name: '受注（计入粗利）' })).toBeDisabled()
  await detail1.getByRole('combobox', { name: '项目' }).click()
  await page.getByRole('option', { name: /さくらシステムズ 基幹システム/ }).click()
  await detail1.getByRole('combobox', { name: '受注（计入粗利）' }).click()
  await expect(page.getByRole('option', { name: /基幹システム保守/ }).first()).toBeVisible()
  await expect(page.getByRole('option', { name: /東都物産|販売管理|物流/ })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '添加明细' }).click()
  await cell('内容', 2).fill('『SQL 実践入門』')
  await cell('金额（含税）', 2).fill('420')
  await page.getByRole('button', { name: '保存' }).click()

  await expect(page.getByRole('heading', { name: '勉強会の書籍' })).toBeVisible()
  await expect(page.getByRole('main')).toContainText('1,520')
  await page.getByRole('button', { name: '申请', exact: true }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('已提交申请')).toBeVisible()
  await expect(page.getByRole('link', { name: '承认中' })).toBeVisible()
  await expect(page.getByRole('link', { name: '编辑' })).toHaveCount(0)

  // 部長が承認
  await switchUser(page, 'bucho')
  await nav(page).getByRole('button', { name: '申请与承认' }).click()
  await nav(page)
    .getByRole('link', { name: /待我承认/ })
    .click()
  await page.getByRole('link', { name: /中村 愛 勉強会の書籍/ }).click()
  await page.getByRole('main').getByRole('button', { name: '承认', exact: true }).click()
  await page.getByRole('dialog', { name: '承认' }).getByRole('button', { name: '承认' }).click()
  await expect(page.getByText('已承认').first()).toBeVisible()

  // 経理：通知から開いて確認する
  await switchUser(page, 'keiri')
  await page.getByRole('button', { name: /通知/ }).click()
  await page.getByText(/勉強会の書籍）已承认，请确认内容/).click()
  await expect(page.getByRole('heading', { name: '勉強会の書籍' })).toBeVisible()
  await expect(page.getByText('已承认，等待经理确认')).toBeVisible()
  await page.getByRole('button', { name: '确认', exact: true }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '确定' }).click()
  await expect(page.getByText('已确认', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '确认', exact: true })).toHaveCount(0)
})

test('旅費交通費精算：往復の交通費は運賃の 2 倍（金額は後台で計算）', async ({ page }) => {
  await login(page, 'member', 'viewer123')
  await openMenu(page, '费用精算', '旅费交通费精算')
  await expect(page.getByRole('heading', { name: '旅费交通费精算' })).toBeVisible()
  await page.getByRole('link', { name: '新建申请' }).click()

  const cell = (label: string, row: number) => page.getByLabel(`${label}（第 ${row} 行）`)
  await cell('出发', 1).fill('新宿')
  await cell('到达', 1).fill('横浜')
  await cell('金额', 1).fill('550')
  await cell('访问地・目的', 1).fill('客先訪問（定例会）')
  await page.getByRole('button', { name: '保存' }).click()

  // 往復は運賃の 2 倍
  await expect(page.getByRole('heading', { name: /^旅費交通費 \d{4}-\d{2}$/ })).toBeVisible()
  await expect(page.getByRole('main')).toContainText('1,100')
  await expect(page.getByRole('main')).toContainText('新宿 → 横浜')
})

test('精算の支払：経理が確認済みを選んで支払登録 → 全銀データをダウンロード', async ({ page }) => {
  await login(page, 'keiri', 'viewer123')
  await page.goto('/expense-payments?status=confirmed')
  const row = page.getByRole('row', { name: /旅費交通費 2026-11/ })
  await expect(row).toContainText('经理已确认')
  await row.getByRole('checkbox').click()
  await page.getByRole('button', { name: '登记支付（1）' }).click()
  const dialog = page.getByRole('dialog', { name: '登记支付' })
  await expect(dialog).toContainText('把选中的 1 件精算登记为已支付')
  await dialog.getByRole('button', { name: '登记支付' }).click()
  await expect(page.getByText('已登记 1 件支付')).toBeVisible()

  // 全件の一覧（mock では再読み込みするとデータが戻るのでメニューから開く）
  await openMenu(page, '费用精算', '精算支付')
  const paid = page.getByRole('row', { name: /旅費交通費 2026-11/ })
  await expect(paid).toContainText('已支付')
  await paid.getByRole('checkbox').check()
  const zengin = page.getByRole('button', { name: '全银数据（1）' })
  const download = page.waitForEvent('download')
  await zengin.click()
  expect((await download).suggestedFilename()).toMatch(/^zengin-\d{8}\.txt$/)
})

test('AI 助手：全员可用，询问画面并点击回答中的链接打开该画面', async ({ page }) => {
  // 一般社員（受注・取引先のみ参照）也能使用；能查到什么由后台的业务权限决定
  await login(page, 'member', 'viewer123')
  await page.getByRole('button', { name: 'AI 助手' }).click()
  const panel = page.getByRole('dialog', { name: 'AI 助手' })
  await panel.getByLabel(/输入问题/).fill('受注在哪里？')
  await panel.getByLabel(/输入问题/).press('Enter')

  await expect(panel.getByText('受注在哪里？')).toBeVisible()
  await panel.getByRole('link', { name: /受注/ }).first().click()
  await expect(page).toHaveURL(/\/orders/)
  await expect(panel).toBeHidden()
})

test('AI 筛选：用一句话设定受注的筛选条件并查询', async ({ page }) => {
  await login(page, 'bucho', 'viewer123')
  await page.goto('/orders')
  const input = page.getByRole('textbox', { name: '用一句话描述要找的数据' })
  await input.fill('契约形态是派遣的受注')
  await input.press('Enter')

  await expect(page).toHaveURL(/contractType=dispatch/)
  await expect(page.getByRole('status')).toContainText('契约形态：派遣')
  await expect(page.getByRole('row').nth(1)).toContainText('データ入力支援')
})

test('AI 条件：URL 中的条件式显示为标签，可以删除（其他条件不变）；输入框为各画面的例句', async ({
  page,
}) => {
  await login(page, 'bucho', 'viewer123')
  await page.goto(
    `/orders?contractType=quasi_mandate&aiWhere=${encodeURIComponent('amount >= 5000000')}&aiLabel=${encodeURIComponent('金额 500 万以上')}`,
  )
  await expect(page.getByPlaceholder('例：下个月结束的准委任受注')).toBeVisible()
  await expect(page.getByTestId('ai-expression')).toContainText('AI 条件：金额 500 万以上')
  await page.getByRole('button', { name: '删除 AI 条件' }).click()
  await expect(page).not.toHaveURL(/aiWhere/)
  await expect(page).toHaveURL(/contractType=quasi_mandate/)
  await expect(page.getByTestId('ai-expression')).toHaveCount(0)

  // 社员・取引先一览不提供 AI 筛选
  await page.goto('/partners')
  await expect(page.getByRole('heading', { name: '取引先管理' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: '用一句话描述要找的数据' })).toHaveCount(0)
})

test('AI 填入：粘贴文字后读取并填入社员表单（保存前可以确认和修改）', async ({ page }) => {
  await login(page, 'hr', 'viewer123')
  await page.goto('/employees/new')
  await page.getByRole('button', { name: 'AI 填入' }).click()
  await page
    .getByLabel('粘贴邮件、聊天记录、签名等文字')
    .fill('姓名：中村 大地\n姓名（片假名）：ナカムラ ダイチ\n入职日：2027-04-01')
  await page.getByRole('button', { name: '读取并填入' }).click()

  await expect(page.getByRole('status')).toContainText('已填入')
  await expect(page.getByLabel('姓名', { exact: true })).toHaveValue('中村 大地')
  await expect(page.getByLabel('入职日')).toContainText('2027-04-01')
})

test('AI 报告：売掛金画面生成报告草稿（后台任务），完成后下载 Markdown', async ({ page }) => {
  await login(page, 'keiri', 'viewer123')
  await page.goto('/receivables')
  await page.getByRole('button', { name: 'AI 売掛金报告' }).click()
  await expect(page.getByText('「AI 报告草稿」已开始在后台处理')).toBeVisible()
  const done = page.getByRole('listitem').filter({ hasText: '「AI 报告草稿」已完成' })
  await expect(done).toBeVisible({ timeout: 10_000 })
  const download = page.waitForEvent('download')
  await done.getByRole('button', { name: '下载' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^receivables-report-\d{4}-\d{2}-\d{2}\.md$/)
  const md = Buffer.concat(await (await file.createReadStream()).toArray()).toString('utf8')
  expect(md).toContain('# 売掛金报告')

  // 経理也有社员参照权限：社员一览有人员报告
  await page.goto('/employees')
  await expect(page.getByRole('button', { name: 'AI 人员报告' })).toBeVisible()
})

test('年末调整：本人填写扶养亲属・保险料并提交，人事承认后确定', async ({ page }) => {
  await login(page, 'member', 'viewer123')
  await openMenu(page, '我的业务', '我的年末调整')
  await expect(page.getByRole('heading', { name: '年末调整申告' })).toBeVisible()
  await expect(page.getByText('没有配偶者・扶养亲属')).toBeVisible()

  await page.getByRole('button', { name: '填写' }).click()
  const cell = (label: string, row: number) => page.getByLabel(`${label}（第 ${row} 行）`)
  await page.getByRole('button', { name: '添加', exact: true }).click()
  await cell('姓名', 1).fill('中村 陽')
  // 出生日期：日历中选择本月 1 日
  await cell('出生日期', 1).click()
  await page
    .getByRole('dialog')
    .last()
    .getByRole('button')
    .filter({ hasText: /^1$/ })
    .first()
    .click()
  await page.getByLabel('一般生命保险料（新）').fill('80000')
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page.getByText('已保存')).toBeVisible()
  const summary = page.getByTestId('year-end-summary')
  await expect(summary).toContainText('中村 陽')
  await expect(summary).toContainText('80,000')

  await page.getByRole('button', { name: '提交' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '提交' }).click()
  await expect(page.getByText('申告承认中，不能修改')).toBeVisible()
  await expect(page.getByRole('button', { name: '填写' })).toHaveCount(0)

  // 人事：待我承认 → 承认すると確定
  await switchUser(page, 'hr')
  await nav(page).getByRole('button', { name: '申请与承认' }).click()
  await nav(page)
    .getByRole('link', { name: /待我承认/ })
    .click()
  await page.getByRole('link', { name: /E0008 中村 愛 \d{4}/ }).click()
  await expect(page.getByTestId('year-end-approval-detail')).toContainText('中村 陽')
  await page.getByRole('main').getByRole('button', { name: '承认', exact: true }).click()
  await page.getByRole('dialog', { name: '承认' }).getByRole('button', { name: '承认' }).click()
  await expect(page.getByText('已承认').first()).toBeVisible()

  // 人事：年末调整一览で確定を確認
  await openMenu(page, '工资管理', '年末调整')
  await expect(page.getByRole('heading', { name: '年末调整' })).toBeVisible()
  const row = page.getByRole('row').filter({ hasText: '中村 愛' })
  await expect(row).toContainText('已确定')
})

test('自社情報：振込元の金融機関・支店を未選択に戻して振込元を削除できる', async ({ page }) => {
  await login(page)
  await page.goto('/company')
  const bank = page.getByRole('combobox', { name: '金融机构' })
  const branch = page.getByRole('combobox', { name: '支店' })
  await expect(bank).toContainText('みずほ銀行')
  await expect(branch).toContainText('丸の内中央')

  // 金融機関を「-」に戻すと支店も未選択になる
  await bank.click()
  await page.getByRole('option', { name: '-', exact: true }).click()
  await expect(bank).not.toContainText('みずほ銀行')
  await expect(branch).toBeDisabled()

  // 他の振込元の項目も空にすると保存できる
  await page.getByLabel('委托者代码').fill('')
  await page.getByLabel('委托者名（カナ）').fill('')
  await page.getByLabel('口座号码').fill('')
  await page.getByRole('button', { name: '保存' }).click()
  await expect(page.getByText('保存成功')).toBeVisible()
  await expect(bank).not.toContainText('みずほ銀行')
})

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setupServer } from 'msw/node'
import { authApi } from '../core/auth-api'
import { useAuthStore } from '../core/stores/auth'
import { createSystemMocks } from '../mocks'
import { SetPasswordPage } from '../pages/set-password-page'
import { passwordLinkApi } from './api'
import { UsersPage } from './pages/users-page'

const system = createSystemMocks({
  users: [{ username: 'newbie', password: null, name: '新人', roles: [] }],
})
const server = setupServer(...system.handlers)
beforeAll(() => server.listen())
afterEach(() => {
  server.resetHandlers()
  system.reset()
  useAuthStore.getState().logout()
})
afterAll(() => server.close())

function renderAt(path: string, component: () => React.ReactNode) {
  const root = createRootRoute({ component: Outlet })
  const page = createRoute({ getParentRoute: () => root, path, component })
  const login = createRoute({ getParentRoute: () => root, path: '/login', component: () => null })
  const router = createRouter({
    routeTree: root.addChildren([page, login]),
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

const loginAsAdmin = () =>
  useAuthStore.getState().setAuth('mock-token-u-admin', {
    id: 'u-admin',
    username: 'admin',
    name: '管理员',
    avatar: null,
    roles: ['admin'],
    permissions: ['*'],
  })

describe('设置密码链接', () => {
  it('用户管理：新建用户不输入密码，创建后生成链接（只显示一次）', async () => {
    loginAsAdmin()
    renderAt('/', () => <UsersPage />)
    // 未设置密码的用户在列表中有标记
    const row = (await screen.findByText('新人')).closest('tr')!
    expect(within(row).getByText('未设置密码')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: '新建用户' }))
    const form = await screen.findByRole('dialog')
    expect(within(form).queryByLabelText(/密码/)).toBeNull()
    await userEvent.type(within(form).getByLabelText('用户名'), 'taro')
    await userEvent.type(within(form).getByLabelText('姓名'), '太郎')
    await userEvent.click(within(form).getByRole('button', { name: '确定' }))

    const dialog = await screen.findByTestId('password-link-dialog')
    expect(within(dialog).getByText('已创建用户「太郎」。请把设置密码链接发给本人。')).toBeVisible()
    // 没有邮箱：只能生成链接
    expect(within(dialog).queryByRole('button', { name: '发送邮件' })).toBeNull()
    await userEvent.click(within(dialog).getByRole('button', { name: '生成链接' }))
    const url = (await within(dialog).findByTestId('password-link-url')) as HTMLInputElement
    expect(url.value).toMatch(/^http:\/\/[^/]+\/set-password\?token=/)
  })

  it('有邮箱时可以发送邮件；已有密码时为重置', async () => {
    loginAsAdmin()
    renderAt('/', () => <UsersPage />)
    const row = (await screen.findByText('管理员')).closest('tr')!
    await userEvent.click(within(row).getByRole('button', { name: '重置密码' }))
    const dialog = await screen.findByTestId('password-link-dialog')
    expect(within(dialog).getByText('重置「管理员」的密码')).toBeVisible()
    expect(within(dialog).getByText('收件地址：admin@example.com')).toBeVisible()
    await userEvent.click(within(dialog).getByRole('button', { name: '发送邮件' }))
    expect(await within(dialog).findByText(/已发送到 admin@example\.com/)).toBeVisible()
  })

  it('本人打开链接设置密码后可以登录；链接只能用一次', async () => {
    const { token } = system.issuePasswordLink('u-newbie')
    renderAt('/', () => <SetPasswordPage title="测试系统" token={token} />)
    const account = await screen.findByTestId('set-password-account')
    expect(account).toHaveTextContent('newbie')
    expect(account).toHaveTextContent('新人')
    // 标题与登录页相同（系统名称），说明为用途；显示密码规则
    expect(screen.getByText('测试系统', { selector: '[data-slot=card-title]' })).toBeVisible()
    expect(screen.getByText('请为你的账号设置密码')).toBeVisible()
    expect(await screen.findByText('8 位以上')).toBeVisible()

    await userEvent.type(screen.getByLabelText('新密码'), 'short')
    await userEvent.type(screen.getByLabelText('确认新密码'), 'short')
    await userEvent.click(screen.getByRole('button', { name: '设置密码' }))
    expect(await screen.findByText('密码至少 8 位')).toBeVisible()

    await userEvent.clear(screen.getByLabelText('新密码'))
    await userEvent.type(screen.getByLabelText('新密码'), 'newbie-pass')
    await userEvent.clear(screen.getByLabelText('确认新密码'))
    await userEvent.type(screen.getByLabelText('确认新密码'), 'newbie-pass')
    await userEvent.click(screen.getByRole('button', { name: '设置密码' }))
    expect(await screen.findByText('密码已设置。请用新密码登录。')).toBeVisible()
    expect(screen.getByRole('link', { name: '前往登录' })).toHaveAttribute('href', '/login')

    const { user } = await authApi.login({ username: 'newbie', password: 'newbie-pass' })
    expect(user.username).toBe('newbie')
    await expect(passwordLinkApi.verify(token)).rejects.toMatchObject({
      message: '该链接已被使用。如果不是你本人使用的，请联系管理员',
    })
  })

  it('无效・已使用的链接显示原因', async () => {
    renderAt('/', () => <SetPasswordPage title="测试系统" token="no-such-token" />)
    expect(await screen.findByText('无法使用这个链接')).toBeVisible()
    expect(screen.getByText('链接无效。请联系管理员重新发送')).toBeVisible()
  })
})

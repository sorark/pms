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
import { systemApi } from './api'
import { UsersPage } from './pages/users-page'

/** 规则（业务系统的 RoleSource）：member 自动获得「确认者」 */
let rules: Record<string, { roleCode: string; source: string }[]> = {}
const system = createSystemMocks({
  permissionGroups: [
    {
      code: 'doc',
      label: { 'zh-CN': '文档', ja: '文書', en: 'Docs' },
      permissions: [{ code: 'doc:check', label: { 'zh-CN': '确认', ja: '確認', en: 'Check' } }],
    },
  ],
  roles: [
    { code: 'checker', name: '确认者', permissions: ['doc:check'] },
    { code: 'member', name: '成员', permissions: [] },
  ],
  users: [{ username: 'member', password: 'x', name: '成员一', roles: ['member'] }],
  roleSource: (userId) => rules[userId] ?? [],
})
const server = setupServer(...system.handlers)
beforeAll(() => server.listen())
afterEach(() => {
  server.resetHandlers()
  system.reset()
  rules = {}
})
afterAll(() => server.close())

function login(username: string, permissions: string[] = []) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    avatar: null,
    roles: [],
    permissions,
  })
}

function renderUsersPage() {
  const root = createRootRoute({ component: Outlet })
  const users = createRoute({ getParentRoute: () => root, path: '/', component: UsersPage })
  const router = createRouter({
    routeTree: root.addChildren([users]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

describe('自动分配的角色（RoleSource）', () => {
  it('权限 = 手动 ∪ 自动；内置角色不能自动分配', async () => {
    rules = {
      'u-member': [
        { roleCode: 'checker', source: '规则：确认组' },
        { roleCode: 'admin', source: '规则：误配' },
      ],
    }
    login('member')
    const me = await authApi.me()
    expect(me.roles).toEqual(['checker', 'member'])
    expect(me.permissions).toEqual(['doc:check'])
  })

  it('用户一览：自动角色带「自动」标记并显示来源；编辑时勾选・不可改；规则使用中的角色不能删除', async () => {
    rules = { 'u-member': [{ roleCode: 'checker', source: '规则：确认组' }] }
    login('admin', ['*'])
    renderUsersPage()
    const row = (await screen.findByText('成员一')).closest('tr')!
    const auto = within(row).getByTestId('auto-role')
    expect(auto).toHaveTextContent('确认者· 自动')
    expect(auto).toHaveAttribute('title', '来源：规则：确认组')

    await userEvent.click(within(row).getByRole('button', { name: '编辑' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByTestId('auto-roles')).toHaveTextContent('标有「（自动）」的角色')
    // 自动分配的角色：勾选・不可改，悬停显示来源
    const checkerBox = within(dialog).getByRole('checkbox', { name: '确认者（自动）' })
    expect(checkerBox).toBeChecked()
    expect(checkerBox).toBeDisabled()
    expect(checkerBox.parentElement).toHaveAttribute('title', '来源：规则：确认组')
    expect(within(dialog).getByRole('checkbox', { name: '成员' })).toBeEnabled()

    const checker = (await systemApi.roles.list()).find((r) => r.code === 'checker')!
    await expect(systemApi.roles.remove(checker.id, checker.version)).rejects.toMatchObject({
      status: 409,
    })
  })
})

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
import { useAuthStore } from '../core/stores/auth'
import { createSystemMocks } from '../mocks'
import { RolesPage, type RolesPageProps } from './pages/roles-page'

const system = createSystemMocks({
  roles: [{ code: 'member', name: '成员', permissions: [] }],
})
const server = setupServer(...system.handlers)
beforeAll(() => server.listen())
afterEach(() => {
  server.resetHandlers()
  system.reset()
})
afterAll(() => server.close())

function setup(props: RolesPageProps, permissions: string[]) {
  useAuthStore.getState().setAuth('mock-token-u-admin', {
    id: 'u-admin',
    username: 'admin',
    name: 'admin',
    avatar: null,
    roles: [],
    permissions,
  })
  const root = createRootRoute({ component: Outlet })
  const page = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: () => <RolesPage {...props} />,
  })
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

describe('RolesPage 扩展点', () => {
  it('extraColumns 追加列，rowActions 追加行操作（需要编辑权限）', async () => {
    const onOpen = vi.fn()
    setup(
      {
        extraColumns: [
          { id: 'auto', header: '自动分配', cell: ({ row }) => `条件-${row.original.code}` },
        ],
        rowActions: (role) =>
          role.builtIn ? null : <button onClick={() => onOpen(role.code)}>设置</button>,
      },
      ['*'],
    )
    const row = (await screen.findByText('条件-member')).closest('tr')!
    expect(screen.getByRole('columnheader', { name: '自动分配' })).toBeInTheDocument()
    await userEvent.click(within(row).getByRole('button', { name: '设置' }))
    expect(onOpen).toHaveBeenCalledWith('member')
    // 内置角色可以不显示
    expect(screen.getAllByRole('button', { name: '设置' })).toHaveLength(1)
  })

  it('只有查看权限时不显示行操作', async () => {
    setup({ rowActions: () => <button>设置</button> }, ['system:role:view'])
    expect(await screen.findByText('成员')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '设置' })).toBeNull()
  })
})

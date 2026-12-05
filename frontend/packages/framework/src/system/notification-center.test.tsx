import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http as mock, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { NotificationCenter } from './notification-center'
import type { AppNotification } from './types'

const item = (id: string, patch: Partial<AppNotification> = {}): AppNotification => ({
  id,
  type: 'customer.shared',
  title: `通知 ${id}`,
  link: null,
  read: false,
  actorName: '管理员',
  createdAt: new Date().toISOString(),
  ...patch,
})

let list: AppNotification[] = []
const calls: string[] = []
const server = setupServer(
  mock.get('*/api/notifications/unread-count', () =>
    HttpResponse.json({ count: list.filter((n) => !n.read).length }),
  ),
  mock.get('*/api/notifications', () =>
    HttpResponse.json({ list, total: list.length, page: 1, pageSize: 10 }),
  ),
  mock.post('*/api/notifications/read-all', () => {
    calls.push('read-all')
    list = list.map((n) => ({ ...n, read: true }))
    return new HttpResponse(null, { status: 204 })
  }),
  mock.post('*/api/notifications/:id/read', ({ params }) => {
    calls.push(`read:${String(params.id)}`)
    list = list.map((n) => (n.id === params.id ? { ...n, read: true } : n))
    return new HttpResponse(null, { status: 204 })
  }),
)
beforeAll(() => server.listen())
afterEach(() => {
  server.resetHandlers()
  calls.length = 0
})
afterAll(() => server.close())

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const root = createRootRoute({
    component: () => (
      <>
        <NotificationCenter />
        <Outlet />
      </>
    ),
  })
  const routes = [
    createRoute({ getParentRoute: () => root, path: '/', component: () => <p>home</p> }),
    createRoute({
      getParentRoute: () => root,
      path: '/customers',
      component: () => <p>customers</p>,
    }),
  ]
  const router = createRouter({
    routeTree: root.addChildren(routes),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { router }
}

describe('NotificationCenter', () => {
  it('显示未读件数；点击通知标为已读并打开链接（可带查询参数）', async () => {
    list = [item('n1', { link: '/customers?keyword=a%40example.com' }), item('n2', { read: true })]
    const { router } = setup()
    const bell = await screen.findByRole('button', { name: '通知（1 条未读）' })
    expect(bell).toHaveTextContent('1')

    await userEvent.click(bell)
    expect(await screen.findByText('通知 n2')).toBeInTheDocument()
    await userEvent.click(screen.getByText('通知 n1'))

    await waitFor(() => expect(router.state.location.pathname).toBe('/customers'))
    expect(router.state.location.search).toEqual({ keyword: 'a@example.com' })
    expect(calls).toContain('read:n1')
    expect(await screen.findByRole('button', { name: '通知' })).toBeInTheDocument()
  })

  it('全部标为已读', async () => {
    list = [item('n1'), item('n2')]
    setup()
    await userEvent.click(await screen.findByRole('button', { name: '通知（2 条未读）' }))
    await userEvent.click(await screen.findByRole('button', { name: '全部标为已读' }))
    await waitFor(() => expect(calls).toEqual(['read-all']))
    expect(await screen.findByRole('button', { name: '通知' })).toBeInTheDocument()
  })

  it('没有通知时显示空状态', async () => {
    list = []
    setup()
    await userEvent.click(await screen.findByRole('button', { name: '通知' }))
    expect(await screen.findByText('暂无通知')).toBeInTheDocument()
  })
})

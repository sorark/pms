import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setupServer } from 'msw/node'
import type { ReactNode } from 'react'
import { useAuthStore } from '../core/stores/auth'
import { createSystemMocks } from '../mocks'
import { Header } from './header'
import { LayoutContext } from './menu'

const system = createSystemMocks({
  roles: [{ code: 'member', name: '成员', permissions: [] }],
  users: [{ username: 'taro', password: 'x', name: '山田太郎', roles: ['member'] }],
})
const server = setupServer(...system.handlers)
beforeAll(() => server.listen())
afterEach(() => {
  server.resetHandlers()
  system.reset()
})
afterAll(() => server.close())

function renderHeader(userInfo?: ReactNode) {
  useAuthStore.getState().setAuth('mock-token-u-taro', {
    id: 'u-taro',
    username: 'taro',
    name: '山田太郎',
    avatar: null,
    roles: ['member'],
    permissions: [],
  })
  const root = createRootRoute({
    component: () => (
      <LayoutContext.Provider value={{ title: 'test', menu: [], userInfo }}>
        <Header onOpenMobileNav={() => undefined} />
      </LayoutContext.Provider>
    ),
  })
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: '/', component: () => null }),
    ]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

describe('Header 的用户信息', () => {
  it('业务系统提供的补充信息显示在姓名下方与用户菜单中', async () => {
    renderHeader('開発一部 · 部長')
    const trigger = await screen.findByRole('button', { name: '用户菜单' })
    expect(trigger).toHaveTextContent('山田太郎')
    expect(screen.getByTestId('user-info')).toHaveTextContent('開発一部 · 部長')
    await userEvent.click(trigger)
    const menu = await screen.findByRole('menu')
    expect(menu).toHaveTextContent('山田太郎開発一部 · 部長taro')
  })

  it('没有补充信息时只显示姓名', async () => {
    renderHeader()
    await screen.findByRole('button', { name: '用户菜单' })
    expect(screen.queryByTestId('user-info')).toBeNull()
  })
})

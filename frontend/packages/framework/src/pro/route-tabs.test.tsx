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
import { useAuthStore } from '../core/stores/auth'
import { RouteTabs } from './route-tabs'

const tabs = (
  <RouteTabs
    items={[
      { to: '/balances', label: '余额' },
      { to: '/receipts', label: '收款', permission: 'receipt:view' },
    ]}
  />
)

function setup(initial: string, permissions: string[]) {
  useAuthStore.getState().setAuth('t', {
    id: 'u1',
    username: 'u',
    name: 'u',
    roles: [],
    permissions,
  })
  const root = createRootRoute({ component: Outlet })
  const page = (path: string, text: string) =>
    createRoute({
      getParentRoute: () => root,
      path,
      component: () => (
        <>
          {tabs}
          <p>{text}</p>
        </>
      ),
    })
  const history = createMemoryHistory({ initialEntries: [initial] })
  const router = createRouter({
    routeTree: root.addChildren([
      page('/balances', '余额画面'),
      page('/receipts', '收款画面'),
      page('/receipts/$id', '收款详细'),
    ]),
    history,
  })
  render(<RouterProvider router={router} />)
  return history
}

describe('RouteTabs', () => {
  it('每个页签是一个路由，下级路径也属于该页签', async () => {
    const history = setup('/balances', ['receipt:view'])
    expect(await screen.findByText('余额画面')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: '余额' })).toHaveAttribute('data-state', 'active')
    await userEvent.click(screen.getByRole('tab', { name: '收款' }))
    expect(await screen.findByText('收款画面')).toBeInTheDocument()
    expect(history.location.pathname).toBe('/receipts')
    expect(screen.getByRole('tab', { name: '收款' })).toHaveAttribute('data-state', 'active')

    history.push('/receipts/1')
    expect(await screen.findByText('收款详细')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: '收款' })).toHaveAttribute('data-state', 'active')
  })

  it('按权限显示页签，只剩一个时不显示页签栏', async () => {
    setup('/balances', [])
    expect(await screen.findByText('余额画面')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('tablist')).not.toBeInTheDocument())
  })
})

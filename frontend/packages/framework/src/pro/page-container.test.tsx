import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PageContainer } from './page-container'

function setup(initial: string) {
  const root = createRootRoute({ component: Outlet })
  const list = createRoute({
    getParentRoute: () => root,
    path: '/items',
    component: () => (
      <PageContainer title="一览">
        <Link to="/items/$id" params={{ id: '1' }}>
          详细
        </Link>
      </PageContainer>
    ),
  })
  const detail = createRoute({
    getParentRoute: () => root,
    path: '/items/$id',
    component: () => (
      <PageContainer title="详细画面" back="/items">
        <p>内容</p>
      </PageContainer>
    ),
  })
  const history = createMemoryHistory({ initialEntries: [initial] })
  const router = createRouter({ routeTree: root.addChildren([list, detail]), history })
  render(<RouterProvider router={router} />)
  return history
}

describe('PageContainer 的返回按钮', () => {
  it('从一览进入时返回上一页（保留筛选条件）', async () => {
    const history = setup('/items?keyword=abc')
    await userEvent.click(await screen.findByRole('link', { name: '详细' }))
    expect(await screen.findByRole('heading', { name: '详细画面' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '返回' }))
    await waitFor(() => expect(history.location.href).toBe('/items?keyword=abc'))
  })

  it('直接打开（通知中的链接等）时跳转到指定的路径', async () => {
    const history = setup('/items/1')
    await userEvent.click(await screen.findByRole('button', { name: '返回' }))
    await waitFor(() => expect(history.location.pathname).toBe('/items'))
    expect(screen.getByRole('heading', { name: '一览' })).toBeInTheDocument()
  })
})

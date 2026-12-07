import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setupServer } from 'msw/node'
import { useAuthStore } from '../core/stores/auth'
import { LayoutContext } from '../layout/menu'
import { SidebarNav } from '../layout/sidebar-nav'
import { createSystemMocks } from '../mocks'
import { ChangeDiff } from '../pro/change-diff'
import { approvalMenuItems } from './approval-menu'
import { defineApprovalTypes } from './approvals'
import { ApprovalDetailPage } from './pages/approval-detail-page'

const approved: Record<string, unknown>[] = []
const system = createSystemMocks({
  permissionGroups: [
    {
      code: 'doc',
      label: { 'zh-CN': '文档', ja: '文書', en: 'Docs' },
      permissions: [
        { code: 'doc:check', label: { 'zh-CN': '确认', ja: '確認', en: 'Check' } },
        { code: 'doc:approve', label: { 'zh-CN': '承认', ja: '承認', en: 'Approve' } },
      ],
    },
  ],
  roles: [
    { code: 'checker', name: '确认者', permissions: ['doc:check'] },
    { code: 'approver', name: '承认者', permissions: ['doc:approve'] },
    { code: 'member', name: '成员', permissions: [] },
  ],
  users: [
    { username: 'applicant', password: 'x', name: '申请人', roles: ['member'] },
    { username: 'checker', password: 'x', name: '确认者', roles: ['checker'] },
    { username: 'approver', password: 'x', name: '承认者', roles: ['approver'] },
  ],
  approvalTypes: [
    {
      type: 'doc.publish',
      name: { 'zh-CN': '文档发布', ja: '文書公開', en: 'Publish' },
      route: () => [
        { name: { 'zh-CN': '确认', ja: '確認', en: 'Check' }, permission: 'doc:check' },
        { name: { 'zh-CN': '承认', ja: '承認', en: 'Approve' }, permission: 'doc:approve' },
      ],
      onApproved: (payload) => void approved.push(payload),
    },
  ],
})
const server = setupServer(...system.handlers)
beforeAll(() => server.listen())
afterEach(() => {
  server.resetHandlers()
  system.reset()
  approved.length = 0
})
afterAll(() => server.close())

const tokenOf = (username: string) => `mock-token-u-${username}`
const asUser = (username: string) =>
  new Request('http://localhost/api/x', {
    headers: { Authorization: `Bearer ${tokenOf(username)}`, 'Accept-Language': 'zh-CN' },
  })

/** 模拟另一位确认者在后台承认（直接调用模拟接口） */
function createOtherChecker() {
  return async (id: string) => {
    const res = await fetch(`http://localhost/api/approvals/${id}/approve`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenOf('admin')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ version: 0 }),
    })
    expect(res.status).toBe(200)
  }
}

async function submit() {
  const res = system.submitApproval(asUser('applicant'), 'doc.publish', {
    summary: '规程 v2',
    payload: { title: '规程 v2' },
    snapshot: { title: '规程 v1' },
    subjectKey: 'doc:1',
  })
  return ((await res.json()) as { id: string }).id
}

function login(username: string) {
  useAuthStore.getState().setAuth(tokenOf(username), {
    id: `u-${username}`,
    username,
    name: username,
    avatar: null,
    roles: [],
    permissions: [],
  })
}

const types = defineApprovalTypes({
  'doc.publish': {
    Detail: ({ detail }) => (
      <ChangeDiff
        fields={[{ name: 'title', label: '标题' }]}
        before={detail.snapshot as { title: string }}
        after={detail.payload as { title: string }}
      />
    ),
    Resubmit: ({ open }) => (open ? <p>再申请表单</p> : null),
  },
})

function setup(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const root = createRootRoute({
    component: () => (
      <LayoutContext.Provider value={{ title: '', menu: approvalMenuItems }}>
        <SidebarNav />
        <Outlet />
      </LayoutContext.Provider>
    ),
  })
  const routes = [
    createRoute({ getParentRoute: () => root, path: '/', component: () => <p>home</p> }),
    createRoute({
      getParentRoute: () => root,
      path: '/approvals/$id',
      component: () => <ApprovalDetailPage types={types} />,
    }),
  ]
  const router = createRouter({
    routeTree: root.addChildren(routes),
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

/** 以某个用户打开详细画面（先卸载上一个画面） */
async function open(username: string, id: string) {
  cleanup()
  login(username)
  setup(`/approvals/${id}`)
  await screen.findByRole('heading', { name: '文档发布：规程 v2' })
}

describe('承认', () => {
  it('承认人：菜单显示件数；退回必须写理由；申请人可以修改再申请或撤回', async () => {
    const id = await submit()
    await open('checker', id)
    await waitFor(() =>
      expect(screen.getByRole('link', { name: /待我承认/ })).toHaveTextContent('1'),
    )
    // 申请内容：变更的行高亮
    expect(screen.getByText('规程 v1').closest('li')).toHaveAttribute('data-changed', 'true')

    await userEvent.click(screen.getByRole('button', { name: '退回' }))
    const dialog = await screen.findByRole('dialog', { name: '退回' })
    await userEvent.click(within(dialog).getByRole('button', { name: '退回' }))
    expect(await within(dialog).findByText('请填写理由')).toBeInTheDocument()
    await userEvent.type(within(dialog).getByLabelText('理由'), '请补充说明')
    await userEvent.click(within(dialog).getByRole('button', { name: '退回' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: '承认' })).toBeNull())
    expect(screen.getAllByText('已退回')).not.toHaveLength(0)

    // 申请人：修改再申请（种类定义的 Resubmit）、撤回
    await open('applicant', id)
    await userEvent.click(screen.getByRole('button', { name: '修改并重新提交' }))
    expect(screen.getByText('再申请表单')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '撤回' }))
    const confirm = await screen.findByRole('alertdialog')
    await userEvent.click(within(confirm).getByRole('button', { name: '撤回' }))
    await waitFor(() => expect(screen.getAllByText('已撤回')).not.toHaveLength(0))
    expect(screen.queryByRole('button', { name: '撤回' })).toBeNull()
  })

  it('activeApproval：对象的进行中申请（mock，与后台 ApprovalService.active 一致）', async () => {
    expect(system.activeApproval('doc.publish', 'doc:1')).toBeUndefined()
    const id = await submit()
    expect(system.activeApproval('doc.publish', 'doc:1')).toMatchObject({ id, status: 'pending' })
    expect(system.activeApproval('doc.publish', 'doc:2')).toBeUndefined()
    expect(system.activeApproval('other', 'doc:1')).toBeUndefined()
  })

  it('两步承认：第 1 步承认后轮到第 2 步，最后一步承认时执行 onApproved', async () => {
    const id = await submit()
    // 还没轮到第 2 步：不能操作
    await open('approver', id)
    expect(screen.queryByRole('button', { name: '承认' })).toBeNull()

    await open('checker', id)
    await userEvent.click(screen.getByRole('button', { name: '承认' }))
    const dialog = await screen.findByRole('dialog', { name: '承认' })
    await userEvent.click(within(dialog).getByRole('button', { name: '承认' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(approved).toHaveLength(0)

    await open('approver', id)
    await userEvent.click(screen.getByRole('button', { name: '承认' }))
    const last = await screen.findByRole('dialog', { name: '承认' })
    await userEvent.type(within(last).getByLabelText('意见（可不填）'), 'OK')
    await userEvent.click(within(last).getByRole('button', { name: '承认' }))
    await waitFor(() => expect(approved).toEqual([{ title: '规程 v2' }]))
    expect(await screen.findAllByText('已承认')).not.toHaveLength(0)
  })

  it('他人已先处理时（版本不一致）：刷新为最新状态', async () => {
    const id = await submit()
    await open('checker', id)
    // 其他承认人先处理
    const other = createOtherChecker()
    await other(id)
    await userEvent.click(screen.getByRole('button', { name: '承认' }))
    const dialog = await screen.findByRole('dialog', { name: '承认' })
    await userEvent.click(within(dialog).getByRole('button', { name: '承认' }))
    // 冲突信息由请求层的 toast 显示；画面刷新为最新状态（已轮到第 2 步，不能再操作）
    await waitFor(() => expect(screen.queryByRole('button', { name: '承认' })).toBeNull())
    expect(screen.getByText(/管理员 · /)).toBeInTheDocument()
  })
})

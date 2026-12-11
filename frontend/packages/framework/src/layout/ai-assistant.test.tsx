import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setupServer } from 'msw/node'
import type { AiChatRequest } from '../core/ai'
import { useAuthStore } from '../core/stores/auth'
import { createSystemMocks, mockError } from '../mocks'
import { AiAssistant } from './ai-assistant'
import { isAppPath, parseAiContent } from './ai-content'
import { LayoutContext, type MenuItem } from './menu'

describe('parseAiContent', () => {
  it('代号换成姓名，系统内路径为链接，外部链接只显示文字', () => {
    const names = { '[[P:0123abcd]]': '张伟' }
    expect(
      parseAiContent(
        '[[P:0123abcd]] 的申请见 [详细](/approvals/1)，[[P:ffffffff]] 见 [外部](https://evil.example.com)',
        names,
        '（未知）',
      ),
    ).toEqual([
      { type: 'text', text: '张伟 的申请见 ' },
      { type: 'link', text: '详细', href: '/approvals/1' },
      { type: 'text', text: '，（未知） 见 ' },
      { type: 'text', text: '外部' },
    ])
  })

  it('[[chart:ID]] 为图表（单独一行），其余照常解析', () => {
    expect(parseAiContent('等级分布：\n[[chart:C1]]\n见 [客户](/customers)', {})).toEqual([
      { type: 'text', text: '等级分布：\n' },
      { type: 'chart', id: 'C1' },
      { type: 'text', text: '见 ' },
      { type: 'link', text: '客户', href: '/customers' },
    ])
  })

  it('只允许本系统内的路径', () => {
    expect(isAppPath('/customers?keyword=a%20b')).toBe(true)
    expect(isAppPath('//evil.example.com')).toBe(false)
    expect(isAppPath('/\\evil')).toBe(false)
    expect(isAppPath('javascript:alert(1)')).toBe(false)
    expect(isAppPath('/x/javascript:alert(1)')).toBe(false)
  })
})

const aiChat = vi.fn((request: AiChatRequest) => {
  void request
  return {
    content: '[[P:0123abcd]] 有 1 件申请待承认，见 [客户管理](/customers?keyword=a%20b)',
    names: { '[[P:0123abcd]]': '张伟' },
  }
})
const executed: Record<string, unknown>[] = []
let conflict = false
const system = createSystemMocks({
  roles: [
    { code: 'ai-user', name: 'AI', permissions: ['system:ai:use', 'customer:view'] },
    { code: 'plain', name: '普通', permissions: ['customer:view'] },
  ],
  users: [
    { username: 'ai', password: 'x', name: 'AI 用户', roles: ['ai-user'] },
    { username: 'plain', password: 'x', name: '普通用户', roles: ['plain'] },
  ],
  aiChat,
  aiActions: {
    update_customer: (params, request) => {
      if (conflict) return mockError(request, 'optimisticLock', 409)
      executed.push(params)
      return '已更新客户「ABC 商事」'
    },
  },
})
const server = setupServer(...system.handlers)
beforeAll(() => server.listen())
afterEach(() => {
  server.resetHandlers()
  system.reset()
  aiChat.mockClear()
  executed.length = 0
  conflict = false
})
afterAll(() => server.close())

function login(username: string, permissions: string[]) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    avatar: null,
    roles: [],
    permissions,
  })
}

const menu: MenuItem[] = [
  { title: '客户管理', to: '/customers', permission: 'customer:view' },
  {
    title: '系统管理',
    children: [{ title: '用户管理', to: '/system/users', permission: 'system:user:view' }],
  },
]

function setup() {
  const root = createRootRoute({
    component: () => (
      <LayoutContext.Provider value={{ title: 'test', menu }}>
        <AiAssistant />
        <Outlet />
      </LayoutContext.Provider>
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
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { router }
}

describe('AiAssistant', () => {
  it('提问后显示回答：代号显示为姓名，链接打开系统内画面；带上有权限的画面与之前的对话', async () => {
    login('ai', ['system:ai:use', 'customer:view'])
    const { router } = setup()
    await userEvent.click(await screen.findByRole('button', { name: 'AI 助手' }))
    const input = screen.getByRole('textbox', { name: /输入问题/ })
    await userEvent.type(input, '待承认的申请？{Enter}')

    expect(await screen.findByText(/张伟 有 1 件申请待承认/)).toBeInTheDocument()
    expect(screen.queryByText(/P:0123abcd/)).not.toBeInTheDocument()
    expect(aiChat).toHaveBeenCalledTimes(1)
    const first = aiChat.mock.calls[0][0]
    expect(first.messages).toEqual([{ role: 'user', content: '待承认的申请？' }])
    // 没有权限的画面（用户管理）不发送
    expect(first.screens).toEqual([{ title: '客户管理', path: '/customers' }])

    // 第二次提问：AI 的回答原样（含代号）带回
    await userEvent.type(input, '谢谢{Enter}')
    await waitFor(() => expect(aiChat).toHaveBeenCalledTimes(2))
    expect(aiChat.mock.calls[1][0].messages).toEqual([
      { role: 'user', content: '待承认的申请？' },
      {
        role: 'assistant',
        content: '[[P:0123abcd]] 有 1 件申请待承认，见 [客户管理](/customers?keyword=a%20b)',
      },
      { role: 'user', content: '谢谢' },
    ])

    await userEvent.click(screen.getAllByRole('link', { name: '客户管理' })[0])
    await waitFor(() => expect(router.state.location.pathname).toBe('/customers'))
    expect(router.state.location.search).toEqual({ keyword: 'a b' })
  })

  it('回答时执行的查询折叠显示在回答下方', async () => {
    login('ai', ['system:ai:use', 'customer:view'])
    aiChat.mockImplementationOnce(
      () =>
        ({
          content: '共 3 件',
          names: {},
          queries: [
            {
              title: '停止的客户数',
              query: "select count(*) from customers where status = 'stopped'",
            },
          ],
        }) as never,
    )
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'AI 助手' }))
    await userEvent.type(
      screen.getByRole('textbox', { name: /输入问题/ }),
      '停止的客户有几件{Enter}',
    )
    const queries = await screen.findByTestId('ai-queries')
    expect(within(queries).getByText('执行的查询（1）')).toBeInTheDocument()
    expect(within(queries).getByText('停止的客户数')).toBeInTheDocument()
    expect(within(queries).getByText(/select count\(\*\) from customers/)).toBeInTheDocument()
  })

  it('图表按后台的数字显示，回答中没有引用的图表不显示', async () => {
    login('ai', ['system:ai:use', 'customer:view'])
    aiChat.mockImplementationOnce(
      () =>
        ({
          content: '按等级：\n[[chart:C1]]\n重点客户最多',
          names: {},
          charts: {
            C1: {
              title: '等级别客户数',
              unit: '件',
              categories: ['重点', '普通'],
              series: [{ name: '客户数', values: ['1200', '5'] }],
            },
          },
        }) as never,
    )
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'AI 助手' }))
    await userEvent.type(screen.getByRole('textbox', { name: /输入问题/ }), '按等级统计{Enter}')
    const table = await screen.findByRole('table', { name: '等级别客户数（件）' })
    expect(within(table).getByRole('rowheader', { name: '重点' })).toBeInTheDocument()
    expect(table).toHaveTextContent('1,200')
    expect(screen.getByText(/重点客户最多/)).toBeInTheDocument()
    expect(screen.queryByText(/chart:C1/)).not.toBeInTheDocument()
  })

  it('新对话清空之前的内容', async () => {
    login('ai', ['system:ai:use', 'customer:view'])
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'AI 助手' }))
    await userEvent.click(screen.getByRole('button', { name: '待我承认的申请有哪些？' }))
    expect(await screen.findByText(/张伟/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '新对话' }))
    expect(screen.queryByText(/张伟/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '待我承认的申请有哪些？' })).toBeInTheDocument()
  })

  it('没有 AI 权限时不显示', async () => {
    login('plain', ['customer:view'])
    setup()
    expect(await screen.findByText('home')).toBeInTheDocument()
    // 等设置读取完成
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.queryByRole('button', { name: 'AI 助手' })).not.toBeInTheDocument()
  })

  it('修改提案：确认后才执行，取消则不执行；冲突时显示错误', async () => {
    login('ai', ['system:ai:use', 'customer:view'])
    const proposal = {
      action: 'update_customer',
      title: '修改客户「ABC 商事」',
      changes: [{ label: '状态', before: '合作中', after: '已停止' }],
      params: { id: 'c1', status: 'inactive', version: 3 },
    }
    aiChat.mockImplementationOnce(
      () => ({ content: '请确认', names: {}, proposals: [proposal, proposal, proposal] }) as never,
    )
    setup()
    await userEvent.click(await screen.findByRole('button', { name: 'AI 助手' }))
    await userEvent.type(screen.getByRole('textbox', { name: /输入问题/ }), '停用 ABC 商事{Enter}')

    const cards = await screen.findAllByRole('region', { name: '修改提案' })
    expect(cards).toHaveLength(3)
    expect(cards[0]).toHaveTextContent('修改客户「ABC 商事」')
    expect(cards[0]).toHaveTextContent('合作中')
    expect(cards[0]).toHaveTextContent('已停止')
    expect(executed).toEqual([])

    await userEvent.click(within(cards[0]).getByRole('button', { name: '确认执行' }))
    expect(await within(cards[0]).findByRole('status')).toHaveTextContent('已更新客户「ABC 商事」')
    expect(executed).toEqual([{ id: 'c1', status: 'inactive', version: 3 }])

    await userEvent.click(within(cards[1]).getByRole('button', { name: '取消' }))
    expect(within(cards[1]).getByRole('status')).toHaveTextContent('已取消')

    conflict = true
    await userEvent.click(within(cards[2]).getByRole('button', { name: '确认执行' }))
    expect(await within(cards[2]).findByRole('alert')).toHaveTextContent(/已被他人修改|其他/)
    expect(executed).toHaveLength(1)
  })
})

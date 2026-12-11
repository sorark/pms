import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setupServer } from 'msw/node'
import type { AiFormFillRequest } from '../core/ai'
import { useAuthStore } from '../core/stores/auth'
import { createSystemMocks, optionLabelSearch, type MockSearchResult } from '../mocks'
import { aiSearchFieldsOf } from './ai-search-fields'
import { SearchForm, type SearchField } from './search-form'

const aiSearch = vi.fn((req: AiFormFillRequest): Record<string, unknown> | MockSearchResult =>
  optionLabelSearch(req),
)
const system = createSystemMocks({
  roles: [
    { code: 'ai-user', name: 'AI', permissions: ['system:ai:use'] },
    { code: 'plain', name: '普通', permissions: [] },
  ],
  users: [
    { username: 'ai', password: 'x', name: 'AI 用户', roles: ['ai-user'] },
    { username: 'plain', password: 'x', name: '普通用户', roles: ['plain'] },
  ],
  aiSearch,
})
const server = setupServer(...system.handlers)
beforeAll(() => server.listen())
afterEach(() => {
  server.resetHandlers()
  system.reset()
  aiSearch.mockClear()
})
afterAll(() => server.close())

function login(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    avatar: null,
    roles: [],
    permissions: [],
  })
}

const fields: SearchField[] = [
  { name: 'keyword', label: '关键字' },
  {
    name: 'status',
    label: '状态',
    type: 'select',
    options: [
      { value: 'active', label: '启用' },
      { value: 'inactive', label: '停用' },
    ],
  },
  {
    name: 'owner',
    label: '负责人',
    type: 'combobox',
    remote: { queryKey: ['owners'], search: async () => [] },
  },
  { name: 'from', label: '开始日期', type: 'date' },
]

function setup(values = {}) {
  const onSearch = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SearchForm
        fields={fields}
        values={values}
        onSearch={onSearch}
        aiSearch={{ context: '客户' }}
      />
    </QueryClientProvider>,
  )
  return { onSearch }
}

describe('SearchForm aiSearch', () => {
  it('远程搜索的下拉框不交给 AI', () => {
    expect(aiSearchFieldsOf(fields)).toEqual([
      { name: 'keyword', kind: 'text', label: '关键字' },
      {
        name: 'status',
        kind: 'select',
        label: '状态',
        options: [
          { value: 'active', label: '启用' },
          { value: 'inactive', label: '停用' },
        ],
      },
      { name: 'from', kind: 'date', label: '开始日期' },
    ])
  })

  it('读取到的条件替换原有条件并立即查询', async () => {
    login('ai')
    const { onSearch } = setup({ keyword: 'abc' })
    const input = await screen.findByRole('textbox', { name: '用一句话描述要找的数据' })
    await userEvent.type(input, '停用的{Enter}')

    await waitFor(() =>
      expect(onSearch).toHaveBeenCalledWith({
        keyword: undefined,
        status: 'inactive',
        owner: undefined,
        from: undefined,
      }),
    )
    expect(aiSearch.mock.calls[0][0]).toMatchObject({ text: '停用的', context: '客户' })
    expect(screen.getByRole('status')).toHaveTextContent('已按以下条件筛选：状态：停用')
  })

  it('没有读取到条件时不查询', async () => {
    login('ai')
    const { onSearch } = setup()
    await userEvent.type(
      await screen.findByRole('textbox', { name: '用一句话描述要找的数据' }),
      '随便看看{Enter}',
    )
    expect(await screen.findByRole('status')).toHaveTextContent('没有读取到筛选条件')
    expect(onSearch).not.toHaveBeenCalled()
  })

  it('没有 AI 权限时不显示', async () => {
    login('plain')
    setup()
    expect(await screen.findByRole('button', { name: '查询' })).toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 50))
    expect(
      screen.queryByRole('textbox', { name: '用一句话描述要找的数据' }),
    ).not.toBeInTheDocument()
  })

  it('项目表达不了的条件写成条件式，显示为可删除的标签；没能转换的部分提示用户', async () => {
    login('ai')
    aiSearch.mockImplementationOnce(() => ({
      values: { status: 'active' },
      expression: { label: '入社1年以上', value: "hire_date <= current_date - interval '1 year'" },
      unmatched: '去年来过的',
    }))
    const onSearch = vi.fn()
    const expression = { description: 'SQL on employees', name: 'aiWhere', labelName: 'aiLabel' }
    const { rerender } = render(
      <QueryClientProvider client={new QueryClient()}>
        <SearchForm
          fields={fields}
          values={{}}
          onSearch={onSearch}
          aiSearch={{ placeholder: '例：人事部の正社員', expression }}
        />
      </QueryClientProvider>,
    )
    const input = await screen.findByPlaceholderText('例：人事部の正社員')
    await userEvent.type(input, '入社1年以上の在籍者{Enter}')
    await waitFor(() => expect(onSearch).toHaveBeenCalled())
    expect(aiSearch.mock.calls[0][0].expression).toBe('SQL on employees')
    const applied = onSearch.mock.calls[0][0]
    expect(applied).toMatchObject({
      status: 'active',
      aiWhere: "hire_date <= current_date - interval '1 year'",
      aiLabel: '入社1年以上',
    })
    expect(await screen.findByRole('status')).toHaveTextContent('AI 条件：入社1年以上')
    expect(screen.getByRole('status')).toHaveTextContent('「去年来过的」无法作为筛选条件')

    // URL 中有条件式时显示标签，点 × 删除条件式（其他条件不变）
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <SearchForm
          fields={fields}
          values={applied}
          onSearch={onSearch}
          aiSearch={{ expression }}
        />
      </QueryClientProvider>,
    )
    expect(screen.getByTestId('ai-expression')).toHaveTextContent('AI 条件：入社1年以上')
    await userEvent.click(screen.getByRole('button', { name: '删除 AI 条件' }))
    expect(onSearch).toHaveBeenLastCalledWith({
      ...applied,
      aiWhere: undefined,
      aiLabel: undefined,
    })
  })
})

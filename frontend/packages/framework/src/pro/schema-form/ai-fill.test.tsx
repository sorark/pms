import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { setupServer } from 'msw/node'
import { z } from 'zod'
import { aiApi, type AiFormFillRequest } from '../../core/ai'
import { useAuthStore } from '../../core/stores/auth'
import { createSystemMocks, labelValueFormFill } from '../../mocks'
import { aiFieldsOf } from './ai-fields'
import { SchemaForm } from './schema-form'

const aiFormFill = vi.fn((req: AiFormFillRequest) => labelValueFormFill(req))
const system = createSystemMocks({
  roles: [
    { code: 'ai-user', name: 'AI', permissions: ['system:ai:use'] },
    { code: 'plain', name: '普通', permissions: [] },
  ],
  users: [
    { username: 'ai', password: 'x', name: 'AI 用户', roles: ['ai-user'] },
    { username: 'plain', password: 'x', name: '普通用户', roles: ['plain'] },
  ],
  aiFormFill,
})
const server = setupServer(...system.handlers)
beforeAll(() => server.listen())
// jsdom 的 FormData 不能经由 Node 的 fetch 发送（multipart 请求在 e2e 中验证），这里直接返回 mock 的结果
beforeEach(() => {
  vi.spyOn(aiApi, 'formFill').mockImplementation(async (request) => ({
    values: await aiFormFill(request),
  }))
})
afterEach(() => {
  vi.restoreAllMocks()
  server.resetHandlers()
  system.reset()
  aiFormFill.mockClear()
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

const schema = z.object({
  name: z.string().min(1),
  email: z.email('邮箱格式不正确'),
  level: z.enum(['a', 'b']),
  limit: z.string(),
  password: z.string(),
})

function setup() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SchemaForm
        schema={schema}
        defaultValues={{ name: '', email: '', level: 'a', limit: '', password: '' }}
        aiFill={{ context: '客户信息' }}
        fields={[
          { name: 'name', label: '客户名称' },
          { name: 'email', label: '邮箱' },
          {
            name: 'level',
            label: '等级',
            type: 'radio',
            options: [
              { value: 'a', label: 'A 级' },
              { value: 'b', label: 'B 级' },
            ],
          },
          { name: 'limit', label: '额度', type: 'amount' },
          { name: 'password', label: '密码', type: 'password' },
        ]}
        onSubmit={vi.fn()}
      />
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

describe('AI 填入（SchemaForm aiFill）', () => {
  it('粘贴文字后读取并填入，密码不交给 AI', async () => {
    login('ai')
    const user = setup()
    await user.click(await screen.findByRole('button', { name: 'AI 填入' }))
    const read = screen.getByRole('button', { name: '读取并填入' })
    expect(read).toBeDisabled()

    await user.type(
      screen.getByLabelText('粘贴邮件、聊天记录、签名等文字'),
      '客户名称：株式会社テスト{enter}等级：B 级{enter}额度：¥1,000,000{enter}联系 taro@example.com',
    )
    await user.click(read)

    await waitFor(() => expect(screen.getByLabelText('客户名称')).toHaveValue('株式会社テスト'))
    expect(screen.getByLabelText('邮箱')).toHaveValue('taro@example.com')
    expect(screen.getByRole('radio', { name: 'B 级' })).toBeChecked()
    expect(screen.getByLabelText('额度')).toHaveValue('1000000')
    expect(screen.getByRole('status')).toHaveTextContent(
      '已填入 4 项：客户名称、邮箱、等级、额度。请确认内容后再保存。',
    )

    const request = aiFormFill.mock.calls[0][0]
    expect(request.context).toBe('客户信息')
    expect(request.fields.map((f) => [f.name, f.kind])).toEqual([
      ['name', 'text'],
      ['email', 'text'],
      ['level', 'select'],
      ['limit', 'amount'],
    ])
    expect(request.fields[2].options).toEqual([
      { value: 'a', label: 'A 级' },
      { value: 'b', label: 'B 级' },
    ])
  })

  it('没有 AI 权限时不显示按钮', async () => {
    login('plain')
    setup()
    // 等设置取回后再确认
    await waitFor(() => expect(aiFormFill).not.toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 50))
    expect(screen.queryByRole('button', { name: 'AI 填入' })).not.toBeInTheDocument()
  })
})

describe('aiFieldsOf', () => {
  it('只包含显示中、可编辑、能列出选项的项目；标签取文字', () => {
    const fields = aiFieldsOf<Record<string, unknown>>(
      [
        { name: 'a', label: <span>名称</span>, description: '全角' },
        { name: 'b', label: '隐藏', hidden: () => true },
        { name: 'c', label: '只读', disabled: true },
        { name: 'd', label: '自定义', render: () => null },
        {
          name: 'e',
          label: '负责人',
          type: 'combobox',
          remote: { queryKey: ['u'], search: async () => [] },
        },
        { name: 'f', label: '开关', type: 'switch' },
        { name: 'g', label: '日期', type: 'date' },
        { name: 'h', label: '数量', type: 'number' },
        { name: 'i', label: '空选项', type: 'select', options: [] },
      ],
      {},
    )
    expect(fields).toEqual([
      { name: 'a', kind: 'text', label: '名称', description: '全角' },
      { name: 'f', kind: 'boolean', label: '开关', description: undefined },
      { name: 'g', kind: 'date', label: '日期', description: undefined },
      { name: 'h', kind: 'number', label: '数量', description: undefined },
    ])
  })
})

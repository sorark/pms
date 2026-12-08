import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { OptionCombobox } from './option-combobox'
import { codeWidth, matchOption, optionText } from './option-match'
import type { RemoteOptions } from './schema-form/types'

const options = [
  { value: 'D001', label: 'D001 开发一部' },
  { value: 'D002', label: 'D002 开发二部' },
  { value: 'S001', label: 'S001 营业部', keywords: ['eigyo'] },
  { value: 'X001', label: 'X001 已撤销', disabled: true },
]

function Controlled(props: { emptyLabel?: string; onChange?: (v?: string) => void }) {
  const [value, setValue] = useState<string>()
  return (
    <OptionCombobox
      aria-label="部门"
      options={options}
      value={value}
      emptyLabel={props.emptyLabel}
      onChange={(v) => {
        setValue(v)
        props.onChange?.(v)
      }}
    />
  )
}

describe('matchOption', () => {
  it('匹配 value、label 文字和 keywords，忽略大小写与全角半角', () => {
    expect(matchOption(options[0], 'd001')).toBe(true)
    expect(matchOption(options[0], 'Ｄ００１')).toBe(true)
    expect(matchOption(options[0], '一部')).toBe(true)
    expect(matchOption(options[2], 'EIGYO')).toBe(true)
    expect(matchOption(options[0], '营业')).toBe(false)
  })

  it('空格分隔的多个关键字须全部匹配', () => {
    expect(matchOption(options[1], 'D00 二部')).toBe(true)
    expect(matchOption(options[1], 'D00 一部')).toBe(false)
  })
})

describe('OptionCombobox', () => {
  it('搜索后点击选项，提交的是 value，触发按钮显示 label', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Controlled onChange={onChange} />)
    const trigger = screen.getByRole('combobox', { name: '部门' })
    expect(trigger).toHaveTextContent('请选择')

    await user.click(trigger)
    await user.type(screen.getByPlaceholderText('输入关键字搜索'), '二部')
    const listbox = screen.getByRole('listbox')
    expect(within(listbox).getAllByRole('option')).toHaveLength(1)
    await user.click(within(listbox).getByRole('option', { name: 'D002 开发二部' }))

    expect(onChange).toHaveBeenLastCalledWith('D002')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(trigger).toHaveTextContent('D002 开发二部')
  })

  it('键盘上下移动跳过禁用项，回车选择', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Controlled onChange={onChange} />)
    await user.click(screen.getByRole('combobox', { name: '部门' }))
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{Enter}')
    // 第 4 项禁用，停在第 3 项
    expect(onChange).toHaveBeenLastCalledWith('S001')
  })

  it('无匹配项时提示', async () => {
    const user = userEvent.setup()
    render(<Controlled />)
    await user.click(screen.getByRole('combobox', { name: '部门' }))
    await user.type(screen.getByPlaceholderText('输入关键字搜索'), 'zzz')
    expect(screen.getByText('无匹配项')).toBeInTheDocument()
  })

  it('emptyLabel 选项回调 undefined', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Controlled emptyLabel="全部" onChange={onChange} />)
    const trigger = screen.getByRole('combobox', { name: '部门' })
    expect(trigger).toHaveTextContent('全部')
    await user.click(trigger)
    await user.click(screen.getByRole('option', { name: 'D001 开发一部' }))
    await user.click(trigger)
    await user.click(screen.getByRole('option', { name: '全部' }))
    expect(onChange).toHaveBeenLastCalledWith(undefined)
  })

  it('超过 maxVisible 时只渲染前 N 项并提示', async () => {
    const user = userEvent.setup()
    const many = Array.from({ length: 30 }, (_, i) => ({ value: `C${i}`, label: `C${i}` }))
    render(<OptionCombobox aria-label="编码" options={many} maxVisible={10} onChange={() => {}} />)
    await user.click(screen.getByRole('combobox', { name: '编码' }))
    expect(screen.getAllByRole('option')).toHaveLength(10)
    expect(screen.getByText('仅显示前 10 项，请输入关键字缩小范围')).toBeInTheDocument()
  })
})

describe('OptionCombobox 远程搜索', () => {
  const users = [
    { value: 'u1', label: 'admin 管理员' },
    { value: 'u2', label: 'user1 张伟' },
    { value: 'u3', label: 'user2 王芳' },
  ]

  function setup(initial?: string, debounce = 10) {
    const search = vi.fn(async (keyword: string) =>
      users.filter((u) => !keyword || u.label.includes(keyword)),
    )
    const resolve = vi.fn(async (value: string) => users.find((u) => u.value === value))
    const remote: RemoteOptions = { queryKey: ['test-users'], search, resolve, debounce }
    const onChange = vi.fn()
    function Wrapper() {
      const [value, setValue] = useState(initial)
      return (
        <OptionCombobox
          aria-label="负责人"
          remote={remote}
          value={value}
          onChange={(v) => {
            setValue(v)
            onChange(v)
          }}
        />
      )
    }
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <Wrapper />
      </QueryClientProvider>,
    )
    return { search, resolve, onChange, user: userEvent.setup() }
  }

  it('打开时查询默认列表，输入后按关键字查询，选中后显示 label、提交 value', async () => {
    const { search, resolve, onChange, user } = setup()
    expect(search).not.toHaveBeenCalled()
    await user.click(screen.getByRole('combobox', { name: '负责人' }))
    expect(await screen.findAllByRole('option')).toHaveLength(3)
    expect(search).toHaveBeenLastCalledWith('', expect.any(AbortSignal))

    await user.type(screen.getByPlaceholderText('输入关键字搜索'), '王芳')
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1))
    expect(search).toHaveBeenLastCalledWith('王芳', expect.any(AbortSignal))
    await user.click(screen.getByRole('option', { name: 'user2 王芳' }))

    expect(onChange).toHaveBeenLastCalledWith('u3')
    expect(screen.getByRole('combobox', { name: '负责人' })).toHaveTextContent('user2 王芳')
    expect(resolve).not.toHaveBeenCalled()
  })

  it('当前值不在搜索结果中时用 resolve 取 label（编辑表单回显）', async () => {
    const { resolve } = setup('u2')
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: '负责人' })).toHaveTextContent('user1 张伟'),
    )
    expect(resolve).toHaveBeenCalledWith('u2', expect.any(AbortSignal))
  })

  it('搜索结果返回前按回车不选择（列表还是上一个关键字的结果）', async () => {
    const { onChange, user } = setup(undefined, 500)
    await user.click(screen.getByRole('combobox', { name: '负责人' }))
    await screen.findAllByRole('option')
    await user.type(screen.getByPlaceholderText('输入关键字搜索'), '王芳{Enter}')
    expect(onChange).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1))
    await user.keyboard('{Enter}')
    expect(onChange).toHaveBeenLastCalledWith('u3')
  })

  it('搜索失败时在列表中提示', async () => {
    const remote: RemoteOptions = {
      queryKey: ['test-failing'],
      search: () => Promise.reject(new Error('boom')),
    }
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <OptionCombobox aria-label="负责人" remote={remote} onChange={() => {}} />
      </QueryClientProvider>,
    )
    await userEvent.setup().click(screen.getByRole('combobox', { name: '负责人' }))
    expect(await screen.findByText('加载失败')).toBeInTheDocument()
  })

  it('无匹配项时提示', async () => {
    const { user } = setup()
    await user.click(screen.getByRole('combobox', { name: '负责人' }))
    await user.type(screen.getByPlaceholderText('输入关键字搜索'), 'zzz')
    expect(await screen.findByText('无匹配项')).toBeInTheDocument()
  })
})

describe('code（编码 + 名称）', () => {
  const depts = [
    { value: 'D001', code: 'D001', label: '开发一部' },
    { value: 'S01', code: 'S01', label: '营业部' },
  ]

  it('搜索时匹配 code；纯文字为「Code：名称」；codeWidth 取最长 code', () => {
    expect(matchOption({ value: 'id-1', code: 'E123', label: '张三' }, 'e12')).toBe(true)
    expect(optionText(depts[0])).toBe('D001：开发一部')
    expect(optionText({ label: '无编码' })).toBe('无编码')
    expect(codeWidth(depts)).toBe(4)
    expect(codeWidth([{ label: 'x' } as never])).toBeUndefined()
  })

  it('列表和选中后都显示 code 与名称，code 为灰色，提交 value', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<OptionCombobox aria-label="部门" options={depts} onChange={onChange} />)
    await user.click(screen.getByRole('combobox', { name: '部门' }))
    await user.type(screen.getByPlaceholderText('输入关键字搜索'), 's01')
    const option = screen.getByRole('option', { name: 'S01 营业部' })
    expect(within(option).getByText('S01')).toHaveClass('text-muted-foreground')
    await user.click(option)
    expect(onChange).toHaveBeenLastCalledWith('S01')
  })
})

describe('OptionCombobox 树形选项', () => {
  it('level 只在列表中缩进，选中后框内不缩进', async () => {
    const tree = [
      { value: 'h', code: 'HQ', label: '管理本部', level: 0 },
      { value: 'f', code: 'FIN', label: '财务部', level: 1 },
    ]
    function Tree() {
      const [value, setValue] = useState<string>()
      return <OptionCombobox aria-label="部门" options={tree} value={value} onChange={setValue} />
    }
    render(<Tree />)
    await userEvent.click(screen.getByRole('combobox', { name: '部门' }))
    const item = screen.getByRole('option', { name: /财务部/ })
    expect(within(item).getByText('财务部').getAttribute('style')).toContain('padding-left: 1em')
    expect(
      within(screen.getByRole('option', { name: /管理本部/ })).getByText('管理本部'),
    ).not.toHaveAttribute('style')

    await userEvent.click(item)
    const trigger = screen.getByRole('combobox', { name: '部门' })
    expect(trigger).toHaveTextContent('FIN')
    expect(within(trigger).getByText('财务部')).not.toHaveAttribute('style')
  })
})

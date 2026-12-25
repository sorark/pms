import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { z } from 'zod'
import { ApiError } from '../../core/request'
import { SchemaForm } from './schema-form'

const schema = z.object({
  name: z.string().min(2, '至少 2 个字符'),
  email: z.email('邮箱格式不正确'),
  enabled: z.boolean(),
})

function setup(onSubmit = vi.fn()) {
  render(
    <SchemaForm
      schema={schema}
      defaultValues={{ name: '', email: '', enabled: false }}
      fields={[
        { name: 'name', label: '姓名' },
        { name: 'email', label: '邮箱' },
        { name: 'enabled', label: '启用', type: 'switch' },
      ]}
      onSubmit={onSubmit}
      footer={<button type="submit">提交</button>}
    />,
  )
  return { onSubmit, user: userEvent.setup() }
}

describe('SchemaForm', () => {
  it('autoFocus：初次显示时焦点在第一个项目，也可指定项目', async () => {
    const fields = [
      { name: 'name', label: '姓名' },
      { name: 'email', label: '邮箱' },
    ] as const
    const { unmount } = render(
      <SchemaForm schema={schema} fields={[...fields]} onSubmit={vi.fn()} autoFocus />,
    )
    await waitFor(() => expect(screen.getByLabelText('姓名')).toHaveFocus())
    unmount()
    render(<SchemaForm schema={schema} fields={[...fields]} onSubmit={vi.fn()} autoFocus="email" />)
    await waitFor(() => expect(screen.getByLabelText('邮箱')).toHaveFocus())
  })

  it('textarea 的 rows・多行提示文字：自动变高时也至少显示该行数', () => {
    render(
      <SchemaForm
        schema={schema}
        fields={[
          { name: 'name', label: '姓名', type: 'textarea', rows: 6 },
          { name: 'email', label: '邮箱', type: 'textarea', placeholder: '1\n2\n3' },
        ]}
        onSubmit={vi.fn()}
      />,
    )
    expect(screen.getByLabelText('姓名').getAttribute('style')).toContain('min-height: calc(6lh')
    // 多行的提示文字：至少为它的行数
    expect(screen.getByLabelText('邮箱').getAttribute('style')).toContain('min-height: calc(3lh')
  })

  it('校验失败时显示 zod 错误信息，不触发提交', async () => {
    const { onSubmit, user } = setup()
    await user.type(screen.getByLabelText('姓名'), 'a')
    await user.type(screen.getByLabelText('邮箱'), 'bad')
    await user.click(screen.getByRole('button', { name: '提交' }))
    expect(await screen.findByText('至少 2 个字符')).toBeInTheDocument()
    expect(screen.getByText('邮箱格式不正确')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('校验通过后提交解析后的值', async () => {
    const { onSubmit, user } = setup()
    await user.type(screen.getByLabelText('姓名'), '张三')
    await user.type(screen.getByLabelText('邮箱'), 'z@example.com')
    await user.click(screen.getByRole('switch'))
    await user.click(screen.getByRole('button', { name: '提交' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0]).toEqual({
      name: '张三',
      email: 'z@example.com',
      enabled: true,
    })
  })

  it('后台返回的字段错误显示在对应字段下', async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValue(
        new ApiError('邮箱已被使用', 400, 'error.validation', { email: '邮箱已被使用' }),
      )
    const { user } = setup(onSubmit)
    await user.type(screen.getByLabelText('姓名'), '张三')
    await user.type(screen.getByLabelText('邮箱'), 'a@example.com')
    await user.click(screen.getByRole('button', { name: '提交' }))
    expect(await screen.findByText('邮箱已被使用')).toBeInTheDocument()
    expect(screen.getByLabelText('邮箱')).toHaveAttribute('aria-invalid', 'true')
    await waitFor(() => expect(screen.getByLabelText('邮箱')).toHaveFocus())
  })
})

describe('SchemaForm description', () => {
  it('说明可以随当前输入值变化', async () => {
    render(
      <SchemaForm
        schema={schema}
        defaultValues={{ name: '', email: '', enabled: false }}
        fields={[
          {
            name: 'name',
            label: '姓名',
            description: (v) => (v.name ? `已输入 ${v.name.length} 个字` : '请输入姓名'),
          },
        ]}
        onSubmit={vi.fn()}
      />,
    )
    expect(screen.getByText('请输入姓名')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('姓名'), 'abc')
    expect(screen.getByText('已输入 3 个字')).toBeInTheDocument()
  })
})

describe('SchemaForm 分组', () => {
  it('相邻、section 相同的字段归为一组并显示标题，隐藏的字段不计入', () => {
    render(
      <SchemaForm
        schema={schema}
        defaultValues={{ name: '', email: '', enabled: false }}
        fields={[
          { name: 'name', label: '姓名', section: '基本信息' },
          { name: 'enabled', label: '启用', type: 'switch', section: '基本信息' },
          { name: 'email', label: '邮箱', section: '联系方式' },
        ]}
        onSubmit={vi.fn()}
      />,
    )
    const basic = screen.getByRole('region', { name: '基本信息' })
    expect(within(basic).getByRole('heading', { name: '基本信息' })).toBeInTheDocument()
    expect(within(basic).getByLabelText('姓名')).toBeInTheDocument()
    expect(within(basic).getByLabelText('启用')).toBeInTheDocument()
    const contact = screen.getByRole('region', { name: '联系方式' })
    expect(within(contact).getByLabelText('邮箱')).toBeInTheDocument()
  })

  it('不设置 section 时不显示标题', () => {
    setup()
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
  })
})

describe('SchemaForm normalize', () => {
  it('离开输入框时整理输入值并显示', async () => {
    const user = userEvent.setup()
    render(
      <SchemaForm
        schema={schema}
        defaultValues={{ name: '', email: '', enabled: false }}
        fields={[
          { name: 'name', label: '姓名', normalize: (v) => v.normalize('NFKC').toUpperCase() },
          { name: 'email', label: '邮箱' },
        ]}
        onSubmit={vi.fn()}
      />,
    )
    await user.type(screen.getByLabelText('姓名'), 'ａｂｃ')
    expect(screen.getByLabelText('姓名')).toHaveValue('ａｂｃ')
    await user.click(screen.getByLabelText('邮箱'))
    expect(screen.getByLabelText('姓名')).toHaveValue('ABC')
  })
})

describe('SchemaForm 必填标识', () => {
  const s = z.object({
    name: z.string().trim().min(1, '必填'),
    memo: z.string().optional(),
    level: z.enum(['a', 'b']),
    count: z.number().optional(),
    tags: z.array(z.string()),
  })
  const mark = (label: string) =>
    screen.getByText(label).closest('label')?.hasAttribute('data-required')

  it('按 schema 推断必填，required 可覆盖；校验失败时标签不变红', async () => {
    const user = userEvent.setup()
    render(
      <SchemaForm
        schema={s}
        defaultValues={{ name: '', tags: [] }}
        fields={[
          { name: 'name', label: '名称' },
          { name: 'memo', label: '备注' },
          { name: 'level', label: '等级', type: 'radio', options: [{ value: 'a', label: 'A' }] },
          { name: 'count', label: '数量', type: 'number' },
          { name: 'tags', label: '标签', required: true, render: () => <span /> },
        ]}
        onSubmit={vi.fn()}
        footer={<button type="submit">提交</button>}
      />,
    )
    expect(mark('名称')).toBeTruthy()
    expect(mark('等级')).toBeTruthy()
    expect(mark('标签')).toBeTruthy()
    expect(mark('备注')).toBeFalsy()
    expect(mark('数量')).toBeFalsy()
    expect(screen.getByRole('textbox', { name: '名称' })).toHaveAttribute('aria-required', 'true')

    await user.click(screen.getByRole('button', { name: '提交' }))
    expect(await screen.findByText('必填')).toBeInTheDocument()
    expect(screen.getByText('名称').closest('label')).not.toHaveClass('text-destructive')
    expect(screen.getByRole('textbox', { name: '名称' })).toHaveAttribute('aria-invalid', 'true')
  })

  it('requiredMark={false} 时不显示', () => {
    render(
      <SchemaForm
        schema={s}
        requiredMark={false}
        fields={[{ name: 'name', label: '名称' }]}
        onSubmit={vi.fn()}
      />,
    )
    expect(mark('名称')).toBeFalsy()
  })
})

describe('SchemaForm 金额字段', () => {
  const setupAmount = (currency: string, onSubmit = vi.fn()) => {
    render(
      <SchemaForm
        schema={z.object({ amount: z.string(), currency: z.string() })}
        defaultValues={{ amount: '', currency }}
        fields={[{ name: 'amount', label: '金额', type: 'amount', currency: (v) => v.currency }]}
        onSubmit={onSubmit}
        footer={<button type="submit">提交</button>}
      />,
    )
    const display = () => document.querySelector('[data-slot=amount-display]')?.textContent ?? null
    return { input: screen.getByRole('textbox', { name: '金额' }), display, onSubmit }
  }

  it('离开后显示千位分隔符，输入框的值始终是原始数字，提交的值不带分隔符', async () => {
    const user = userEvent.setup()
    const { input, display, onSubmit } = setupAmount('USD')
    await user.type(input, '１２３４５６７.５')
    expect(display()).toBeNull()
    await user.tab()
    expect(input).toHaveValue('1234567.5')
    expect(display()).toBe('1,234,567.50')
    // 聚焦时值不变（不影响全选和光标），覆盖的格式化文字消失
    await user.click(input)
    expect(input).toHaveValue('1234567.5')
    expect(display()).toBeNull()
    await user.click(screen.getByRole('button', { name: '提交' }))
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        { amount: '1234567.5', currency: 'USD' },
        expect.anything(),
      ),
    )
  })

  it('小数位超过币种允许的位数时不格式化（JPY 1000.5 不显示成 1,001）', async () => {
    const user = userEvent.setup()
    const { input, display } = setupAmount('JPY')
    await user.type(input, '1000.5')
    await user.tab()
    expect(display()).toBeNull()
    expect(input).toHaveValue('1000.5')
  })

  it('combobox 类型：显示「编码 名称」，提交编码', async () => {
    const onSubmit = vi.fn()
    const user = userEvent.setup()
    render(
      <SchemaForm
        schema={z.object({ dept: z.string().min(1, '请选择部门') })}
        defaultValues={{ dept: '' }}
        fields={[
          {
            name: 'dept',
            label: '部门',
            type: 'combobox',
            options: [
              { value: 'D001', label: 'D001 开发一部' },
              { value: 'D002', label: 'D002 开发二部' },
            ],
          },
        ]}
        onSubmit={onSubmit}
        footer={<button type="submit">提交</button>}
      />,
    )
    await user.click(screen.getByRole('combobox', { name: /部门/ }))
    // 弹出的列表以字段标签命名（读屏）
    expect(screen.getByRole('listbox', { name: '部门' })).toBeInTheDocument()
    await user.type(screen.getByPlaceholderText('输入关键字搜索'), 'd002')
    await user.keyboard('{Enter}')
    expect(screen.getByRole('combobox', { name: /部门/ })).toHaveTextContent('D002 开发二部')
    await user.click(screen.getByRole('button', { name: '提交' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0]).toEqual({ dept: 'D002' })
  })

  it('emptyLabel：可不填的 combobox 选择后可以清空', async () => {
    const onSubmit = vi.fn()
    const user = userEvent.setup()
    render(
      <SchemaForm
        schema={z.object({ dept: z.string() })}
        defaultValues={{ dept: 'D001' }}
        fields={[
          {
            name: 'dept',
            label: '部门',
            type: 'combobox',
            emptyLabel: '-',
            options: [{ value: 'D001', label: 'D001 开发一部' }],
          },
        ]}
        onSubmit={onSubmit}
        footer={<button type="submit">提交</button>}
      />,
    )
    await user.click(screen.getByRole('combobox', { name: /部门/ }))
    await user.click(screen.getByRole('option', { name: '-' }))
    expect(screen.getByRole('combobox', { name: /部门/ })).toHaveTextContent('-')
    await user.click(screen.getByRole('button', { name: '提交' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0]).toEqual({ dept: '' })
  })
})

describe('SchemaForm columns', () => {
  it('4 列：中等宽度为 2 列、大画面为 4 列，中等宽度的占位按比例换算', () => {
    const { container } = render(
      <SchemaForm
        schema={schema}
        columns={4}
        defaultValues={{ name: '', email: '', enabled: false }}
        fields={[
          { name: 'name', label: '姓名' },
          { name: 'email', label: '邮箱', span: 2 },
          { name: 'enabled', label: '启用', type: 'switch', span: 4 },
        ]}
        onSubmit={vi.fn()}
      />,
    )
    const grid = container.querySelector('.grid')!
    expect(grid).toHaveClass('sm:grid-cols-2', 'lg:grid-cols-4')
    const item = (label: string) => screen.getByText(label).closest('.content-start')!
    expect(item('姓名').className).not.toMatch(/col-span/)
    // 4 列中占 2 列（一半）→ 中等宽度（2 列）时占 1 列
    expect(item('邮箱')).toHaveClass('lg:col-span-2')
    expect(item('邮箱').className).not.toMatch(/sm:col-span/)
    expect(item('启用')).toHaveClass('sm:col-span-2', 'lg:col-span-4')
  })

  it('2 列时 span 超过列数按 2 列处理', () => {
    const { container } = render(
      <SchemaForm
        schema={schema}
        columns={2}
        defaultValues={{ name: '', email: '', enabled: false }}
        fields={[
          { name: 'name', label: '姓名', span: 4 },
          { name: 'email', label: '邮箱' },
          { name: 'enabled', label: '启用', type: 'switch' },
        ]}
        onSubmit={vi.fn()}
      />,
    )
    expect(container.querySelector('.grid')).toHaveClass('sm:grid-cols-2')
    const name = screen.getByText('姓名').closest('.content-start')!
    expect(name).toHaveClass('sm:col-span-2')
    expect(name.className).not.toMatch(/lg:/)
  })
})

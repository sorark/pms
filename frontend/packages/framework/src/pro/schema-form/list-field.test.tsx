import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { z } from 'zod'
import { ApiError } from '../../core/request'
import { SchemaForm } from './schema-form'
import type { FieldValues } from 'react-hook-form'
import type { FieldConfig } from './types'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), dismiss: vi.fn() } }))

const schema = z.object({
  title: z.string().min(1, '必填'),
  lines: z
    .array(
      z.object({
        id: z.string().optional(),
        item: z.string().min(1, '请输入品目'),
        kind: z.enum(['time', 'fixed']),
        hours: z.string(),
        note: z.string(),
      }),
    )
    .min(1, '至少一行'),
})
type Values = z.input<typeof schema>

const newItem = () => ({ item: '', kind: 'fixed' as const, hours: '', note: '' })

function setup(
  options: {
    layout?: 'table' | 'card'
    /** 時間数・備考を表の附属行に置く */
    groups?: boolean
    /** 時間数を「時間」以外の行で非表示ではなく入力不可（値は「-」）にする */
    disableHours?: boolean
    /** 区分を折りたたみの組に置く */
    kindInMore?: boolean
    defaults?: Values['lines']
    /** 表の最大高さ（内部スクロール） */
    maxHeight?: string
    /** 行は預め並べたもの：複製は次の行へ（備考は残す）、削除不可、行番号なし */
    fixedRows?: boolean
    onSubmit?: (v: Values) => unknown
  } = {},
) {
  const onSubmit = vi.fn(options.onSubmit)
  const fields: FieldConfig<Values>[] = [
    { name: 'title', label: '件名' },
    {
      name: 'lines',
      label: '明細',
      type: 'list',
      listLayout: options.layout,
      listMaxHeight: options.maxHeight,
      newItem,
      ...(options.fixedRows
        ? {
            copyMode: 'next' as const,
            copyExclude: ['note'],
            removable: false,
            addable: false,
            rowNumbers: false,
          }
        : {}),
      itemGroups: options.groups
        ? [
            { name: 'cond', label: '条件' },
            { name: 'more', label: 'その他', collapsible: true, description: '任意' },
          ]
        : undefined,
      itemFields: [
        { name: 'item', label: '品目' },
        {
          name: 'kind',
          label: '区分',
          type: 'select',
          options: [
            { value: 'time', label: '時間' },
            { value: 'fixed', label: '一式' },
          ],
          group: options.kindInMore ? 'more' : undefined,
        },
        // 区分が「時間」の行だけ
        {
          name: 'hours',
          label: '時間数',
          ...(options.disableHours
            ? { disabled: (row: FieldValues) => row.kind !== 'time', disabledValue: '-' }
            : { hidden: (row: FieldValues) => row.kind !== 'time' }),
          group: options.groups ? 'cond' : undefined,
        },
        { name: 'note', label: '備考', group: options.groups ? 'more' : undefined },
      ],
    },
  ]
  render(
    <SchemaForm
      schema={schema}
      defaultValues={{ title: '', lines: options.defaults ?? [] }}
      fields={fields}
      onSubmit={onSubmit}
      footer={<button type="submit">提交</button>}
    />,
  )
  return { onSubmit, user: userEvent.setup() }
}

describe('SchemaForm list（明細行）', () => {
  it('添加・复制・删除行，必填标记、单元格下的校验错误，提交行数组', async () => {
    const { onSubmit, user } = setup()
    await user.type(screen.getByLabelText('件名'), '案件A')
    // 没有行时：提示、整个列表的错误
    expect(screen.getByText('还没有明细，点击「添加」')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '提交' }))
    expect(await screen.findByText('至少一行')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '添加' }))
    // 列标题按 schema 显示必填标记
    expect(
      screen.getByRole('columnheader', { name: '品目' }).querySelector('[data-required]'),
    ).not.toBeNull()
    expect(
      screen.getByRole('columnheader', { name: '備考' }).querySelector('[data-required]'),
    ).toBeNull()
    await user.click(screen.getByRole('button', { name: '提交' }))
    expect(await screen.findByText('请输入品目')).toBeInTheDocument()
    expect(screen.getByLabelText('品目（第 1 行）')).toHaveAttribute('aria-invalid', 'true')

    await user.type(screen.getByLabelText('品目（第 1 行）'), '開発支援')
    await user.click(screen.getByRole('button', { name: '复制第 1 行' }))
    expect(screen.getByLabelText('品目（第 2 行）')).toHaveValue('開発支援')
    await user.clear(screen.getByLabelText('品目（第 2 行）'))
    await user.type(screen.getByLabelText('品目（第 2 行）'), '保守')
    await user.click(screen.getByRole('button', { name: '添加' }))
    await user.type(screen.getByLabelText('品目（第 3 行）'), '削除予定')
    await user.click(screen.getByRole('button', { name: '删除第 3 行' }))

    await user.click(screen.getByRole('button', { name: '提交' }))
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][0].lines.map((l: { item: string }) => l.item)).toEqual([
      '開発支援',
      '保守',
    ])
  })

  it('copyMode next：把本行的值复制到下一行（copyExclude 与 id 保留），最后一行不能复制；removable false 不显示删除', async () => {
    const { onSubmit, user } = setup({
      fixedRows: true,
      defaults: [
        { item: '開発', kind: 'time', hours: '8', note: '1 日' },
        { id: 'line-2', item: '', kind: 'fixed', hours: '', note: '2 日' },
      ],
    })
    await user.type(screen.getByLabelText('件名'), '案件C')
    // rowNumbers false：没有行号列
    expect(screen.queryByRole('columnheader', { name: '#' })).toBeNull()
    expect(screen.getAllByRole('columnheader')[0]).toHaveTextContent('品目')
    expect(screen.queryByRole('button', { name: /删除第/ })).toBeNull()
    expect(screen.getByRole('button', { name: '把第 2 行复制到下一行' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: '把第 1 行复制到下一行' }))
    expect(screen.getByLabelText('品目（第 2 行）')).toHaveValue('開発')
    expect(screen.getByLabelText('時間数（第 2 行）')).toHaveValue('8')
    expect(screen.getByLabelText('備考（第 2 行）')).toHaveValue('2 日')
    await user.click(screen.getByRole('button', { name: '提交' }))
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][0].lines[1]).toEqual({
      id: 'line-2',
      item: '開発',
      kind: 'time',
      hours: '8',
      note: '2 日',
    })
  })

  it('复制的行不带 id（作为新行保存）', async () => {
    const { onSubmit, user } = setup({
      defaults: [{ id: 'line-1', item: '既存', kind: 'fixed', hours: '', note: '' }],
    })
    await user.type(screen.getByLabelText('件名'), '案件B')
    await user.click(screen.getByRole('button', { name: '复制第 1 行' }))
    await user.click(screen.getByRole('button', { name: '提交' }))
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalled())
    const lines = onSubmit.mock.calls[0][0].lines as { id?: string }[]
    expect(lines.map((l) => l.id)).toEqual(['line-1', undefined])
  })

  it('后台 fieldErrors 的 lines[1].note 显示在第 2 行的单元格下', async () => {
    const { user } = setup({
      defaults: [
        { item: 'A', kind: 'fixed', hours: '', note: '' },
        { item: 'B', kind: 'fixed', hours: '', note: '' },
      ],
      onSubmit: () => {
        throw new ApiError('输入有误', 400, 'error.validation', {
          'lines[1].note': '備考が長すぎます',
        })
      },
    })
    await user.type(screen.getByLabelText('件名'), '案件C')
    await user.click(screen.getByRole('button', { name: '提交' }))
    expect(await screen.findByText('備考が長すぎます')).toBeInTheDocument()
    expect(screen.getByLabelText('備考（第 2 行）')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('備考（第 1 行）')).toHaveAttribute('aria-invalid', 'false')
    // 显示在单元格下，不再显示在表单上方
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('卡片布局：按行显示 / 隐藏项目', async () => {
    const { user } = setup({
      layout: 'card',
      defaults: [
        { item: 'A', kind: 'time', hours: '160', note: '' },
        { item: 'B', kind: 'fixed', hours: '', note: '' },
      ],
    })
    const first = screen.getByRole('group', { name: '第 1 行' })
    const second = screen.getByRole('group', { name: '第 2 行' })
    expect(within(first).getByLabelText('時間数')).toHaveValue('160')
    expect(within(second).queryByLabelText('時間数')).not.toBeInTheDocument()
    await user.click(within(second).getByRole('button', { name: '删除第 2 行' }))
    expect(screen.queryByRole('group', { name: '第 2 行' })).not.toBeInTheDocument()
  })

  it('表格的附属行：按条件显示的组、可折叠的组（有值・有错误时展开）', async () => {
    const { user } = setup({
      groups: true,
      defaults: [
        { item: 'A', kind: 'time', hours: '160', note: '' },
        { item: 'B', kind: 'fixed', hours: '', note: '既存の備考' },
        { item: 'C', kind: 'fixed', hours: '', note: '' },
      ],
      onSubmit: () => {
        throw new ApiError('输入有误', 400, 'error.validation', {
          'lines[2].note': '備考が長すぎます',
        })
      },
    })
    // 附属行的项目不占列
    expect(screen.queryByRole('columnheader', { name: '時間数' })).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: '備考' })).not.toBeInTheDocument()

    const detail = (row: number) => screen.queryByRole('group', { name: `第 ${row} 行的详细` })
    // 第 1 行：「時間」的行显示条件组；备注为空，收起
    expect(within(detail(1)!).getByLabelText('時間数')).toHaveValue('160')
    expect(within(detail(1)!).queryByLabelText('備考')).not.toBeInTheDocument()
    // 第 2 行：备注有值，自动展开；可以收起
    expect(within(detail(2)!).getByLabelText('備考')).toHaveValue('既存の備考')
    expect(within(detail(2)!).getByText('任意')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '收起第 2 行的详细' }))
    expect(detail(2)).not.toBeInTheDocument()
    // 第 3 行：没有附属行；展开后可以输入
    expect(detail(3)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '展开第 3 行的详细' }))
    expect(within(detail(3)!).getByLabelText('備考')).toHaveValue('')
    await user.click(screen.getByRole('button', { name: '收起第 3 行的详细' }))

    // 第 3 行的备注有错误时自动展开并显示错误
    await user.type(screen.getByLabelText('件名'), '案件D')
    await user.click(screen.getByRole('button', { name: '提交' }))
    expect(await within(detail(3)!).findByText('備考が長すぎます')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '收起第 3 行的详细' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
  })

  it('可折叠的组：与新行的初始值相同的项目不算有值', () => {
    setup({
      groups: true,
      kindInMore: true,
      defaults: [
        { item: 'A', kind: 'fixed', hours: '', note: '' },
        { item: 'B', kind: 'time', hours: '', note: '' },
      ],
    })
    const detail = (row: number) => screen.queryByRole('group', { name: `第 ${row} 行的详细` })
    // 第 1 行：区分は初期値（一式）のまま → 収起（時間数の組もないので附属行なし）
    expect(detail(1)).not.toBeInTheDocument()
    // 第 2 行：区分を変えている → 展开
    expect(within(detail(2)!).getByLabelText('区分')).toBeInTheDocument()
  })

  it('卡片布局中附属行的项目按顺序显示', () => {
    setup({
      groups: true,
      layout: 'card',
      defaults: [{ item: 'A', kind: 'fixed', hours: '', note: '' }],
    })
    const first = screen.getByRole('group', { name: '第 1 行' })
    expect(within(first).getByLabelText('備考')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /详细/ })).not.toBeInTheDocument()
  })

  it('按行禁用的项目：显示该列但不可编辑，值设为 disabledValue', async () => {
    const { onSubmit, user } = setup({
      disableHours: true,
      defaults: [
        { item: 'A', kind: 'time', hours: '160', note: '' },
        { item: 'B', kind: 'fixed', hours: '99', note: '' },
      ],
    })
    expect(screen.getByLabelText('時間数（第 1 行）')).toBeEnabled()
    expect(screen.getByLabelText('時間数（第 2 行）')).toBeDisabled()
    expect(screen.getByLabelText('時間数（第 2 行）')).toHaveValue('-')
    await user.type(screen.getByLabelText('件名'), '案件E')
    await user.click(screen.getByRole('button', { name: '提交' }))
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0][0].lines.map((l: { hours: string }) => l.hours)).toEqual([
      '160',
      '-',
    ])
  })

  it('listMaxHeight：表は内部スクロール、表頭固定', () => {
    setup({ maxHeight: '300px', defaults: [newItem()] })
    const table = screen.getAllByRole('table')[0]
    const scroller = table.closest('[style]') as HTMLElement
    expect(scroller.style.maxHeight).toBe('300px')
    expect(scroller.className).toContain('overflow-auto')
    expect(within(table).getAllByRole('rowgroup')[0].className).toContain('sticky')
  })
})

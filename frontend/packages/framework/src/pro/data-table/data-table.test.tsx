import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { DataTableColumnDef } from './features'
import { DataTable } from './data-table'
import { useAuthStore } from '../../core/stores/auth'

interface Row {
  id: string
  name: string
}
const columns: DataTableColumnDef<Row>[] = [
  { accessorKey: 'name', header: '名称', meta: { title: '名称' } },
]
const rows = Array.from({ length: 25 }, (_, i) => ({ id: String(i + 1), name: `item-${i + 1}` }))

describe('DataTable', () => {
  it('无数据时显示空状态', () => {
    render(<DataTable columns={columns} data={[]} />)
    expect(screen.getByText('暂无数据')).toBeInTheDocument()
  })

  it('客户端分页：默认每页 10 条，可翻页', async () => {
    const user = userEvent.setup()
    render(<DataTable columns={columns} data={rows} />)
    const body = screen.getAllByRole('rowgroup')[1]
    expect(within(body).getAllByRole('row')).toHaveLength(10)
    expect(screen.getByText('第 1 / 3 页')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '下一页' }))
    expect(screen.getByText('item-11')).toBeInTheDocument()
    expect(screen.getByText('第 2 / 3 页')).toBeInTheDocument()
  })

  it('paginate={false}：显示全部行，不显示分页栏', () => {
    render(<DataTable columns={columns} data={rows} paginate={false} />)
    const body = screen.getAllByRole('rowgroup')[1]
    expect(within(body).getAllByRole('row')).toHaveLength(25)
    expect(screen.queryByRole('button', { name: '下一页' })).not.toBeInTheDocument()
  })

  it('maxHeight：内部滚动、表头固定', () => {
    render(<DataTable columns={columns} data={rows} paginate={false} maxHeight="200px" />)
    const table = screen.getByRole('table')
    const scroller = table.closest('[style]') as HTMLElement
    expect(scroller.style.maxHeight).toBe('200px')
    expect(scroller.className).toContain('overflow-auto')
    expect(screen.getAllByRole('rowgroup')[0].className).toContain('sticky')
  })

  it('列设置：列名优先 meta.title，其次字符串的 header（不显示列 ID）', async () => {
    const user = userEvent.setup()
    const cols: DataTableColumnDef<Row>[] = [
      { accessorKey: 'name', header: '名称' },
      { accessorKey: 'id', header: () => <span>编号</span>, meta: { title: '编号' } },
    ]
    render(<DataTable columns={cols} data={rows} />)
    await user.click(screen.getByRole('button', { name: '列设置' }))
    const items = screen.getAllByRole('menuitemcheckbox').map((e) => e.textContent)
    expect(items).toEqual(['名称', '编号'])
  })

  it('服务端分页：翻页时回调新的 page', async () => {
    const user = userEvent.setup()
    const onPaginationChange = vi.fn()
    render(
      <DataTable
        columns={columns}
        data={rows.slice(0, 10)}
        total={25}
        pagination={{ page: 1, pageSize: 10 }}
        onPaginationChange={onPaginationChange}
      />,
    )
    expect(screen.getByText('共 25 条')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '下一页' }))
    expect(onPaginationChange).toHaveBeenCalledWith({ page: 2, pageSize: 10 })
  })

  it('行选择回调选中的数据', async () => {
    const user = userEvent.setup()
    const onSelectionChange = vi.fn()
    render(
      <DataTable
        columns={columns}
        data={rows.slice(0, 3)}
        selectable
        onSelectionChange={onSelectionChange}
      />,
    )
    await user.click(screen.getAllByRole('checkbox', { name: '选择行' })[1])
    expect(onSelectionChange).toHaveBeenLastCalledWith([rows[1]])
  })
})

describe('DataTable 手机卡片模式', () => {
  const original = window.matchMedia
  beforeEach(() => {
    window.matchMedia = ((query: string) => ({
      ...original(query),
      matches: query.includes('max-width'),
    })) as typeof window.matchMedia
  })
  afterEach(() => {
    window.matchMedia = original
  })

  interface Item {
    id: string
    name: string
    email: string
    secret: string
  }
  const items: Item[] = [{ id: '1', name: '甲', email: 'a@example.com', secret: 'x' }]
  const cols: DataTableColumnDef<Item>[] = [
    { accessorKey: 'name', header: '名称', enableSorting: true },
    { accessorKey: 'email', header: '邮箱' },
    { accessorKey: 'secret', header: '内部', meta: { mobile: 'hidden' } },
    { id: 'actions', header: '操作', cell: () => <button>编辑</button> },
  ]

  it('每行一张卡片：标题、列名：值、底部操作；hidden 列不显示', () => {
    render(<DataTable columns={cols} data={items} />)
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    const card = screen.getByRole('listitem')
    expect(within(card).getByText('甲')).toBeInTheDocument()
    expect(within(card).getByText('邮箱')).toBeInTheDocument()
    expect(within(card).getByText('a@example.com')).toBeInTheDocument()
    expect(within(card).queryByText('内部')).not.toBeInTheDocument()
    expect(within(card).queryByText('名称')).not.toBeInTheDocument()
    expect(within(card).getByRole('button', { name: '编辑' })).toBeInTheDocument()
  })

  it('没有表头时用下拉框排序', async () => {
    const user = userEvent.setup()
    const onSortingChange = vi.fn()
    render(<DataTable columns={cols} data={items} sorting={[]} onSortingChange={onSortingChange} />)
    await user.selectOptions(screen.getByRole('combobox', { name: '排序' }), '名称（降序）')
    expect(onSortingChange).toHaveBeenLastCalledWith([{ id: 'name', desc: true }])
  })

  it("mobileLayout='table' 时保持表格", () => {
    render(<DataTable columns={cols} data={items} mobileLayout="table" />)
    expect(screen.getByRole('table')).toBeInTheDocument()
  })
})

describe('DataTable 列权限', () => {
  const cols: DataTableColumnDef<Row>[] = [
    { accessorKey: 'name', header: '名称' },
    {
      id: 'actions',
      header: '操作',
      meta: { permission: ['x:edit', 'audit:view'] },
      cell: () => '…',
    },
  ]
  const login = (permissions: string[]) =>
    useAuthStore
      .getState()
      .setAuth('t', { id: 'u', username: 'u', name: 'u', roles: [], permissions })

  it('没有任一权限时不显示该列', () => {
    login(['x:view'])
    render(<DataTable columns={cols} data={rows.slice(0, 1)} />)
    expect(screen.queryByRole('columnheader', { name: '操作' })).not.toBeInTheDocument()
  })

  it('拥有其中任一权限即显示', () => {
    login(['audit:view'])
    render(<DataTable columns={cols} data={rows.slice(0, 1)} />)
    expect(screen.getByRole('columnheader', { name: '操作' })).toBeInTheDocument()
  })
})

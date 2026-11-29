import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { DataTableColumnDef } from './features'
import { DataTable } from './data-table'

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

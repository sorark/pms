import type { Meta, StoryObj } from '@storybook/react-vite'
import type { DataTableColumnDef } from './features'
import { useState } from 'react'
import { StatusTag } from '../status-tag'
import { DataTable } from './data-table'
import { DataTableColumnHeader } from './data-table-column-header'

interface Order {
  id: string
  customer: string
  amount: number
  paid: boolean
}

const data: Order[] = Array.from({ length: 42 }, (_, i) => ({
  id: `SO-${1000 + i}`,
  customer: `客户 ${i + 1}`,
  amount: Math.round(((i * 37) % 100) * 12.5),
  paid: i % 3 !== 0,
}))

const columns: DataTableColumnDef<Order>[] = [
  { accessorKey: 'id', header: '订单号', meta: { title: '订单号' } },
  { accessorKey: 'customer', header: '客户', meta: { title: '客户' } },
  {
    accessorKey: 'amount',
    meta: { title: '金额' },
    header: ({ column }) => <DataTableColumnHeader column={column} title="金额" />,
    cell: ({ getValue }) => `¥${getValue<number>().toFixed(2)}`,
  },
  {
    accessorKey: 'paid',
    header: '支付',
    meta: { title: '支付' },
    cell: ({ getValue }) =>
      getValue() ? (
        <StatusTag color="success">已支付</StatusTag>
      ) : (
        <StatusTag color="warning">待支付</StatusTag>
      ),
  },
]

const meta = {
  title: 'Pro/DataTable',
  component: DataTable<Order>,
  tags: ['autodocs'],
  args: { columns, data },
} satisfies Meta<typeof DataTable<Order>>
export default meta
type Story = StoryObj<typeof meta>

/** 客户端分页 + 本地排序 */
export const ClientSide: Story = {}

export const Selectable: Story = { args: { selectable: true } }

/** 不分页：显示全部行（行数有限、需要一览的表，如一个月的每一天） */
export const NoPagination: Story = { args: { paginate: false } }

/** 行多的表：内部滚动、表头固定 */
export const MaxHeight: Story = { args: { paginate: false, maxHeight: '320px' } }

export const Loading: Story = { args: { data: [], loading: true } }

export const Empty: Story = { args: { data: [] } }

/** 服务端分页：由外部维护 page / pageSize */
export const ServerSide: Story = {
  render: (args) => {
    const [pagination, setPagination] = useState({ page: 1, pageSize: 10 })
    const { page, pageSize } = pagination
    return (
      <DataTable
        {...args}
        data={data.slice((page - 1) * pageSize, page * pageSize)}
        total={data.length}
        pagination={pagination}
        onPaginationChange={setPagination}
      />
    )
  },
}

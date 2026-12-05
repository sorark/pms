import { Link } from '@tanstack/react-router'
import { format } from 'date-fns'
import { useTranslation } from 'react-i18next'
import { DataTable, type DataTableColumnDef } from '../pro/data-table'
import { SearchForm, type SearchField } from '../pro/search-form'
import { ApprovalStatusTag } from './approval-components'
import { useApprovals, useApprovalTypes, type ApprovalListKind } from './approvals'
import type { ApprovalSearch } from './search'
import { APPROVAL_STATUSES, type ApprovalRequest } from './types'

const EMPTY: ApprovalRequest[] = []
const time = (v?: string | null) => (v ? format(new Date(v), 'yyyy-MM-dd HH:mm') : '-')

/** 申请一览（承認待ち、処理済み、自己的申请、全部共用）。点击概要打开 /approvals/:id */
export function ApprovalList({
  kind,
  search,
  onSearchChange,
}: {
  kind: ApprovalListKind
  search: ApprovalSearch
  onSearchChange: (patch: Partial<ApprovalSearch>) => void
}) {
  const { t } = useTranslation()
  const { page = 1, pageSize = 20, type, status, keyword } = search
  const { data, isFetching } = useApprovals(kind, {
    page,
    pageSize,
    type,
    status: kind === 'inbox' ? undefined : status,
    keyword,
  })
  const { data: types = [] } = useApprovalTypes()
  const f = (k: 'type' | 'summary' | 'applicant' | 'status' | 'submittedAt' | 'completedAt') =>
    t(`approval.fields.${k}`)

  const columns: DataTableColumnDef<ApprovalRequest>[] = [
    {
      accessorKey: 'summary',
      meta: { title: f('summary'), mobile: 'title' },
      header: f('summary'),
      cell: ({ row }) => (
        <Link
          // 路由由业务系统提供（框架不知道其路由类型）
          to={`/approvals/${row.original.id}` as never}
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          {row.original.summary}
        </Link>
      ),
    },
    {
      accessorKey: 'typeName',
      meta: { title: f('type') },
      header: f('type'),
    },
    ...(kind === 'mine'
      ? []
      : [
          {
            accessorKey: 'applicantName',
            meta: { title: f('applicant') },
            header: f('applicant'),
            cell: ({ row }) => row.original.applicantName ?? '-',
          } satisfies DataTableColumnDef<ApprovalRequest>,
        ]),
    {
      accessorKey: 'status',
      meta: { title: f('status'), width: 180 },
      header: f('status'),
      cell: ({ row }) => <ApprovalStatusTag request={row.original} />,
    },
    {
      accessorKey: 'submittedAt',
      meta: { title: f('submittedAt'), width: 160 },
      header: f('submittedAt'),
      cell: ({ row }) => time(row.original.submittedAt),
    },
    ...(kind === 'inbox'
      ? []
      : [
          {
            accessorKey: 'completedAt',
            meta: { title: f('completedAt'), width: 160 },
            header: f('completedAt'),
            cell: ({ row }) => time(row.original.completedAt),
          } satisfies DataTableColumnDef<ApprovalRequest>,
        ]),
  ]

  const fields: SearchField[] = [
    {
      name: 'keyword',
      label: t('approval.keyword'),
      placeholder: t('approval.keywordPlaceholder'),
    },
    {
      name: 'type',
      label: f('type'),
      type: 'select',
      options: types.map((x) => ({ value: x.type, label: x.name })),
    },
    ...(kind === 'inbox'
      ? []
      : [
          {
            name: 'status',
            label: f('status'),
            type: 'select',
            options: APPROVAL_STATUSES.map((s) => ({ value: s, label: t(`approval.status.${s}`) })),
          } satisfies SearchField,
        ]),
  ]

  return (
    <>
      <SearchForm
        fields={fields}
        values={{ keyword, type, status }}
        onSearch={(v) => onSearchChange({ ...(v as Partial<ApprovalSearch>), page: undefined })}
      />
      <DataTable
        columns={columns}
        data={data?.list ?? EMPTY}
        loading={isFetching && !data}
        total={data?.total ?? 0}
        pagination={{ page, pageSize }}
        onPaginationChange={(p) => onSearchChange({ page: p.page, pageSize: p.pageSize })}
      />
    </>
  )
}

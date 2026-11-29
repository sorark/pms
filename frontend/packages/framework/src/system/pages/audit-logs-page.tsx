import { useNavigate, useSearch } from '@tanstack/react-router'
import { format } from 'date-fns'
import { EyeIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DataTable, type DataTableColumnDef } from '../../pro/data-table'
import { PageContainer } from '../../pro/page-container'
import { SearchForm } from '../../pro/search-form'
import { StatusTag } from '../../pro/status-tag'
import { Button } from '../../ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../../ui/dialog'
import { Skeleton } from '../../ui/skeleton'
import { useAuditLogChanges, useAuditLogs } from '../api'
import { ChangeList } from '../change-history'
import type { AuditLogSearch } from '../search'
import type { AuditLog } from '../types'

const EMPTY: AuditLog[] = []

/** 操作日志页面（路由 /system/audit-logs，权限 system:audit:view） */
export function AuditLogsPage() {
  const { t } = useTranslation()
  const search = useSearch({ strict: false }) as AuditLogSearch
  const navigate = useNavigate()
  const { page = 1, pageSize = 20, keyword, success, from, to, targetType, targetId } = search
  const { data, isFetching } = useAuditLogs({
    page,
    pageSize,
    keyword,
    success: success === undefined ? undefined : success === 'true',
    from,
    to,
    targetType,
    targetId,
    sort: 'createdAt.desc',
  })
  const [viewing, setViewing] = useState<AuditLog | null>(null)

  const setSearch = (patch: Partial<AuditLogSearch>) =>
    navigate({
      to: '.',
      search: ((prev: AuditLogSearch) => ({ ...prev, ...patch })) as never,
      replace: true,
    })

  const f = (k: 'createdAt' | 'user' | 'action' | 'target' | 'ip' | 'duration') =>
    t(`system.audit.fields.${k}`)

  const columns: DataTableColumnDef<AuditLog>[] = [
    {
      accessorKey: 'createdAt',
      meta: { title: f('createdAt'), width: 170 },
      header: f('createdAt'),
      cell: ({ row }) => format(new Date(row.original.createdAt), 'yyyy-MM-dd HH:mm:ss'),
    },
    {
      accessorKey: 'username',
      meta: { title: f('user') },
      header: f('user'),
      cell: ({ row }) => row.original.username ?? '-',
    },
    {
      accessorKey: 'action',
      meta: { title: f('action') },
      header: f('action'),
      cell: ({ row }) => <code className="text-xs">{row.original.action}</code>,
    },
    {
      id: 'target',
      meta: { title: f('target') },
      header: f('target'),
      cell: ({ row }) =>
        row.original.targetType ? (
          <span className="text-xs text-muted-foreground">
            {row.original.targetType}
            {row.original.targetId && ` · ${row.original.targetId.slice(0, 8)}`}
          </span>
        ) : (
          '-'
        ),
    },
    {
      accessorKey: 'success',
      meta: { title: t('system.audit.result') },
      header: t('system.audit.result'),
      cell: ({ row }) =>
        row.original.success ? (
          <StatusTag color="success">{t('system.audit.success')}</StatusTag>
        ) : (
          <StatusTag color="error">
            {t('system.audit.failed')}
            {row.original.errorCode && ` · ${row.original.errorCode.replace(/^error\./, '')}`}
          </StatusTag>
        ),
    },
    {
      accessorKey: 'ip',
      meta: { title: f('ip') },
      header: f('ip'),
      cell: ({ row }) => row.original.ip ?? '-',
    },
    {
      accessorKey: 'durationMs',
      meta: { title: f('duration'), width: 80 },
      header: f('duration'),
      cell: ({ row }) => `${row.original.durationMs} ms`,
    },
    {
      id: 'actions',
      header: t('common.actions'),
      enableHiding: false,
      meta: { width: 60 },
      cell: ({ row }) => (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('system.audit.detail')}
          onClick={() => setViewing(row.original)}
        >
          <EyeIcon />
        </Button>
      ),
    },
  ]

  return (
    <PageContainer title={t('system.audit.title')} description={t('system.audit.description')}>
      <SearchForm
        fields={[
          {
            name: 'keyword',
            label: t('system.audit.keyword'),
            placeholder: t('system.audit.keywordPlaceholder'),
          },
          {
            name: 'success',
            label: t('system.audit.result'),
            type: 'select',
            options: [
              { value: 'true', label: t('system.audit.success') },
              { value: 'false', label: t('system.audit.failed') },
            ],
          },
          { name: 'from', label: t('system.audit.dateFrom'), type: 'date' },
          { name: 'to', label: t('system.audit.dateTo'), type: 'date' },
        ]}
        values={{ keyword, success, from, to }}
        onSearch={(v) => setSearch({ ...(v as Partial<AuditLogSearch>), page: undefined })}
      />
      <DataTable
        columns={columns}
        data={data?.list ?? EMPTY}
        loading={isFetching}
        total={data?.total ?? 0}
        pagination={{ page, pageSize }}
        onPaginationChange={(p) => setSearch({ page: p.page, pageSize: p.pageSize })}
      />
      <Dialog open={viewing !== null} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('system.audit.detailTitle')}</DialogTitle>
            <DialogDescription>
              {viewing &&
                `${viewing.username ?? '-'} · ${viewing.action} · ${format(new Date(viewing.createdAt), 'yyyy-MM-dd HH:mm:ss')}`}
            </DialogDescription>
          </DialogHeader>
          {viewing && <LogChanges logId={viewing.id} />}
        </DialogContent>
      </Dialog>
    </PageContainer>
  )
}

function LogChanges({ logId }: { logId: string }) {
  const { t } = useTranslation()
  const { data, isLoading } = useAuditLogChanges(logId)
  if (isLoading) return <Skeleton className="h-24 w-full" />
  if (!data?.length)
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        {t('system.audit.noChanges')}
      </p>
    )
  return (
    <div className="max-h-[60vh] overflow-y-auto">
      <ChangeList changes={data} />
    </div>
  )
}

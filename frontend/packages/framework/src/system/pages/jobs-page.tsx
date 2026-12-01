import { useNavigate, useSearch } from '@tanstack/react-router'
import { format } from 'date-fns'
import { useTranslation } from 'react-i18next'
import { useAccess } from '../../core/hooks/use-access'
import { DataTable, type DataTableColumnDef } from '../../pro/data-table'
import { PageContainer } from '../../pro/page-container'
import { SearchForm } from '../../pro/search-form'
import { Label } from '../../ui/label'
import { Switch } from '../../ui/switch'
import { JobActions, JobProgress, JobResult, JobStatusTag } from '../job-center'
import { useJobs } from '../jobs'
import { SYSTEM_PERMISSIONS } from '../permissions'
import type { JobSearch } from '../search'
import { JOB_STATUSES, type Job } from '../types'

const EMPTY: Job[] = []
const time = (v?: string | null) => (v ? format(new Date(v), 'yyyy-MM-dd HH:mm:ss') : '-')

/**
 * 后台任务一览（路由 /jobs，登录即可使用）：自己提交的任务；有 system:job:view 时可切换为所有人（含定时任务）。
 * 业务系统的路由：validateSearch: (s) => jobSearchSchema.parse(s)，component: JobsPage
 */
export function JobsPage() {
  const { t } = useTranslation()
  const search = useSearch({ strict: false }) as JobSearch
  const navigate = useNavigate()
  const can = useAccess()
  const canViewAll = can(SYSTEM_PERMISSIONS.jobView)
  const { page = 1, pageSize = 20, status } = search
  const all = canViewAll && search.all === 'true'
  const { data, isFetching } = useJobs({ page, pageSize, status, all, sort: 'createdAt.desc' })

  const setSearch = (patch: Partial<JobSearch>) =>
    navigate({
      to: '.',
      search: ((prev: JobSearch) => ({ ...prev, ...patch })) as never,
      replace: true,
    })

  const f = (k: 'title' | 'status' | 'result' | 'createdBy' | 'createdAt' | 'finishedAt') =>
    t(`job.fields.${k}`)

  const columns: DataTableColumnDef<Job>[] = [
    {
      accessorKey: 'title',
      meta: { title: f('title'), mobile: 'title' },
      header: f('title'),
      cell: ({ row }) => <span className="font-medium">{row.original.title}</span>,
    },
    {
      accessorKey: 'status',
      meta: { title: f('status'), width: 160 },
      header: f('status'),
      cell: ({ row }) => (
        <div className="space-y-1.5">
          <JobStatusTag job={row.original} />
          <JobProgress job={row.original} className="max-w-32" />
        </div>
      ),
    },
    {
      id: 'result',
      meta: { title: f('result') },
      header: f('result'),
      cell: ({ row }) => (
        <span className="text-sm">
          <JobResult job={row.original} />
        </span>
      ),
    },
    ...(all
      ? [
          {
            accessorKey: 'createdByName',
            meta: { title: f('createdBy') },
            header: f('createdBy'),
            cell: ({ row }) =>
              row.original.createdBy ? (
                (row.original.createdByName ?? '-')
              ) : (
                <span className="text-muted-foreground">{t('job.fields.scheduled')}</span>
              ),
          } satisfies DataTableColumnDef<Job>,
        ]
      : []),
    {
      accessorKey: 'createdAt',
      meta: { title: f('createdAt'), width: 170 },
      header: f('createdAt'),
      cell: ({ row }) => time(row.original.createdAt),
    },
    {
      accessorKey: 'finishedAt',
      meta: { title: f('finishedAt'), width: 170 },
      header: f('finishedAt'),
      cell: ({ row }) => time(row.original.finishedAt),
    },
    {
      id: 'actions',
      header: t('common.actions'),
      enableHiding: false,
      meta: { width: 90, mobile: 'actions' },
      cell: ({ row }) => <JobActions job={row.original} />,
    },
  ]

  return (
    <PageContainer
      title={t('job.page.title')}
      description={t('job.page.description')}
      extra={
        canViewAll && (
          <div className="flex items-center gap-2">
            <Switch
              id="jobs-all"
              checked={all}
              onCheckedChange={(v) => setSearch({ all: v ? 'true' : undefined, page: undefined })}
            />
            <Label htmlFor="jobs-all">{t('job.page.all')}</Label>
          </div>
        )
      }
    >
      <SearchForm
        fields={[
          {
            name: 'status',
            label: f('status'),
            type: 'select',
            options: JOB_STATUSES.map((s) => ({ value: s, label: t(`job.status.${s}`) })),
          },
        ]}
        values={{ status }}
        onSearch={(v) => setSearch({ ...(v as Partial<JobSearch>), page: undefined })}
      />
      <DataTable
        columns={columns}
        data={data?.list ?? EMPTY}
        loading={isFetching && !data}
        total={data?.total ?? 0}
        pagination={{ page, pageSize }}
        onPaginationChange={(p) => setSearch({ page: p.page, pageSize: p.pageSize })}
      />
    </PageContainer>
  )
}

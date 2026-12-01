import { useNavigate } from '@tanstack/react-router'
import { formatDistanceToNow } from 'date-fns'
import { DownloadIcon, ListChecksIcon, Loader2Icon, XIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { filesApi } from '../core/files'
import { useLocale } from '../i18n/use-locale'
import { cn } from '../lib/utils'
import { ConfirmButton } from '../pro/confirm-button'
import { StatusTag } from '../pro/status-tag'
import type { TagColor } from '../pro/status-map'
import { Button } from '../ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover'
import { useCancelJob, useRecentJobs } from './jobs'
import { isJobActive, type Job, type JobStatus } from './types'

const STATUS_COLOR: Record<JobStatus, TagColor> = {
  queued: 'default',
  running: 'primary',
  succeeded: 'success',
  failed: 'error',
  cancelled: 'default',
}

export function JobStatusTag({ job }: { job: Job }) {
  const { t } = useTranslation()
  return (
    <StatusTag color={STATUS_COLOR[job.status]}>
      {job.cancelRequested && isJobActive(job)
        ? t('job.cancelling')
        : t(`job.status.${job.status}`)}
    </StatusTag>
  )
}

/** 进度条（执行中显示） */
export function JobProgress({ job, className }: { job: Job; className?: string }) {
  const { t } = useTranslation()
  if (job.status !== 'running') return null
  return (
    <div
      role="progressbar"
      aria-label={job.title}
      aria-valuenow={job.progress}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuetext={`${job.progress}% ${t('job.status.running')}`}
      className={cn('h-1.5 w-full overflow-hidden rounded-full bg-muted', className)}
    >
      <div
        className="h-full rounded-full bg-primary transition-[width] duration-500"
        style={{ width: `${Math.max(job.progress, 3)}%` }}
      />
    </div>
  )
}

/** 结果说明 / 失败原因 / 重试中 */
export function JobResult({ job }: { job: Job }) {
  const { t } = useTranslation()
  if (job.status === 'failed')
    return <span className="text-destructive">{job.errorMessage ?? '-'}</span>
  if (job.status === 'queued' && job.attempts > 0)
    return (
      <span className="text-warning">
        {t('job.retrying', { attempt: job.attempts, max: job.maxAttempts })}
      </span>
    )
  return (
    <span className="text-muted-foreground">{job.message ?? (isJobActive(job) ? '' : '-')}</span>
  )
}

/** 下载结果文件、取消任务 */
export function JobActions({ job, size = 'icon-sm' }: { job: Job; size?: 'icon-sm' | 'icon' }) {
  const { t } = useTranslation()
  const cancel = useCancelJob()
  const file = job.resultFile
  return (
    <div className="flex items-center gap-1">
      {file && (
        <Button
          variant="ghost"
          size={size}
          aria-label={`${t('job.download')} ${file.name}`}
          title={file.name}
          onClick={() => void filesApi.download(file.id, file.name)}
        >
          <DownloadIcon />
        </Button>
      )}
      {isJobActive(job) && !job.cancelRequested && (
        <ConfirmButton
          variant="ghost"
          size={size}
          aria-label={t('job.cancel')}
          title={t('job.cancelConfirm')}
          onConfirm={() => cancel.mutateAsync(job.id)}
        >
          <XIcon />
        </ConfirmButton>
      )}
    </div>
  )
}

/**
 * 顶栏的任务中心：未结束的件数、最近的任务（进度、下载、取消）。任务结束时自动提示。
 * 「查看全部」打开 /jobs（业务系统提供路由，页面用 JobsPage）。
 */
export function JobCenter() {
  const { t } = useTranslation()
  const { dateLocale } = useLocale()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const { data } = useRecentJobs()
  const active = data?.active ?? 0
  const label = active ? t('job.centerActive', { count: active }) : t('job.center')

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} title={label} className="relative">
          {active ? <Loader2Icon className="animate-spin" /> : <ListChecksIcon />}
          {active > 0 && (
            <span
              aria-hidden
              className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-4 font-medium text-primary-foreground"
            >
              {active > 99 ? '99+' : active}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 max-w-[calc(100vw-2rem)] p-0">
        <div className="flex items-center justify-between border-b px-4 py-2.5">
          <h2 className="text-sm font-medium">{t('job.center')}</h2>
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0"
            onClick={() => {
              setOpen(false)
              void navigate({ to: '/jobs' } as never)
            }}
          >
            {t('job.viewAll')}
          </Button>
        </div>
        {data?.list.length ? (
          <ul className="max-h-[60vh] divide-y overflow-y-auto">
            {data.list.map((job) => (
              <li key={job.id} className="space-y-1.5 px-4 py-3" data-slot="job-item">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{job.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {formatDistanceToNow(new Date(job.createdAt), {
                        addSuffix: true,
                        locale: dateLocale,
                      })}
                    </div>
                  </div>
                  <JobStatusTag job={job} />
                  <JobActions job={job} />
                </div>
                <JobProgress job={job} />
                <div className="text-xs empty:hidden">
                  <JobResult job={job} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">{t('job.empty')}</p>
        )}
      </PopoverContent>
    </Popover>
  )
}

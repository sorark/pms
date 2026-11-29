import { format } from 'date-fns'
import { ArrowRightIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { StatusTag } from '../pro/status-tag'
import { Skeleton } from '../ui/skeleton'
import { useChangeHistory } from './api'
import type { AuditChange } from './types'

export interface ChangeLabels {
  /** 字段名 → 显示名，如 { name: t('customer.fields.name') } */
  fields?: Record<string, string>
  /** 把字段值转成显示文本（如枚举翻译），返回 undefined 则原样显示 */
  value?: (field: string, value: string) => string | undefined
}

const OP_COLORS = { create: 'success', update: 'primary', delete: 'error' } as const

function Value({
  field,
  value,
  labels,
}: {
  field: string
  value?: string[] | null
  labels?: ChangeLabels
}) {
  if (!value?.length) return <span className="text-muted-foreground">-</span>
  const show = (v: string) => labels?.value?.(field, v) ?? v
  return <span className="break-all">{value.map(show).join(', ')}</span>
}

/** 一次变更的字段对比 */
export function ChangeDetail({ change, labels }: { change: AuditChange; labels?: ChangeLabels }) {
  const { t } = useTranslation()
  return (
    <table className="w-full text-sm">
      <thead className="text-xs text-muted-foreground">
        <tr>
          <th className="w-1/4 py-1 text-left font-normal">{t('system.audit.fields.field')}</th>
          <th className="py-1 text-left font-normal">{t('system.audit.fields.old')}</th>
          <th className="w-6" />
          <th className="py-1 text-left font-normal">{t('system.audit.fields.new')}</th>
        </tr>
      </thead>
      <tbody>
        {change.changes.map((c) => (
          <tr key={c.field} className="border-t align-top">
            <td className="py-1 pr-2">{labels?.fields?.[c.field] ?? c.field}</td>
            <td className="py-1 pr-2">
              <Value field={c.field} value={c.old} labels={labels} />
            </td>
            <td className="py-1 text-muted-foreground">
              <ArrowRightIcon className="size-3.5" />
            </td>
            <td className="py-1">
              <Value field={c.field} value={c.new} labels={labels} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** 变更列表（时间、操作人、操作类型、字段对比） */
export function ChangeList({ changes, labels }: { changes: AuditChange[]; labels?: ChangeLabels }) {
  const { t } = useTranslation()
  return (
    <ol className="space-y-3">
      {changes.map((c) => (
        <li key={c.id} className="rounded-md border p-3">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
            <StatusTag color={OP_COLORS[c.operation]}>
              {t(`system.audit.operations.${c.operation}`)}
            </StatusTag>
            <span className="font-medium">{c.username ?? t('system.audit.system')}</span>
            <span className="text-muted-foreground">
              {format(new Date(c.createdAt), 'yyyy-MM-dd HH:mm:ss')}
            </span>
          </div>
          <ChangeDetail change={c} labels={labels} />
        </li>
      ))}
    </ol>
  )
}

/**
 * 某条数据的修改历史（需要 system:audit:view 权限）。实体需在后台标注 @Audited(entityType)。
 * @example <ChangeHistory entityType="customer" entityId={id} labels={{ fields: { name: '名称' } }} />
 */
export function ChangeHistory({
  entityType,
  entityId,
  labels,
}: {
  entityType: string
  entityId?: string
  labels?: ChangeLabels
}) {
  const { t } = useTranslation()
  const { data, isLoading } = useChangeHistory(entityType, entityId)
  if (isLoading) return <Skeleton className="h-24 w-full" />
  if (!data?.length)
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        {t('system.audit.historyEmpty')}
      </p>
    )
  return <ChangeList changes={data} labels={labels} />
}

import { format } from 'date-fns'
import { useTranslation } from 'react-i18next'

/**
 * 最后更新时间 + 更新人（后台 AuditableEntity 的 updatedAt / updatedByName），用于列表的「最后更新」列。
 * 更新人为空表示系统处理（如初始化数据）。
 * @example cell: ({ row }) => <UpdatedInfo at={row.original.updatedAt} by={row.original.updatedByName} />
 */
export function UpdatedInfo({ at, by }: { at: string; by?: string | null }) {
  const { t } = useTranslation()
  return (
    <div className="leading-tight">
      <div>{format(new Date(at), 'yyyy-MM-dd HH:mm:ss')}</div>
      <div className="text-xs text-muted-foreground">{by ?? t('common.systemOperator')}</div>
    </div>
  )
}

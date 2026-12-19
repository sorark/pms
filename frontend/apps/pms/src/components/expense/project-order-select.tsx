import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { useFormContext, useWatch } from 'react-hook-form'
import { OptionCombobox, type OptionComboboxProps } from '@sorark/raku/pro'
import { ordersApi } from '@/services/orders'

/** 1 つのプロジェクトの受注（明細で選ぶ件数なので 100 件まで） */
const useProjectOrders = (projectId: string) =>
  useQuery({
    queryKey: ['orders', 'options', 'project', projectId],
    queryFn: () => ordersApi.list({ projectId, page: 1, pageSize: 100 }),
    enabled: !!projectId,
    select: (page) => page.list.map((o) => ({ value: o.id, code: o.number, label: o.title })),
  })

/**
 * 明細の受注（任意）：同じ行で選んだプロジェクトの受注から選ぶ。プロジェクトを選ぶまでは選べず、
 * プロジェクトを変えたら選んだ受注は外す。SchemaForm の list の render で使う（field.name は「lines.0.orderId」）
 */
export function ProjectOrderSelect({
  field,
  emptyLabel,
  ...a11y
}: {
  field: { name: string; value: unknown; onChange: (value: unknown) => void; onBlur: () => void }
  emptyLabel?: string
} & Pick<OptionComboboxProps, 'id' | 'aria-describedby' | 'aria-invalid'>) {
  const { control } = useFormContext()
  const rowPath = field.name.slice(0, field.name.lastIndexOf('.'))
  const projectId =
    (useWatch({ control, name: `${rowPath}.projectId` }) as string | undefined) ?? ''
  const { data: options = [] } = useProjectOrders(projectId)
  const previous = useRef(projectId)
  const { value, onChange } = field
  useEffect(() => {
    if (previous.current === projectId) return
    previous.current = projectId
    if (value) onChange('')
  }, [projectId, value, onChange])
  return (
    <OptionCombobox
      value={(value as string) || undefined}
      onChange={(v) => onChange(v ?? '')}
      onBlur={field.onBlur}
      options={options}
      emptyLabel={emptyLabel}
      disabled={!projectId}
      {...a11y}
    />
  )
}

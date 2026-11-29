import type { ReactNode } from 'react'
import { cn } from '../lib/utils'

export interface DescriptionItem {
  label: ReactNode
  value: ReactNode
  span?: 1 | 2 | 3
}

interface DescriptionsProps {
  items: DescriptionItem[]
  columns?: 1 | 2 | 3
  className?: string
}

const COLS = { 1: 'sm:grid-cols-1', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3' }
const SPAN = { 1: '', 2: 'sm:col-span-2', 3: 'sm:col-span-3' }

/** 详情描述列表 */
export function Descriptions({ items, columns = 2, className }: DescriptionsProps) {
  return (
    <dl className={cn('grid gap-x-6 gap-y-4', COLS[columns], className)}>
      {items.map((item, i) => (
        <div key={i} className={cn('space-y-1', SPAN[item.span ?? 1])}>
          <dt className="text-sm text-muted-foreground">{item.label}</dt>
          <dd className="text-sm break-words">{item.value ?? '-'}</dd>
        </div>
      ))}
    </dl>
  )
}

import type { ReactNode } from 'react'
import { cn } from '../lib/utils'

export interface DescriptionItem {
  label: ReactNode
  value: ReactNode
  span?: 1 | 2 | 3 | 4
}

interface DescriptionsProps {
  items: DescriptionItem[]
  /** 列数。4 列在中等宽度的画面上为 2 列（大画面 4 列） */
  columns?: 1 | 2 | 3 | 4
  className?: string
}

const COLS = {
  1: 'sm:grid-cols-1',
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-3',
  4: 'sm:grid-cols-2 lg:grid-cols-4',
}
const SPAN = { 1: '', 2: 'sm:col-span-2', 3: 'sm:col-span-3', 4: 'sm:col-span-4' }
/** 4 列（中等宽度为 2 列）时的占位：中等宽度按比例换算（一半以下为 1 列） */
const SPAN4 = {
  1: '',
  2: 'lg:col-span-2',
  3: 'sm:col-span-2 lg:col-span-3',
  4: 'sm:col-span-2 lg:col-span-4',
}

/** 详情描述列表 */
export function Descriptions({ items, columns = 2, className }: DescriptionsProps) {
  return (
    <dl className={cn('grid gap-x-6 gap-y-4', COLS[columns], className)}>
      {items.map((item, i) => (
        <div
          key={i}
          className={cn(
            'space-y-1',
            (columns === 4 ? SPAN4 : SPAN)[Math.min(item.span ?? 1, columns) as 1 | 2 | 3 | 4],
          )}
        >
          <dt className="text-sm text-muted-foreground">{item.label}</dt>
          <dd className="text-sm break-words">{item.value ?? '-'}</dd>
        </div>
      ))}
    </dl>
  )
}

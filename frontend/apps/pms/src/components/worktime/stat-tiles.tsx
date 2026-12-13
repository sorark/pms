import type { ReactNode } from 'react'
import { cn } from '@sorark/raku/core'

export interface StatTile {
  label: string
  value: ReactNode
  /** 値の下の補足（申請中の日数など） */
  sub?: ReactNode
  title?: string
  testId?: string
}

/** 作業時間の合計を一目で分かるように並べる（入力画面の合計と表示画面で共通） */
export function StatTiles({
  items,
  className,
  testId,
  live,
}: {
  items: StatTile[]
  className?: string
  testId?: string
  /** 入力に合わせて変わる（読み上げに知らせる） */
  live?: boolean
}) {
  return (
    <dl
      className={cn(
        'grid grid-cols-2 gap-3 rounded-md border bg-muted/40 px-4 py-3 sm:grid-cols-4',
        className,
      )}
      data-testid={testId}
      aria-live={live ? 'polite' : undefined}
    >
      {items.map((item) => (
        <div key={item.label} title={item.title} data-testid={item.testId}>
          <dt className="text-xs text-muted-foreground">{item.label}</dt>
          <dd className="text-lg font-semibold tabular-nums">{item.value}</dd>
          {item.sub && <dd className="text-xs text-muted-foreground">{item.sub}</dd>}
        </div>
      ))}
    </dl>
  )
}

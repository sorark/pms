import { cva } from 'class-variance-authority'
import type { ReactNode } from 'react'
import { cn } from '../lib/utils'
import type { StatusMap, TagColor } from './status-map'

const tagVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
  {
    variants: {
      color: {
        default: 'border-transparent bg-muted text-muted-foreground',
        primary: 'border-primary/20 bg-primary/10 text-primary',
        success: 'border-success/20 bg-success/10 text-success',
        warning: 'border-warning/30 bg-warning/15 text-warning',
        error: 'border-destructive/20 bg-destructive/10 text-destructive',
      },
    },
    defaultVariants: { color: 'default' },
  },
)

interface StatusTagProps {
  color?: TagColor
  children: ReactNode
  dot?: boolean
  className?: string
}

export function StatusTag({ color, dot = true, children, className }: StatusTagProps) {
  return (
    <span className={cn(tagVariants({ color }), className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  )
}

/** 枚举值 → 标签，配合 StatusMap 使用 */
export function EnumTag<V extends string>({ value, map }: { value: V; map: StatusMap<V> }) {
  const item = map[value]
  if (!item) return <StatusTag>{value}</StatusTag>
  return <StatusTag color={item.color}>{item.label}</StatusTag>
}

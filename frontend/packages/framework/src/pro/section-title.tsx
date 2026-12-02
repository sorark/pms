import type { ReactNode } from 'react'
import { cn } from '../lib/utils'

interface SectionTitleProps {
  children: ReactNode
  /** 标题层级，默认 h3（页面标题为 h1） */
  as?: 'h2' | 'h3' | 'h4'
  id?: string
  className?: string
}

/** 分组标题：标题前有主题色竖线。表单分组（SchemaForm 的 section）、详细页面的各区块使用 */
export function SectionTitle({ children, as: Tag = 'h3', id, className }: SectionTitleProps) {
  return (
    <Tag
      id={id}
      className={cn(
        'flex items-center gap-2 text-sm font-semibold before:h-3.5 before:w-1 before:shrink-0 before:rounded-full before:bg-primary',
        className,
      )}
    >
      {children}
    </Tag>
  )
}

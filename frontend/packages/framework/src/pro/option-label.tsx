import type { ReactNode } from 'react'

interface OptionLabelProps {
  code?: string
  label: ReactNode
  /** code 列的最小宽度（字符数），列表中用于上下对齐，见 codeWidth() */
  codeWidth?: number
}

/** 选项的显示：有 code 时为「灰色 code + 名称」，没有时只显示 label */
export function OptionLabel({ code, label, codeWidth }: OptionLabelProps) {
  if (code === undefined) return <>{label}</>
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span
        className="shrink-0 text-muted-foreground tabular-nums"
        style={codeWidth ? { minWidth: `${codeWidth}ch` } : undefined}
      >
        {code}
      </span>{' '}
      <span className="truncate">{label}</span>
    </span>
  )
}

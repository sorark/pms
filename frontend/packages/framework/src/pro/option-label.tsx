import type { ReactNode } from 'react'

interface OptionLabelProps {
  code?: string
  label: ReactNode
  /** code 列的最小宽度（字符数），列表中用于上下对齐，见 codeWidth() */
  codeWidth?: number
  /** 名称的缩进层级（树形选项，只在列表中传） */
  level?: number
}

/** 选项的显示：有 code 时为「灰色 code + 名称」，没有时只显示 label */
export function OptionLabel({ code, label, codeWidth, level }: OptionLabelProps) {
  const indent = level ? { paddingLeft: `${level}em` } : undefined
  if (code === undefined) return indent ? <span style={indent}>{label}</span> : <>{label}</>
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span
        className="shrink-0 text-muted-foreground tabular-nums"
        style={codeWidth ? { minWidth: `${codeWidth}ch` } : undefined}
      >
        {code}
      </span>{' '}
      <span className="truncate" style={indent}>
        {label}
      </span>
    </span>
  )
}

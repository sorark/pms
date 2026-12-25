import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

/** 合并 Tailwind class，后者覆盖前者 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * 按内容自动变高的 textarea（field-sizing: content）的最小高度：至少显示 rows 行。
 * 自动变高时 rows 属性不起作用，所以用 min-height（行高 × 行数 + 上下 padding・边框）
 */
export function textareaMinHeight(rows: number): string {
  return `calc(${rows}lh + 1rem + 2px)`
}

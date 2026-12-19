/** 表单的列数：3・4 列在中等宽度的画面上为 2 列（大画面为指定的列数），手机为 1 列 */
export type FormColumns = 1 | 2 | 3 | 4
export type FormSpan = 1 | 2 | 3 | 4

const GRID: Record<FormColumns, string> = {
  1: '',
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-2 lg:grid-cols-3',
  4: 'sm:grid-cols-2 lg:grid-cols-4',
}

/** 2 列以下的占位 */
const SPAN2: Record<FormSpan, string> = { 1: '', 2: 'sm:col-span-2', 3: '', 4: '' }
/**
 * 3・4 列的占位：大画面为指定的列数；中等宽度（2 列）按比例换算（占一半以下为 1 列，超过一半为整行）
 */
const SPAN_WIDE: Record<3 | 4, Record<FormSpan, string>> = {
  3: { 1: '', 2: 'lg:col-span-2', 3: 'sm:col-span-2 lg:col-span-3', 4: '' },
  4: {
    1: '',
    2: 'lg:col-span-2',
    3: 'sm:col-span-2 lg:col-span-3',
    4: 'sm:col-span-2 lg:col-span-4',
  },
}

export function gridClass(columns: FormColumns) {
  return GRID[columns]
}

/** 占位（不超过列数）。full 为占满一行（明细行等） */
export function spanOf(columns: FormColumns, span: FormSpan | undefined, full = false): FormSpan {
  return full ? columns : (Math.min(span ?? 1, columns) as FormSpan)
}

export function spanClass(columns: FormColumns, span: FormSpan | undefined, full = false) {
  const n = spanOf(columns, span, full)
  if (columns === 1) return ''
  if (columns === 2) return SPAN2[n]
  return SPAN_WIDE[columns][n]
}

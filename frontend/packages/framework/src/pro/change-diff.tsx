import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '../lib/utils'

export interface ChangeDiffField<T> {
  /** 字段名（before / after 中的 key） */
  name: keyof T & string
  label: ReactNode
  /** 显示值（默认原样显示，空值为 -） */
  render?: (value: T[keyof T], record: Partial<T>) => ReactNode
  /** 判断是否有变化（默认比较字符串） */
  equals?: (before: unknown, after: unknown) => boolean
}

interface ChangeDiffProps<T> {
  fields: ChangeDiffField<T>[]
  /** 变更前（如申请时的当前值）；为空时只显示变更后 */
  before?: Partial<T> | null
  after: Partial<T>
  /** 只显示有变化的字段 */
  changedOnly?: boolean
  className?: string
}

const text = (v: unknown) => (v === null || v === undefined || v === '' ? null : String(v))
const defaultEquals = (a: unknown, b: unknown) => text(a) === text(b)

/**
 * 变更前后对比表：有变化的行高亮。用于承认画面显示申请内容等。
 * 手机上每个字段上下排列「变更前 → 变更后」。
 */
export function ChangeDiff<T>({
  fields,
  before,
  after,
  changedOnly,
  className,
}: ChangeDiffProps<T>) {
  const { t } = useTranslation()
  const show = (f: ChangeDiffField<T>, record?: Partial<T> | null) => {
    if (!record) return '-'
    const value = record[f.name] as T[keyof T]
    if (f.render) return f.render(value, record)
    return text(value) ?? '-'
  }
  const rows = fields
    .map((f) => ({
      field: f,
      changed: !!before && !(f.equals ?? defaultEquals)(before[f.name], after[f.name]),
    }))
    .filter((r) => !changedOnly || !before || r.changed)
  return (
    <div className={cn('overflow-hidden rounded-md border text-sm', className)}>
      <div className="hidden grid-cols-[minmax(8rem,1fr)_2fr_2fr] bg-muted/50 font-medium text-muted-foreground md:grid">
        <div className="px-3 py-2">{t('changeDiff.field')}</div>
        {before !== undefined && <div className="px-3 py-2">{t('changeDiff.before')}</div>}
        <div className="px-3 py-2">{t('changeDiff.after')}</div>
      </div>
      <ul className="divide-y">
        {rows.map(({ field, changed }) => (
          <li
            key={field.name}
            data-changed={changed || undefined}
            className={cn(
              'grid gap-1 px-3 py-2 md:grid-cols-[minmax(8rem,1fr)_2fr_2fr] md:gap-0 md:px-0 md:py-0',
              changed && 'bg-warning/10',
            )}
          >
            <div className="text-muted-foreground md:px-3 md:py-2">{field.label}</div>
            {before !== undefined && (
              <div className={cn('md:px-3 md:py-2', changed && 'text-muted-foreground')}>
                <span className="mr-1 text-xs text-muted-foreground md:hidden">
                  {t('changeDiff.before')}:
                </span>
                <span className={cn(changed && 'line-through md:no-underline')}>
                  {show(field, before)}
                </span>
              </div>
            )}
            <div className={cn('md:px-3 md:py-2', changed && 'font-medium')}>
              <span className="mr-1 text-xs font-normal text-muted-foreground md:hidden">
                {t('changeDiff.after')}:
              </span>
              {show(field, after)}
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

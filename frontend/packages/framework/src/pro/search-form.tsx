import { RotateCcwIcon, SearchIcon } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import { cn } from '../lib/utils'
import { DatePicker } from './date-picker'
import type { Option } from './schema-form/types'

export interface SearchField {
  name: string
  label: string
  type?: 'input' | 'select' | 'date'
  placeholder?: string
  options?: Option[]
}

type Values = Record<string, string | undefined>

interface SearchFormProps {
  fields: SearchField[]
  /** 当前筛选值（通常来自 URL search params） */
  values?: Values
  onSearch: (values: Values) => void
  onReset?: () => void
  className?: string
}

const ALL = '__all'

/** 列表页筛选栏。值由外部控制，推荐与路由 search params 双向绑定 */
export function SearchForm({ fields, values = {}, onSearch, onReset, className }: SearchFormProps) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<Values>(values)
  // 外部值（如 URL）变化时重置草稿：渲染期比较，避免 effect 里 setState
  const valuesKey = JSON.stringify(values)
  const [syncedKey, setSyncedKey] = useState(valuesKey)
  if (syncedKey !== valuesKey) {
    setSyncedKey(valuesKey)
    setDraft(values)
  }

  const set = (name: string, v?: string) => setDraft((d) => ({ ...d, [name]: v || undefined }))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    onSearch(draft)
  }

  const reset = () => {
    const empty = Object.fromEntries(fields.map((f) => [f.name, undefined]))
    setDraft(empty)
    if (onReset) onReset()
    else onSearch(empty)
  }

  return (
    <form
      role="search"
      onSubmit={submit}
      className={cn('flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4', className)}
    >
      {fields.map((f) => (
        <label key={f.name} className="grid w-full gap-1.5 text-sm sm:w-52">
          <span className="text-muted-foreground">{f.label}</span>
          {f.type === 'select' ? (
            <Select
              value={draft[f.name] ?? ALL}
              onValueChange={(v) => set(f.name, v === ALL ? undefined : v)}
            >
              <SelectTrigger className="w-full" aria-label={f.label}>
                <SelectValue placeholder={f.placeholder ?? t('common.all')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>{t('common.all')}</SelectItem>
                {f.options?.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : f.type === 'date' ? (
            <DatePicker
              value={draft[f.name]}
              onChange={(v) => set(f.name, v)}
              placeholder={f.placeholder}
            />
          ) : (
            <Input
              value={draft[f.name] ?? ''}
              placeholder={f.placeholder ?? t('common.pleaseInput', { label: f.label })}
              onChange={(e) => set(f.name, e.target.value)}
            />
          )}
        </label>
      ))}
      <div className="flex gap-2">
        <Button type="submit">
          <SearchIcon />
          {t('common.search')}
        </Button>
        <Button type="button" variant="outline" onClick={reset}>
          <RotateCcwIcon />
          {t('common.reset')}
        </Button>
      </div>
    </form>
  )
}

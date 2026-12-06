import { Loader2Icon, SparklesIcon } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { aiApi, useAiSettings } from '../core/ai'
import { cn } from '../lib/utils'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { aiSearchFieldsOf } from './ai-search-fields'
import type { SearchField } from './search-form'

type Values = Record<string, string | undefined>

interface Props {
  fields: SearchField[]
  /** 列表的说明（如「客户」），帮助 AI 理解 */
  context?: string
  /** 读取到的条件（其他项目清空）；由 SearchForm 设定并执行查询 */
  onApply: (values: Values) => void
  className?: string
}

/** 「AI 筛选」：用一句话描述要找的数据，AI 读取为筛选条件后查询。后台未启用 AI 或没有权限时不显示 */
export function AiSearchBar(props: Props) {
  return useAiSettings().search ? <AiSearch {...props} /> : null
}

function AiSearch({ fields, context, onApply, className }: Props) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState<string>()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const q = text.trim()
    if (!q || loading) return
    const aiFields = aiSearchFieldsOf(fields)
    setLoading(true)
    setMessage(undefined)
    try {
      const { values } = await aiApi.search({ fields: aiFields, text: q, context })
      const applied = aiFields.filter((f) => values[f.name] !== undefined && values[f.name] !== '')
      if (!applied.length) {
        setMessage(t('ai.search.nothing'))
        return
      }
      const next: Values = Object.fromEntries(fields.map((f) => [f.name, undefined]))
      for (const f of applied) next[f.name] = String(values[f.name])
      onApply(next)
      const conditions = applied.map((f) => {
        const v = next[f.name]!
        const shown = f.options?.find((o) => o.value === v)?.label ?? v
        return t('ai.search.condition', { label: f.label ?? f.name, value: shown })
      })
      setMessage(t('ai.search.applied', { conditions: conditions.join(t('ai.separator')) }))
    } catch {
      // 错误已由请求层提示
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className={cn('grid gap-1', className)}>
      <form role="search" onSubmit={submit} className="flex gap-2">
        <div className="relative flex-1">
          <SparklesIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-primary" />
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t('ai.search.placeholder')}
            aria-label={t('ai.search.label')}
            maxLength={500}
            className="pl-8"
          />
        </div>
        <Button type="submit" variant="outline" disabled={!text.trim() || loading}>
          {loading ? <Loader2Icon className="animate-spin" /> : <SparklesIcon />}
          {t('ai.search.button')}
        </Button>
      </form>
      {message && (
        <p role="status" className="text-xs text-muted-foreground">
          {message}
        </p>
      )}
    </div>
  )
}

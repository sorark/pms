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

/**
 * 业务系统定义的条件式：检索项目表达不了的条件（如「入社 1 年以上」），AI 写成条件式，
 * 存在筛选值 name 中（说明文字存在 labelName 中，显示为可删除的标签），由业务系统的一览接口检查并执行
 */
export interface AiSearchExpression {
  /** 给 AI 的条件式写法（可用的项目等）；未取得时为空（不让 AI 写条件式） */
  description?: string
  /** 条件式存放的筛选值名，如 aiWhere */
  name: string
  /** 条件式的说明文字存放的筛选值名，如 aiLabel */
  labelName: string
}

interface Props {
  fields: SearchField[]
  /** 列表的说明（如「客户」），帮助 AI 理解 */
  context?: string
  /** 输入框的提示（如「例：停止中の取引先」）；默认为通用的提示 */
  placeholder?: string
  expression?: AiSearchExpression
  /** 读取到的条件（其他项目清空）；由 SearchForm 设定并执行查询 */
  onApply: (values: Values) => void
  className?: string
}

/** 「AI 筛选」：用一句话描述要找的数据，AI 读取为筛选条件后查询。后台未启用 AI 或没有权限时不显示 */
export function AiSearchBar(props: Props) {
  return useAiSettings().search ? <AiSearch {...props} /> : null
}

function AiSearch({ fields, context, placeholder, expression, onApply, className }: Props) {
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
      const res = await aiApi.search({
        fields: aiFields,
        text: q,
        context,
        expression: expression?.description || undefined,
      })
      const { values } = res
      const applied = aiFields.filter((f) => values[f.name] !== undefined && values[f.name] !== '')
      const exp = expression?.description ? res.expression : undefined
      const unmatched = res.unmatched ? t('ai.search.unmatched', { text: res.unmatched }) : ''
      if (!applied.length && !exp) {
        setMessage(unmatched || t('ai.search.nothing'))
        return
      }
      // 其他条件（含之前的条件式）清空
      const next: Values = Object.fromEntries(fields.map((f) => [f.name, undefined]))
      if (expression) {
        next[expression.name] = exp?.value
        next[expression.labelName] = exp?.label
      }
      for (const f of applied) next[f.name] = String(values[f.name])
      onApply(next)
      const conditions = applied.map((f) => {
        const v = next[f.name]!
        const shown = f.options?.find((o) => o.value === v)?.label ?? v
        return t('ai.search.condition', { label: f.label ?? f.name, value: shown })
      })
      if (exp)
        conditions.push(
          t('ai.search.condition', { label: t('ai.search.expression'), value: exp.label }),
        )
      setMessage(
        [t('ai.search.applied', { conditions: conditions.join(t('ai.separator')) }), unmatched]
          .filter(Boolean)
          .join(' '),
      )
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
            placeholder={placeholder ?? t('ai.search.placeholder')}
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

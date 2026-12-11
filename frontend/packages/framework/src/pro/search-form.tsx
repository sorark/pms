import { QueryClientContext } from '@tanstack/react-query'
import { RotateCcwIcon, SearchIcon, SlidersHorizontalIcon, SparklesIcon, XIcon } from 'lucide-react'
import { useContext, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '../ui/sheet'
import { useIsMobile } from '../core/hooks/use-media-query'
import { cn } from '../lib/utils'
import { DatePicker } from './date-picker'
import { OptionSelect } from './option-select'
import { OptionCombobox } from './option-combobox'
import type { Option, RemoteOptions } from './schema-form/types'
import { AiSearchBar, type AiSearchExpression } from './ai-search'

export interface SearchField {
  name: string
  label: string
  type?: 'input' | 'select' | 'combobox' | 'date'
  placeholder?: string
  options?: Option[]
  /** combobox 类型：远程搜索选项 */
  remote?: RemoteOptions
}

type Values = Record<string, string | undefined>

/** 比较筛选条件用：去掉空值、按名称排序 */
const conditionKey = (v: Values) =>
  JSON.stringify(
    Object.entries(v)
      .filter(([, x]) => x !== undefined && x !== '')
      .sort(([a], [b]) => a.localeCompare(b)),
  )

interface SearchFormProps {
  fields: SearchField[]
  /** 当前筛选值（通常来自 URL search params） */
  values?: Values
  onSearch: (values: Values) => void
  onReset?: () => void
  className?: string
  /**
   * 「AI 筛选」：用一句话（如「停用的重点客户」）设定筛选条件并查询（后台未启用 AI 或没有权限
   * system:ai:use 时不显示）。context 为列表的说明（如「客户」），placeholder 为输入框的提示（各画面的例句）。
   * expression：检索项目表达不了的条件由 AI 写成业务系统的条件式，设定后在检索栏下显示为可删除的标签
   * （条件式与说明文字作为筛选值 name / labelName 传给 onSearch，由业务系统的一览接口检查并执行）
   */
  aiSearch?: boolean | { context?: string; placeholder?: string; expression?: AiSearchExpression }
}

/**
 * 列表页筛选栏。值由外部控制，推荐与路由 search params 双向绑定。
 * 手机上只显示第一个文本框和「筛选」按钮，其他条件放在从底部弹出的面板中。
 */
export function SearchForm({
  fields,
  values = {},
  onSearch,
  onReset,
  className,
  aiSearch,
}: SearchFormProps) {
  const { t } = useTranslation()
  // 没有 QueryClientProvider 时（单独使用控件）不处理缓存
  const queryClient = useContext(QueryClientContext)
  const mobile = useIsMobile()
  const [sheetOpen, setSheetOpen] = useState(false)
  const [draft, setDraft] = useState<Values>(values)
  // 外部值（如 URL）变化时重置草稿：渲染期比较，避免 effect 里 setState
  const valuesKey = JSON.stringify(values)
  const [syncedKey, setSyncedKey] = useState(valuesKey)
  if (syncedKey !== valuesKey) {
    setSyncedKey(valuesKey)
    setDraft(values)
  }

  /**
   * 点「查询」总是取最新数据：条件不变时 URL 与 queryKey 都不变，缓存未过期（staleTime）时不会发请求，
   * 看起来像没有反应。所以先让缓存失效：条件相同时立即重新取得画面上的数据，
   * 条件变化时只标记为过期（切换到的条件即使有缓存也重新取得，不重复取得旧条件的数据）
   */
  const search = (next: Values) => {
    const same = conditionKey(next) === conditionKey(values)
    void queryClient?.invalidateQueries({ refetchType: same ? 'active' : 'none' })
    onSearch(next)
  }

  const set = (name: string, v?: string) => setDraft((d) => ({ ...d, [name]: v || undefined }))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSheetOpen(false)
    search(draft)
  }

  const aiOptions = typeof aiSearch === 'object' ? aiSearch : undefined
  const expression = aiOptions?.expression

  const reset = () => {
    const empty: Values = Object.fromEntries(fields.map((f) => [f.name, undefined]))
    if (expression) {
      empty[expression.name] = undefined
      empty[expression.labelName] = undefined
    }
    setDraft(empty)
    setSheetOpen(false)
    if (onReset) onReset()
    else search(empty)
  }

  const ai = aiSearch ? (
    <AiSearchBar
      fields={fields}
      context={aiOptions?.context}
      placeholder={aiOptions?.placeholder}
      expression={expression}
      onApply={(v) => {
        setDraft(v)
        search(v)
      }}
    />
  ) : null

  // 条件式的标签：URL 中有条件式时显示（AI 未启用时也显示，可以删除）
  const expressionValue = expression ? values[expression.name] : undefined
  const chip =
    expression && expressionValue ? (
      <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="ai-expression">
        <span
          className="inline-flex max-w-full items-center gap-1.5 rounded-full border bg-muted py-0.5 pr-1 pl-2.5"
          title={expressionValue}
        >
          <SparklesIcon className="size-3.5 shrink-0 text-primary" />
          <span className="truncate">
            {t('ai.search.condition', {
              label: t('ai.search.expression'),
              value: values[expression.labelName] || expressionValue,
            })}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="size-6 rounded-full"
            aria-label={t('ai.search.removeExpression')}
            onClick={() =>
              search({ ...values, [expression.name]: undefined, [expression.labelName]: undefined })
            }
          >
            <XIcon />
          </Button>
        </span>
      </div>
    ) : null

  const renderField = (f: SearchField) => (
    <label
      key={f.name}
      className={cn(
        'grid w-full gap-1.5 text-sm',
        // 文字输入（关键字）占 2 列宽，使列出搜索对象的提示文字能完整显示
        !f.type || f.type === 'input' ? 'sm:w-[26.75rem]' : 'sm:w-52',
      )}
    >
      <span className="text-muted-foreground">{f.label}</span>
      {f.type === 'select' ? (
        <OptionSelect
          aria-label={f.label}
          value={draft[f.name]}
          onChange={(v) => set(f.name, v)}
          options={f.options ?? []}
          emptyLabel={t('common.all')}
        />
      ) : f.type === 'combobox' ? (
        <OptionCombobox
          aria-label={f.label}
          value={draft[f.name]}
          onChange={(v) => set(f.name, v)}
          options={f.options}
          remote={f.remote}
          emptyLabel={t('common.all')}
        />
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
  )

  const buttons = (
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
  )

  if (mobile) {
    // 第一个文本框常驻，其余条件进底部面板
    const primary = fields.find((f) => !f.type || f.type === 'input')
    const rest = fields.filter((f) => f !== primary)
    const active = rest.filter((f) => values[f.name]).length
    return (
      <>
        {ai && <div className="mb-2">{ai}</div>}
        <form role="search" onSubmit={submit} className={cn('flex gap-2', className)}>
          {primary && (
            <Input
              type="search"
              enterKeyHint="search"
              aria-label={primary.label}
              className="flex-1"
              value={draft[primary.name] ?? ''}
              placeholder={primary.placeholder ?? t('common.pleaseInput', { label: primary.label })}
              onChange={(e) => set(primary.name, e.target.value)}
            />
          )}
          {primary && (
            <Button type="submit" size="icon" aria-label={t('common.search')}>
              <SearchIcon />
            </Button>
          )}
          {rest.length > 0 && (
            <Button
              type="button"
              variant="outline"
              className={cn(!primary && 'flex-1')}
              onClick={() => setSheetOpen(true)}
            >
              <SlidersHorizontalIcon />
              {t('common.filter')}
              {active > 0 && (
                <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground">
                  {active}
                </span>
              )}
            </Button>
          )}
        </form>
        {chip && <div className="mt-2">{chip}</div>}
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent
            side="bottom"
            className="max-h-[85dvh] overflow-y-auto rounded-t-xl"
            // 不自动聚焦，避免一打开就弹出键盘
            onOpenAutoFocus={(e) => e.preventDefault()}
          >
            <SheetHeader>
              <SheetTitle>{t('common.filter')}</SheetTitle>
              <SheetDescription className="sr-only">{t('common.filter')}</SheetDescription>
            </SheetHeader>
            <form
              onSubmit={submit}
              className="grid gap-4 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
            >
              {rest.map(renderField)}
              <div className="grid grid-cols-2 gap-2 [&>*]:contents">{buttons}</div>
            </form>
          </SheetContent>
        </Sheet>
      </>
    )
  }

  const form = (
    <form
      role="search"
      onSubmit={submit}
      className={cn(
        'flex flex-wrap items-end gap-3',
        !ai && !chip && 'rounded-lg border bg-card p-4',
        !ai && !chip && className,
      )}
    >
      {fields.map(renderField)}
      {buttons}
    </form>
  )
  if (!ai && !chip) return form
  return (
    <div className={cn('grid gap-3 rounded-lg border bg-card p-4', className)}>
      {ai}
      {form}
      {chip}
    </div>
  )
}

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckIcon, ChevronDownIcon, Loader2Icon, SearchIcon } from 'lucide-react'
import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useDebounce } from '../core/hooks/use-debounce'
import { cn } from '../lib/utils'
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover'
import { OptionLabel } from './option-label'
import { codeWidth, matchOption } from './option-match'
import type { Option, RemoteOptions } from './schema-form/types'

export interface OptionComboboxProps {
  value?: string
  /** 选中「空」选项时为 undefined */
  onChange: (value?: string) => void
  /** 选项（在前端筛选）。label 不是纯文本（如带图标）时，用 keywords 提供可搜索的文字 */
  options?: Option[]
  /** 远程搜索：输入关键字后由后台查询选项，用于数据量大、不便一次取全的场合。设置后忽略 options 与 filter */
  remote?: RemoteOptions
  placeholder?: string
  /** 设置后在最前面增加一个空值选项（如「全部」） */
  emptyLabel?: string
  /** 搜索框占位文字 */
  searchPlaceholder?: string
  /**
   * 最多显示多少个匹配项（默认 100），超出时提示继续输入关键字。
   * 选项上千时避免一次渲染过多 DOM。
   */
  maxVisible?: number
  /** 自定义匹配规则。默认：忽略大小写、全角半角，匹配 value、label 文字和 keywords */
  filter?: (option: Option, keyword: string) => boolean
  disabled?: boolean
  className?: string
  onBlur?: () => void
  id?: string
  'aria-label'?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean
}

const NO_OPTIONS: Option[] = []

/** 与控件关联的 <label for=id> 的文字（表单中由 FormControl 传入 id） */
function labelOf(id: string | undefined): string | undefined {
  if (!id) return undefined
  const label = [...document.querySelectorAll('label')].find((l) => l.htmlFor === id)
  return label?.textContent?.trim() || undefined
}

/** 空值选项在列表中的内部标识 */
const EMPTY = Symbol('empty')
type Item = {
  key: string
  value: string | typeof EMPTY
  code?: string
  label: ReactNode
  disabled?: boolean
  level?: number
}

/**
 * 可输入关键字搜索的单选下拉框，用于选项较多（几十到上千条）的场合，如按编码或名称选人员、部门。
 * 用法与 OptionSelect 相同：value 是提交的值，label 只用于显示；有编码时设 code，显示为「灰色 code + 名称」。
 */
export function OptionCombobox({ remote, options, ...props }: OptionComboboxProps) {
  // 远程搜索依赖 React Query；本地选项时不需要 QueryClientProvider
  return remote ? (
    <RemoteCombobox {...props} remote={remote} />
  ) : (
    <LocalCombobox {...props} options={options ?? NO_OPTIONS} />
  )
}

type BaseProps = Omit<OptionComboboxProps, 'options' | 'remote'>

function LocalCombobox({ options, ...props }: BaseProps & { options: Option[] }) {
  const [open, setOpen] = useState(false)
  const [keyword, setKeyword] = useState('')
  return (
    <ComboboxView
      {...props}
      options={options}
      filterLocally
      selected={options.find((o) => o.value === props.value)}
      open={open}
      onOpenChange={setOpen}
      keyword={keyword}
      onKeywordChange={setKeyword}
    />
  )
}

function RemoteCombobox({ remote, ...props }: BaseProps & { remote: RemoteOptions }) {
  const { value } = props
  const [open, setOpen] = useState(false)
  const [keyword, setKeyword] = useState('')
  // 最后一次选中的选项：搜索结果变化后仍能显示它的 label
  const [picked, setPicked] = useState<Option>()

  // 输入停止后再查询，结果按关键字缓存
  const debounced = useDebounce(keyword.trim(), remote.debounce ?? 300)
  const search = useQuery({
    queryKey: [...remote.queryKey, 'search', debounced],
    queryFn: ({ signal }) => remote.search(debounced, signal),
    enabled: open,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  })
  const options = search.data ?? NO_OPTIONS

  const known =
    options.find((o) => o.value === value) ?? (picked?.value === value ? picked : undefined)
  // 当前值不在已知选项中（如编辑表单回显、URL 中的筛选条件）时按值取 label
  const resolved = useQuery({
    queryKey: [...remote.queryKey, 'resolve', value],
    queryFn: ({ signal }) => remote.resolve!(value!, signal).then((o) => o ?? null),
    enabled: !!remote.resolve && value !== undefined && !known,
    staleTime: 5 * 60_000,
  })

  return (
    <ComboboxView
      {...props}
      options={options}
      filterLocally={false}
      selected={known ?? resolved.data ?? undefined}
      resolving={resolved.isFetching}
      searching={search.isFetching || debounced !== keyword.trim()}
      failed={search.isError}
      onPick={setPicked}
      open={open}
      onOpenChange={setOpen}
      keyword={keyword}
      onKeywordChange={setKeyword}
    />
  )
}

interface ViewProps extends BaseProps {
  options: Option[]
  /** true：按 filter 在前端筛选；false：options 已由后台筛选 */
  filterLocally: boolean
  selected?: Option
  resolving?: boolean
  searching?: boolean
  failed?: boolean
  onPick?: (option: Option) => void
  open: boolean
  onOpenChange: (open: boolean) => void
  keyword: string
  onKeywordChange: (keyword: string) => void
}

function ComboboxView({
  value,
  onChange,
  options,
  filterLocally,
  selected,
  resolving,
  searching,
  failed,
  onPick,
  open,
  onOpenChange,
  keyword,
  onKeywordChange,
  placeholder,
  emptyLabel,
  searchPlaceholder,
  maxVisible = 100,
  filter = matchOption,
  disabled,
  className,
  onBlur,
  ...a11y
}: ViewProps) {
  const { t } = useTranslation()
  const listId = useId()
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLUListElement>(null)
  // 弹出列表的名称（读屏用）：aria-label，或表单中关联的 <label> 的文字
  const [fieldLabel, setFieldLabel] = useState<string>()

  const { items, truncated, width } = useMemo(() => {
    const matched = keyword && filterLocally ? options.filter((o) => filter(o, keyword)) : options
    const list: Item[] = matched.slice(0, maxVisible).map((o) => ({
      key: o.value,
      value: o.value,
      code: o.code,
      label: o.label,
      disabled: o.disabled,
      // 筛选中层级不连续，不缩进
      level: keyword ? undefined : o.level,
    }))
    if (emptyLabel !== undefined && !keyword) {
      list.unshift({ key: '__empty', value: EMPTY, label: emptyLabel })
    }
    return { items: list, truncated: matched.length > maxVisible, width: codeWidth(list) }
  }, [options, filterLocally, keyword, filter, maxVisible, emptyLabel])

  const setOpenState = (next: boolean) => {
    onOpenChange(next)
    if (!next) onKeywordChange('')
    else {
      setFieldLabel(a11y['aria-label'] ?? labelOf(a11y.id))
      // 关闭时已清空关键字，items 即完整列表；打开时定位到当前选中项
      const index = Math.max(
        0,
        items.findIndex((i) => (value === undefined ? i.value === EMPTY : i.value === value)),
      )
      setActive(index)
      requestAnimationFrame(() => scrollTo(index))
    }
  }

  const scrollTo = (index: number) => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${index}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }

  const move = (from: number, step: 1 | -1) => {
    for (let i = from + step; i >= 0 && i < items.length; i += step) {
      if (!items[i].disabled) {
        setActive(i)
        scrollTo(i)
        return
      }
    }
  }

  const choose = (item: Item | undefined) => {
    if (!item || item.disabled) return
    if (item.value !== EMPTY) onPick?.({ value: item.value, code: item.code, label: item.label })
    onChange(item.value === EMPTY ? undefined : item.value)
    setOpenState(false)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        move(active, 1)
        break
      case 'ArrowUp':
        e.preventDefault()
        move(active, -1)
        break
      case 'Home':
        e.preventDefault()
        move(-1, 1)
        break
      case 'End':
        e.preventDefault()
        move(items.length, -1)
        break
      case 'Enter':
        // 输入法确认候选词时不选择
        if (e.nativeEvent.isComposing) return
        e.preventDefault()
        // 远程搜索尚未返回时，列表还是上一个关键字的结果，不选择
        if (searching) return
        choose(items[active])
        break
    }
  }

  const display = selected ? (
    <OptionLabel code={selected.code} label={selected.label} />
  ) : value === undefined ? (
    emptyLabel
  ) : resolving ? (
    t('combobox.loading')
  ) : (
    // 取不到 label 时直接显示值
    value
  )

  return (
    // modal：在 Dialog 中使用时列表也能用滚轮滚动
    <Popover open={open} onOpenChange={setOpenState} modal>
      <PopoverTrigger asChild>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-haspopup="listbox"
          disabled={disabled}
          onBlur={() => {
            if (!open) onBlur?.()
          }}
          className={cn(
            'flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 py-2 text-sm whitespace-nowrap shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:bg-input/30 dark:hover:bg-input/50 dark:aria-invalid:ring-destructive/40',
            className,
          )}
          {...a11y}
        >
          <span className={cn('min-w-0 truncate', display === undefined && 'text-placeholder')}>
            {display ?? placeholder ?? t('common.pleaseSelect')}
          </span>
          <ChevronDownIcon className="size-4 shrink-0 opacity-50" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        // 列表按内容加宽（不窄于框，最宽 24rem）
        className="w-max max-w-[min(24rem,calc(100vw-2rem))] min-w-[max(12rem,var(--radix-popover-trigger-width))] p-0"
        onCloseAutoFocus={() => onBlur?.()}
      >
        <div className="flex items-center gap-2 border-b px-3">
          {searching ? (
            <Loader2Icon className="size-4 shrink-0 animate-spin opacity-50" aria-hidden />
          ) : (
            <SearchIcon className="size-4 shrink-0 opacity-50" aria-hidden />
          )}
          <input
            role="combobox"
            aria-expanded
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={items[active] ? `${listId}-${active}` : undefined}
            aria-label={searchPlaceholder ?? t('combobox.searchPlaceholder')}
            placeholder={searchPlaceholder ?? t('combobox.searchPlaceholder')}
            className="h-9 w-full bg-transparent py-2 text-sm outline-none placeholder:text-placeholder"
            value={keyword}
            onChange={(e) => {
              onKeywordChange(e.target.value)
              setActive(0)
              if (listRef.current) listRef.current.scrollTop = 0
            }}
            onKeyDown={onKeyDown}
          />
        </div>
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={fieldLabel}
          aria-busy={searching || undefined}
          className="max-h-72 overflow-y-auto p-1"
        >
          {items.map((item, index) => {
            const isSelected = item.value === EMPTY ? value === undefined : item.value === value
            return (
              <li
                key={item.key}
                id={`${listId}-${index}`}
                data-index={index}
                role="option"
                aria-selected={isSelected}
                aria-disabled={item.disabled || undefined}
                data-active={index === active || undefined}
                className={cn(
                  'relative flex cursor-default items-center gap-2 rounded-sm py-1.5 pr-8 pl-2 text-sm select-none data-[active]:bg-accent data-[active]:text-accent-foreground',
                  item.disabled && 'pointer-events-none opacity-50',
                )}
                onMouseMove={() => index !== active && setActive(index)}
                // 不让点击夺走搜索框的焦点
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(item)}
              >
                <span className="min-w-0 truncate">
                  <OptionLabel
                    code={item.code}
                    label={item.label}
                    codeWidth={width}
                    level={item.level}
                  />
                </span>
                {isSelected && <CheckIcon className="absolute right-2 size-4" aria-hidden />}
              </li>
            )
          })}
        </ul>
        {items.length === 0 && (
          <p className="px-3 pb-4 text-center text-sm text-muted-foreground" role="status">
            {searching
              ? t('combobox.loading')
              : failed
                ? t('combobox.loadFailed')
                : t('combobox.empty')}
          </p>
        )}
        {truncated && (
          <p className="border-t px-3 py-2 text-xs text-muted-foreground">
            {t('combobox.truncated', { count: maxVisible })}
          </p>
        )}
      </PopoverContent>
    </Popover>
  )
}

/**
 * 远程选项的显示（如确认画面）：先从下拉框的搜索缓存中找，找不到时用 resolve 按值取，都取不到显示值本身。
 */
export function RemoteOptionLabel({ remote, value }: { remote: RemoteOptions; value: string }) {
  const queryClient = useQueryClient()
  const cached = queryClient
    .getQueriesData<Option[]>({ queryKey: [...remote.queryKey, 'search'] })
    .flatMap(([, data]) => data ?? [])
    .find((o) => o.value === value)
  const resolved = useQuery({
    queryKey: [...remote.queryKey, 'resolve', value],
    queryFn: ({ signal }) => remote.resolve!(value, signal).then((o) => o ?? null),
    enabled: !!remote.resolve && !cached,
    staleTime: 5 * 60_000,
  })
  const option = cached ?? resolved.data
  return option ? <OptionLabel code={option.code} label={option.label} /> : <>{value}</>
}

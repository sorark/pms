import { useQuery } from '@tanstack/react-query'
import { http, useAiSettings } from '@sorark/raku/core'
import type { AiSearchExpression } from '@sorark/raku/pro'

/** 可以用「AI 条件」的一览（后台 ai schema 的视图名） */
export type AiConditionView =
  'employees' | 'partners' | 'orders' | 'invoices' | 'payments' | 'purchase_orders'

/**
 * 一览的「AI 条件」：检索项目表达不了的条件（如「入社1年以上」）由 AI 写成 SQL 条件式，
 * 存在 URL 的 aiWhere（说明文字 aiLabel）中，一览接口以用户的权限只读执行后按 ID 过滤。
 * 条件式的写法（可用的列）从后台取得，交给 SearchForm 的 aiSearch.expression。
 */
export function useAiCondition(view: AiConditionView): AiSearchExpression {
  const { search } = useAiSettings()
  const { data } = useQuery({
    queryKey: ['ai-conditions', view],
    queryFn: () =>
      http.get<{ description: string }>(`/ai-conditions/${view}`, undefined, { showError: false }),
    enabled: search,
    staleTime: Infinity,
  })
  return { description: data?.description, name: 'aiWhere', labelName: 'aiLabel' }
}

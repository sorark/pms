import { useQuery } from '@tanstack/react-query'
import { http } from '../request'

/** 系统启用的币种（后台 raku.money.currencies，GET /api/settings/money） */
export interface MoneySettings {
  currencies: string[]
  /** 默认币种（启用列表的第一个），未配置时为空 */
  defaultCurrency?: string | null
}

/**
 * 金额相关的系统设置。
 * - multiple 为 false（只启用一种币种）时，表单不显示币种选择，直接用 defaultCurrency
 * - 业务扩展到外币后只需改后台配置，页面不用改
 */
export function useMoneySettings() {
  const { data, isLoading } = useQuery({
    queryKey: ['settings', 'money'],
    queryFn: () => http.get<MoneySettings>('/settings/money'),
    staleTime: Infinity,
  })
  const currencies = data?.currencies ?? []
  return {
    loading: isLoading,
    currencies,
    defaultCurrency: data?.defaultCurrency ?? undefined,
    /** 是否需要让用户选择币种 */
    multiple: currencies.length !== 1,
  }
}

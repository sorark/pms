import type { LucideIcon } from 'lucide-react'
import { createContext, useContext } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * 菜单项。title 是 i18n key；业务系统可通过泛型约束为自己的菜单 key：
 * @example const menu: MenuItem<`menu.${keyof AppMessages['menu']}`>[] = [...]
 */
export interface MenuItem<TKey extends string = string> {
  /** 菜单文案的 i18n key */
  title: TKey
  /** 路由路径；有 children 时为分组 */
  to?: string
  icon?: LucideIcon
  /** 所需权限码，无权限时菜单自动隐藏 */
  permission?: string
  /**
   * 角标的件数（如待处理件数）。是一个 React hook（在菜单项组件内调用），返回 0 或 undefined 时不显示
   * @example badge: useApprovalInboxCount
   */
  badge?: () => number | undefined
  children?: MenuItem<TKey>[]
}

/** 按权限过滤菜单，空分组一并移除 */
export function filterMenu(items: MenuItem[], can: (p?: string) => boolean): MenuItem[] {
  return items
    .filter((i) => can(i.permission))
    .map((i) => (i.children ? { ...i, children: filterMenu(i.children, can) } : i))
    .filter((i) => !i.children || i.children.length > 0)
}

/** 根据路径找到菜单链路，用于面包屑 */
export function findMenuTrail(
  pathname: string,
  items: MenuItem[],
  trail: MenuItem[] = [],
): MenuItem[] {
  for (const item of items) {
    const next = [...trail, item]
    if (item.to && (pathname === item.to || pathname.startsWith(`${item.to}/`))) return next
    if (item.children) {
      const found = findMenuTrail(pathname, item.children, next)
      if (found.length) return found
    }
  }
  return []
}

/** AppShell 提供给侧边栏、面包屑的配置 */
export interface LayoutConfig {
  title: string
  menu: MenuItem[]
}

export const LayoutContext = createContext<LayoutConfig>({ title: '', menu: [] })
export const useLayoutConfig = () => useContext(LayoutContext)

/** 翻译菜单标题（key 由业务系统定义，框架内按字符串处理） */
export function useMenuTitle() {
  const { t } = useTranslation()
  return (key: string) => (t as unknown as (k: string) => string)(key)
}

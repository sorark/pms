import type { LucideIcon } from 'lucide-react'
import { createContext, useContext, type ReactNode } from 'react'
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
  /**
   * 也属于这个菜单项的其他路径（含其下级路径）：几个画面用页签（RouteTabs）合成一个菜单项时，
   * 打开其他页签的画面也高亮该菜单项、显示面包屑
   * @example { to: '/receivables', match: ['/payments'] }
   */
  match?: string[]
  icon?: LucideIcon
  /** 所需权限码，无权限时菜单自动隐藏 */
  permission?: string
  /** 有其中任一权限即显示（与 permission 同时指定时两者都要满足） */
  anyPermission?: string[]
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
    .filter((i) => can(i.permission) && (!i.anyPermission || i.anyPermission.some((p) => can(p))))
    .map((i) => (i.children ? { ...i, children: filterMenu(i.children, can) } : i))
    .filter((i) => !i.children || i.children.length > 0)
}

/** 路径是否属于该菜单项（to 与 match 的路径本身或其下级） */
export function menuItemMatches(item: MenuItem, pathname: string): boolean {
  return [item.to, ...(item.match ?? [])].some(
    (p) => !!p && (pathname === p || pathname.startsWith(`${p}/`)),
  )
}

/** 根据路径找到菜单链路，用于面包屑 */
export function findMenuTrail(
  pathname: string,
  items: MenuItem[],
  trail: MenuItem[] = [],
): MenuItem[] {
  for (const item of items) {
    const next = [...trail, item]
    if (item.to && menuItemMatches(item, pathname)) return next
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
  /** 登录用户的补充信息（见 AppShellProps.userInfo） */
  userInfo?: ReactNode
}

export const LayoutContext = createContext<LayoutConfig>({ title: '', menu: [] })
export const useLayoutConfig = () => useContext(LayoutContext)

/** 翻译菜单标题（key 由业务系统定义，框架内按字符串处理） */
export function useMenuTitle() {
  const { t } = useTranslation()
  return (key: string) => (t as unknown as (k: string) => string)(key)
}

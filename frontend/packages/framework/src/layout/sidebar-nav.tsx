import { Link, useRouterState } from '@tanstack/react-router'
import { ChevronRightIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAccess } from '../core/hooks/use-access'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../ui/collapsible'
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip'
import { filterMenu, menuItemMatches, useLayoutConfig, useMenuTitle, type MenuItem } from './menu'
import { cn } from '../lib/utils'

const itemClass =
  'flex h-9 w-full items-center gap-2 rounded-md px-2 text-sm text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0'

function isActive(item: MenuItem, pathname: string): boolean {
  if (item.to) return menuItemMatches(item, pathname)
  return !!item.children?.some((c) => isActive(c, pathname))
}

/** 菜单角标：badge 是 hook，放在独立组件中调用（菜单项增减不影响 hook 的调用顺序） */
function MenuBadge({
  useCount,
  collapsed,
}: {
  useCount: () => number | undefined
  collapsed: boolean
}) {
  const count = useCount()
  if (!count) return null
  const text = count > 99 ? '99+' : String(count)
  if (collapsed)
    return (
      <span className="absolute top-1 right-1 size-2 rounded-full bg-primary" aria-label={text} />
    )
  return (
    <span className="ml-auto rounded-full bg-primary px-1.5 text-xs leading-5 font-medium text-primary-foreground">
      {text}
    </span>
  )
}

const activeClass = 'bg-sidebar-accent text-sidebar-primary font-medium'

function NavLink({
  item,
  collapsed,
  depth,
  pathname,
}: {
  item: MenuItem
  collapsed: boolean
  depth: number
  pathname: string
}) {
  const menuTitle = useMenuTitle()
  const title = menuTitle(item.title)
  const Icon = item.icon
  const link = (
    <Link
      to={item.to!}
      className={cn(
        itemClass,
        'relative',
        depth > 0 && !collapsed && 'pl-8',
        // match の路径（页签合并的其他画面）也高亮
        item.match && menuItemMatches(item, pathname) && activeClass,
      )}
      activeProps={{ className: activeClass }}
    >
      {Icon ? (
        <Icon />
      ) : (
        collapsed && <span className="size-4 text-center text-xs">{title[0]}</span>
      )}
      {!collapsed && <span className="truncate">{title}</span>}
      {item.badge && <MenuBadge useCount={item.badge} collapsed={collapsed} />}
    </Link>
  )
  if (!collapsed) return link
  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right">{title}</TooltipContent>
    </Tooltip>
  )
}

function NavGroup({
  item,
  collapsed,
  pathname,
}: {
  item: MenuItem
  collapsed: boolean
  pathname: string
}) {
  const menuTitle = useMenuTitle()
  // 折叠态下分组直接平铺子项
  if (collapsed) {
    return (
      <>
        {item.children!.map((c) => (
          <NavLink key={c.to ?? c.title} item={c} collapsed depth={1} pathname={pathname} />
        ))}
      </>
    )
  }
  const Icon = item.icon
  return (
    <Collapsible defaultOpen={isActive(item, pathname)} className="group/collapsible">
      <CollapsibleTrigger className={itemClass}>
        {Icon && <Icon />}
        <span className="flex-1 truncate text-left">{menuTitle(item.title)}</span>
        <ChevronRightIcon className="transition-transform group-data-[state=open]/collapsible:rotate-90" />
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-1 pt-1">
        {item.children!.map((c) => (
          <NavLink key={c.to ?? c.title} item={c} collapsed={false} depth={1} pathname={pathname} />
        ))}
      </CollapsibleContent>
    </Collapsible>
  )
}

export function SidebarNav({ collapsed = false }: { collapsed?: boolean }) {
  const { t } = useTranslation()
  const can = useAccess()
  const { menu } = useLayoutConfig()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const items = filterMenu(menu, can)
  return (
    <nav className="space-y-1 p-2" aria-label={t('layout.mainNav')}>
      {items.map((item) =>
        item.children ? (
          <NavGroup key={item.title} item={item} collapsed={collapsed} pathname={pathname} />
        ) : (
          <NavLink key={item.to} item={item} collapsed={collapsed} depth={0} pathname={pathname} />
        ),
      )}
    </nav>
  )
}

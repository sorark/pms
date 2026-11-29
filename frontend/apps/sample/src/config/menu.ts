import {
  FileTextIcon,
  FormInputIcon,
  LayoutDashboardIcon,
  SettingsIcon,
  UsersIcon,
} from 'lucide-react'
import type { MenuItem } from '@raku/framework/layout'
import type { AppMessages } from '@/i18n/locales/zh-CN'

/** 菜单 key 限定为本系统 menu.* 文案，写错会编译报错 */
type MenuKey = `menu.${keyof AppMessages['menu'] & string}`

/** 侧边栏菜单 & 面包屑数据源：新增页面后在这里登记 */
export const menu: MenuItem<MenuKey>[] = [
  { title: 'menu.dashboard', to: '/dashboard', icon: LayoutDashboardIcon },
  {
    title: 'menu.system',
    icon: SettingsIcon,
    children: [{ title: 'menu.users', to: '/users', icon: UsersIcon, permission: 'user:view' }],
  },
  {
    title: 'menu.examples',
    icon: FormInputIcon,
    children: [{ title: 'menu.formExample', to: '/examples/form', icon: FileTextIcon }],
  },
]

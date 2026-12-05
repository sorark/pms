import {
  BadgeIcon,
  BuildingIcon,
  CircleUserRoundIcon,
  IdCardIcon,
  SettingsIcon,
  UsersIcon,
} from 'lucide-react'
import type { MenuItem } from '@sorark/raku/layout'
import { systemMenuItems, type SystemMenuKey } from '@sorark/raku/system'
import type { AppMessages } from '@/i18n/locales/zh-CN'

/** 菜单 key 限定为本系统 menu.* 文案或框架系统管理菜单，写错会编译报错 */
type MenuKey = `menu.${keyof AppMessages['menu'] & string}` | SystemMenuKey

/** 侧边栏菜单 & 面包屑数据源：新增页面后在这里登记 */
export const menu: MenuItem<MenuKey>[] = [
  // 本人的社員信息（登录即可）
  { title: 'menu.myPage', to: '/me', icon: CircleUserRoundIcon },
  {
    title: 'menu.personnel',
    icon: UsersIcon,
    children: [
      { title: 'menu.employees', to: '/employees', icon: IdCardIcon, permission: 'employee:view' },
      { title: 'menu.depts', to: '/depts', icon: BuildingIcon },
      { title: 'menu.positions', to: '/positions', icon: BadgeIcon },
    ],
  },
  // 框架提供的系统管理：用户、角色、操作日志
  { title: 'system.menu.group', icon: SettingsIcon, children: systemMenuItems },
]

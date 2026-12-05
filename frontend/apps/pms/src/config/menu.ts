import {
  BadgeIcon,
  BuildingIcon,
  CircleUserRoundIcon,
  IdCardIcon,
  SettingsIcon,
  ShieldPlusIcon,
  StampIcon,
  UsersIcon,
} from 'lucide-react'
import type { MenuItem } from '@sorark/raku/layout'
import {
  approvalMenuItems,
  SYSTEM_PERMISSIONS,
  systemMenuItems,
  type ApprovalMenuKey,
  type SystemMenuKey,
} from '@sorark/raku/system'
import type { AppMessages } from '@/i18n/locales/zh-CN'

/** 菜单 key 限定为本系统 menu.* 文案或框架系统管理菜单，写错会编译报错 */
type MenuKey = `menu.${keyof AppMessages['menu'] & string}` | SystemMenuKey | ApprovalMenuKey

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
  // 框架提供的申请与承认（待我承认 / 我的申请）
  { title: 'menu.approvals', icon: StampIcon, children: approvalMenuItems },
  // 框架提供的系统管理（用户、角色、操作日志）+ 本系统的权限规则（排在角色之后）
  {
    title: 'system.menu.group',
    icon: SettingsIcon,
    children: [
      ...systemMenuItems.slice(0, 2),
      {
        title: 'menu.roleRules',
        to: '/system/role-rules',
        icon: ShieldPlusIcon,
        permission: SYSTEM_PERMISSIONS.roleView,
      },
      ...systemMenuItems.slice(2),
    ],
  },
]

import { BuildingIcon, ScrollTextIcon, ShieldCheckIcon, UsersIcon } from 'lucide-react'
import type { MenuItem } from '../layout/menu'
import { SYSTEM_PERMISSIONS } from './permissions'

export type SystemMenuKey =
  | 'system.menu.group'
  | 'system.menu.users'
  | 'system.menu.roles'
  | 'system.menu.depts'
  | 'system.menu.audit'

/**
 * 系统管理菜单。业务系统在 config/menu.ts 中加入，并提供对应路由：
 * /system/users、/system/roles、/system/depts、/system/audit-logs
 */
export const systemMenuItems: MenuItem<SystemMenuKey>[] = [
  {
    title: 'system.menu.users',
    to: '/system/users',
    icon: UsersIcon,
    permission: SYSTEM_PERMISSIONS.userView,
  },
  {
    title: 'system.menu.roles',
    to: '/system/roles',
    icon: ShieldCheckIcon,
    permission: SYSTEM_PERMISSIONS.roleView,
  },
  {
    title: 'system.menu.depts',
    to: '/system/depts',
    icon: BuildingIcon,
    permission: SYSTEM_PERMISSIONS.deptView,
  },
  {
    title: 'system.menu.audit',
    to: '/system/audit-logs',
    icon: ScrollTextIcon,
    permission: SYSTEM_PERMISSIONS.auditView,
  },
]

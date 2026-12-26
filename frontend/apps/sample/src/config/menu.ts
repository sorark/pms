import {
  BriefcaseIcon,
  ContactIcon,
  FileTextIcon,
  FormInputIcon,
  LayoutDashboardIcon,
  PanelTopIcon,
  SettingsIcon,
  StampIcon,
} from 'lucide-react'
import type { MenuItem } from '@sorark/raku/layout'
import {
  createApprovalMenuItems,
  systemMenuItems,
  type ApprovalMenuKey,
  type SystemMenuKey,
} from '@sorark/raku/system'
import type { AppMessages } from '@/i18n/locales/zh-CN'

/** 菜单 key 限定为本系统 menu.* 文案或框架系统管理菜单，写错会编译报错 */
type MenuKey = `menu.${keyof AppMessages['menu'] & string}` | SystemMenuKey | ApprovalMenuKey

/** 侧边栏菜单 & 面包屑数据源：新增页面后在这里登记 */
export const menu: MenuItem<MenuKey>[] = [
  { title: 'menu.dashboard', to: '/dashboard', icon: LayoutDashboardIcon },
  {
    title: 'menu.business',
    icon: BriefcaseIcon,
    children: [
      { title: 'menu.customers', to: '/customers', icon: ContactIcon, permission: 'customer:view' },
    ],
  },
  // 框架提供的承认：承認待ち（显示件数）、申請一覧
  // 「待我承认」只对能承认（与信限度額変更申請的确认・承认步骤）的人显示
  {
    title: 'menu.approvals',
    icon: StampIcon,
    children: createApprovalMenuItems({
      approverPermissions: ['customer:edit', 'customer:approve'],
    }),
  },
  // 框架提供的系统管理：用户、角色、操作日志
  { title: 'system.menu.group', icon: SettingsIcon, children: systemMenuItems },
  {
    title: 'menu.examples',
    icon: FormInputIcon,
    children: [
      { title: 'menu.formExample', to: '/examples/form', icon: FileTextIcon },
      // 路由页签：/examples/tabs-settings も同じメニュー項目（match）
      {
        title: 'menu.tabsExample',
        to: '/examples/tabs',
        match: ['/examples/tabs-settings'],
        icon: PanelTopIcon,
      },
    ],
  },
]

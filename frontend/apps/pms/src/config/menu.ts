import {
  BadgeIcon,
  BanknoteIcon,
  ArrowRightLeftIcon,
  ChartColumnStackedIcon,
  ChartLineIcon,
  BriefcaseBusinessIcon,
  BuildingIcon,
  HandshakeIcon,
  LandmarkIcon,
  ReceiptTextIcon,
  CircleUserRoundIcon,
  FileSignatureIcon,
  PackageCheckIcon,
  IdCardIcon,
  InboxIcon,
  SettingsIcon,
  StampIcon,
  UsersIcon,
  WalletIcon,
} from 'lucide-react'
import type { MenuItem } from '@sorark/raku/layout'
import {
  approvalMenuItems,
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
  {
    title: 'menu.business',
    icon: BriefcaseBusinessIcon,
    children: [
      { title: 'menu.partners', to: '/partners', icon: HandshakeIcon, permission: 'partner:view' },
      { title: 'menu.orders', to: '/orders', icon: FileSignatureIcon, permission: 'order:view' },
      {
        title: 'menu.purchaseOrders',
        to: '/purchase-orders',
        icon: PackageCheckIcon,
        permission: 'purchase:view',
      },
      {
        title: 'menu.supplierBills',
        to: '/supplier-bills',
        icon: InboxIcon,
        permission: 'purchase:view',
      },
      {
        title: 'menu.payables',
        to: '/payables',
        icon: WalletIcon,
        permission: 'payable:view',
      },
      {
        title: 'menu.supplierPayments',
        to: '/supplier-payments',
        icon: ArrowRightLeftIcon,
        permission: 'payable:view',
      },
      {
        title: 'menu.invoices',
        to: '/invoices',
        icon: ReceiptTextIcon,
        permission: 'invoice:view',
      },
      { title: 'menu.payments', to: '/payments', icon: BanknoteIcon, permission: 'invoice:view' },
      {
        title: 'menu.receivables',
        to: '/receivables',
        icon: ChartColumnStackedIcon,
        permission: 'invoice:view',
      },
      {
        title: 'menu.profits',
        to: '/profits',
        icon: ChartLineIcon,
        permission: 'profit:view',
      },
      { title: 'menu.company', to: '/company', icon: LandmarkIcon, permission: 'company:edit' },
    ],
  },
  // 框架提供的申请与承认（待我承认 / 我的申请）
  { title: 'menu.approvals', icon: StampIcon, children: approvalMenuItems },
  // 框架提供的系统管理：用户、角色、操作日志
  { title: 'system.menu.group', icon: SettingsIcon, children: systemMenuItems },
]

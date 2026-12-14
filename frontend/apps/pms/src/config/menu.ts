import {
  BadgeIcon,
  CalendarDaysIcon,
  CalendarHeartIcon,
  HandCoinsIcon,
  CalculatorIcon,
  PercentIcon,
  BanknoteIcon,
  CalendarClockIcon,
  ClockIcon,
  ArrowRightLeftIcon,
  ChartColumnStackedIcon,
  ChartLineIcon,
  BuildingIcon,
  HandshakeIcon,
  LandmarkIcon,
  ReceiptIcon,
  ReceiptTextIcon,
  ReceiptJapaneseYenIcon,
  CircleUserRoundIcon,
  DatabaseIcon,
  FileSignatureIcon,
  FolderKanbanIcon,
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
  // 本人の給与明細（確定したもの。正社員・契約社員以外は空）
  { title: 'menu.myPayslips', to: '/payslips', icon: ReceiptIcon },
  // 作業時間管理：本人の入力・申請（登录即可、BP・個人事業主を含む）と一覧（事業部・経理）
  {
    title: 'menu.worktime',
    icon: ClockIcon,
    children: [
      { title: 'menu.myWorktime', to: '/worktime', icon: ClockIcon },
      {
        title: 'menu.worktimes',
        to: '/worktimes',
        icon: CalendarClockIcon,
        permission: 'worktime:view',
      },
    ],
  },
  // 経費精算（登录即可：本人の申請。参照権限があれば全員の分）
  { title: 'menu.expenses', to: '/expenses', icon: ReceiptJapaneseYenIcon },
  // 框架提供的申请与承认（待我承认 / 我的申请），日常使用多，放在前面
  { title: 'menu.approvals', icon: StampIcon, children: approvalMenuItems },
  // 受注管理：受注 → 请求 → 入金 → 売掛金（与采购对称）
  {
    title: 'menu.sales',
    icon: FileSignatureIcon,
    children: [
      {
        title: 'menu.projects',
        to: '/projects',
        icon: FolderKanbanIcon,
        permission: 'project:view',
      },
      { title: 'menu.orders', to: '/orders', icon: FileSignatureIcon, permission: 'order:view' },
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
    ],
  },
  // 発注管理：发注 → 仕入 → 支付 → 買掛金
  {
    title: 'menu.purchasing',
    icon: PackageCheckIcon,
    children: [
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
        title: 'menu.supplierPayments',
        to: '/supplier-payments',
        icon: ArrowRightLeftIcon,
        permission: 'payable:view',
      },
      { title: 'menu.payables', to: '/payables', icon: WalletIcon, permission: 'payable:view' },
    ],
  },
  {
    title: 'menu.analytics',
    icon: ChartLineIcon,
    children: [
      { title: 'menu.profits', to: '/profits', icon: ChartLineIcon, permission: 'profit:view' },
    ],
  },
  {
    title: 'menu.personnel',
    icon: UsersIcon,
    children: [
      { title: 'menu.employees', to: '/employees', icon: IdCardIcon, permission: 'employee:view' },
      { title: 'menu.depts', to: '/depts', icon: BuildingIcon },
      { title: 'menu.positions', to: '/positions', icon: BadgeIcon },
      { title: 'menu.leaves', to: '/leaves', icon: CalendarHeartIcon, permission: 'leave:view' },
      { title: 'menu.salaries', to: '/salaries', icon: HandCoinsIcon, permission: 'payroll:view' },
      { title: 'menu.payroll', to: '/payroll', icon: CalculatorIcon, permission: 'payroll:view' },
      {
        title: 'menu.payrollSettings',
        to: '/payroll/settings',
        icon: PercentIcon,
        permission: 'payroll:view',
      },
    ],
  },
  // 销售与采购共用的主数据
  {
    title: 'menu.master',
    icon: DatabaseIcon,
    children: [
      { title: 'menu.partners', to: '/partners', icon: HandshakeIcon, permission: 'partner:view' },
      { title: 'menu.company', to: '/company', icon: LandmarkIcon, permission: 'company:edit' },
      { title: 'menu.calendar', to: '/calendar', icon: CalendarDaysIcon },
    ],
  },
  // 框架提供的系统管理：用户、角色、操作日志
  { title: 'system.menu.group', icon: SettingsIcon, children: systemMenuItems },
]

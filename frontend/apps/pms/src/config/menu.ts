import {
  BadgeIcon,
  CalendarDaysIcon,
  CalendarHeartIcon,
  HandCoinsIcon,
  CalculatorIcon,
  PercentIcon,
  BanknoteIcon,
  BanknoteArrowUpIcon,
  ScrollTextIcon,
  TrainFrontIcon,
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
  // 自分の業務（ログインすれば誰でも）：本人の情報・給与明細
  {
    title: 'menu.personal',
    icon: CircleUserRoundIcon,
    children: [
      { title: 'menu.myPage', to: '/me', icon: CircleUserRoundIcon },
      { title: 'menu.myPayslips', to: '/payslips', icon: ReceiptIcon },
    ],
  },
  // 作業時間：本人の申請と、管理者の一覧
  {
    title: 'menu.worktimeGroup',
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
  // 精算：旅費交通費・経費（本人の申請、参照権限があれば全員の分）、経理の支払・旅費規程
  {
    title: 'menu.expenseGroup',
    icon: ReceiptJapaneseYenIcon,
    children: [
      { title: 'menu.travelExpenses', to: '/travel-expenses', icon: TrainFrontIcon },
      { title: 'menu.expenses', to: '/expenses', icon: ReceiptJapaneseYenIcon },
      {
        title: 'menu.expensePayments',
        to: '/expense-payments',
        icon: BanknoteArrowUpIcon,
        permission: 'expense:pay',
      },
      {
        title: 'menu.travelRules',
        to: '/travel-rules',
        icon: ScrollTextIcon,
        permission: 'expense:pay',
      },
    ],
  },
  // 框架提供的申请与承认（待我承认 / 我的申请），日常使用多，放在前面
  { title: 'menu.approvals', icon: StampIcon, children: approvalMenuItems },
  // 受注管理：项目 → 受注 → 请求 → 入金 → 売掛金（与采购对称）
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
  // 人员管理（管理者）：社員・年休
  {
    title: 'menu.personnel',
    icon: UsersIcon,
    children: [
      { title: 'menu.employees', to: '/employees', icon: IdCardIcon, permission: 'employee:view' },
      { title: 'menu.leaves', to: '/leaves', icon: CalendarHeartIcon, permission: 'leave:view' },
    ],
  },
  // 給与管理（人事）：給与一覧（設定）→ 給与計算、料率・税額表
  {
    title: 'menu.payrollGroup',
    icon: HandCoinsIcon,
    children: [
      { title: 'menu.salaries', to: '/salaries', icon: HandCoinsIcon, permission: 'payroll:view' },
      { title: 'menu.payroll', to: '/payroll', icon: CalculatorIcon, permission: 'payroll:view' },
      {
        title: 'menu.payrollSettings',
        to: '/payroll-settings',
        icon: PercentIcon,
        permission: 'payroll:view',
      },
    ],
  },
  // 基础数据：组织（部门・职务）、取引先、自社情報、公司日历
  {
    title: 'menu.master',
    icon: DatabaseIcon,
    children: [
      { title: 'menu.depts', to: '/depts', icon: BuildingIcon },
      { title: 'menu.positions', to: '/positions', icon: BadgeIcon },
      { title: 'menu.partners', to: '/partners', icon: HandshakeIcon, permission: 'partner:view' },
      { title: 'menu.company', to: '/company', icon: LandmarkIcon, permission: 'company:edit' },
      { title: 'menu.calendar', to: '/calendar', icon: CalendarDaysIcon },
    ],
  },
  { title: 'system.menu.group', icon: SettingsIcon, children: systemMenuItems },
]

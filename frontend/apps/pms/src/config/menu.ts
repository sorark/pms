import {
  ClipboardCheckIcon,
  FileCheck2Icon,
  BadgeIcon,
  CalendarDaysIcon,
  CalendarHeartIcon,
  HandCoinsIcon,
  CalculatorIcon,
  PercentIcon,
  BanknoteIcon,
  BanknoteArrowUpIcon,
  TrainFrontIcon,
  CalendarClockIcon,
  ClockIcon,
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
  LayoutDashboardIcon,
  SettingsIcon,
  StampIcon,
  UsersIcon,
  WalletIcon,
} from 'lucide-react'
import type { MenuItem } from '@sorark/raku/layout'
import {
  createApprovalMenuItems,
  systemMenuItems,
  type ApprovalMenuKey,
  type SystemMenuKey,
} from '@sorark/raku/system'
import { APPROVER_PERMISSIONS } from '@/config/approval-types'
import type { AppMessages } from '@/i18n/locales/zh-CN'

/** 菜单 key 限定为本系统 menu.* 文案或框架系统管理菜单，写错会编译报错 */
type MenuKey = `menu.${keyof AppMessages['menu'] & string}` | SystemMenuKey | ApprovalMenuKey

/** 侧边栏菜单 & 面包屑数据源：新增页面后在这里登记 */
export const menu: MenuItem<MenuKey>[] = [
  // ホーム：自分の待ち作業と、権限に応じた経営・受注・請求の概況
  { title: 'menu.dashboard', to: '/dashboard', icon: LayoutDashboardIcon },
  // 自分の業務（ログインすれば誰でも）：本人の情報・給与明細
  {
    title: 'menu.personal',
    icon: CircleUserRoundIcon,
    children: [
      { title: 'menu.myPage', to: '/me', icon: CircleUserRoundIcon },
      { title: 'menu.myPayslips', to: '/payslips', icon: ReceiptIcon },
      // 年末調整の申告（正社員・契約社員、それ以外は画面で案内）
      { title: 'menu.myYearEnd', to: '/year-end', icon: FileCheck2Icon },
    ],
  },
  // 框架提供的申请与承认（待我承认 / 我的申请），日常使用多，放在前面；「待我承认」只对有承认权限的人显示
  {
    title: 'menu.approvals',
    icon: StampIcon,
    children: createApprovalMenuItems({ approverPermissions: APPROVER_PERMISSIONS }),
  },
  // 以下按业务流程：项目 → 受注 → 发注 → 作业时间 → 精算 → 经营分析，之后为人员・工资・基础数据等管理
  // 项目：受注・发注・作业时间・经费的上层（含社内项目），不属于受注管理
  { title: 'menu.projects', to: '/projects', icon: FolderKanbanIcon, permission: 'project:view' },
  // 受注管理：受注 → 请求 → 入金・売掛金（与采购对称）
  {
    title: 'menu.sales',
    icon: FileSignatureIcon,
    children: [
      { title: 'menu.orders', to: '/orders', icon: FileSignatureIcon, permission: 'order:view' },
      {
        title: 'menu.invoices',
        to: '/invoices',
        icon: ReceiptTextIcon,
        permission: 'invoice:view',
      },
      // 入金・売掛金：売掛金と入金を页签で切り替える（入金の画面も同じメニュー項目）
      {
        title: 'menu.receivablesAndPayments',
        to: '/receivables',
        match: ['/payments'],
        icon: BanknoteIcon,
        permission: 'invoice:view',
      },
    ],
  },
  // 発注管理：发注 → 仕入 → 支付・買掛金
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
      // 支付・買掛金：買掛金と支払を页签で切り替える（支払の画面も同じメニュー項目）
      {
        title: 'menu.payablesAndPayments',
        to: '/payables',
        match: ['/supplier-payments'],
        icon: WalletIcon,
        permission: 'payable:view',
      },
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
        title: 'menu.yearEnds',
        to: '/year-ends',
        icon: ClipboardCheckIcon,
        permission: 'payroll:view',
      },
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
      // 部署・役職的数据作为其他画面的选项登录即可读取；维护画面只对有编辑权限的人显示
      { title: 'menu.depts', to: '/depts', icon: BuildingIcon, permission: 'dept:edit' },
      { title: 'menu.positions', to: '/positions', icon: BadgeIcon, permission: 'position:edit' },
      { title: 'menu.partners', to: '/partners', icon: HandshakeIcon, permission: 'partner:view' },
      { title: 'menu.company', to: '/company', icon: LandmarkIcon, permission: 'company:edit' },
      { title: 'menu.calendar', to: '/calendar', icon: CalendarDaysIcon },
    ],
  },
  { title: 'system.menu.group', icon: SettingsIcon, children: systemMenuItems },
]

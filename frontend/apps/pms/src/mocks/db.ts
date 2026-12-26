import { seedSupplierBills } from './supplier-bill-data'
import { seedSupplierPayments } from './supplier-payment-data'
import {
  createSystemMocks,
  labelValueFormFill,
  tableFormFillRows,
  mockError,
  optionLabelSearch,
  screenGuideChat,
  seeded,
  type Localized,
  type MockApprovalStep,
  type MockPermissionGroup,
} from '@sorark/raku/mocks'
import type { Dept } from '@/types/dept'
import type { InvoiceDelivery } from '@/types/invoice-delivery'
import type {
  BankAccount,
  BankAccountChange,
  BankAccountSnapshot,
  PartnerBankAccount,
} from '@/types/bank-account'
import type {
  Employee,
  EmployeeType,
  Gender,
  ProfileChange,
  ProfileSnapshot,
} from '@/types/employee'
import { aiReports } from '@/mocks/ai-reports'
import { MESSAGES } from '@/mocks/messages'
import { candidates, matches, sourceLabel, type StoredRule } from '@/mocks/rule-match'
import type { Position } from '@/types/position'
import type { Partner, PartnerContact } from '@/types/partner'
import { applyPayments, seedCompany, seedInvoices, seedPayments } from '@/mocks/invoice-data'
import { ISSUE_TYPE, issueError, issued, type IssuePayload } from '@/mocks/invoice-issue'
import { seedOrders } from '@/mocks/order-data'
import { seedProjects } from '@/mocks/project-data'
import { seedPurchases } from '@/mocks/purchase-data'
import { approvePurchase } from '@/mocks/purchase-handlers'
import { approveOrder } from '@/mocks/order-handlers'
import { ORDER_APPROVAL_TYPE, type OrderPayload } from '@/types/order'
import { PURCHASE_APPROVAL_TYPE, type PurchasePayload } from '@/types/purchase'
import { seedWorkMonths } from '@/mocks/worktime-data'
import { seedHolidays, type MockLeaveGrant } from '@/mocks/attendance-data'
import { approveWorkMonth } from '@/mocks/worktime-handlers'
import { WORKTIME_APPROVAL_TYPE, type WorkMonthPayload } from '@/types/worktime'
import { seedExpenses } from '@/mocks/expense-data'
import { seedCostRates, seedProjectBudgets } from '@/mocks/cost-rate-data'
import { seedSalaries } from '@/mocks/salary-data'
import {
  seedPayrollRates,
  seedTaxTables,
  type MockPayrollRun,
  type MockPayslip,
} from '@/mocks/payroll-data'
import { approveExpense } from '@/mocks/expense-handlers'
import { EXPENSE_APPROVAL_TYPE, type ExpensePayload } from '@/types/expense'
import { confirmYearEnd, type MockYearEnd } from '@/mocks/year-end-handlers'
import type { MockPriorPayment } from '@/mocks/prior-payment-handlers'
import { YEAR_END_APPROVAL_TYPE, type YearEndPayload } from '@/types/year-end'

const view = { 'zh-CN': '查看', ja: '閲覧', en: 'View' }
const hrStep = { 'zh-CN': '人事负责人', ja: '人事担当', en: 'HR' }
const accountingStep = { 'zh-CN': '财务负责人', ja: '経理担当', en: 'Accounting' }

/** 申請時の現在値（与后台 ProfileSnapshot / BankAccountSnapshot 相同的项目） */
export const profileSnapshot = (e: Employee): ProfileSnapshot => ({
  name: e.name,
  nameKana: e.nameKana,
  nameRomaji: e.nameRomaji ?? null,
  gender: e.gender ?? null,
  birthDate: e.birthDate ?? null,
})
export const bankSnapshot = (a?: BankAccount): BankAccountSnapshot | null =>
  a
    ? {
        bankCode: a.bankCode,
        bankName: a.bankName,
        branchCode: a.branchCode,
        branchName: a.branchName,
        accountType: a.accountType,
        accountNumber: a.accountNumber,
        accountHolder: a.accountHolder,
      }
    : null
/** snapshot の項目がすべて同じか */
export const sameValues = (
  snapshot: object | null,
  values: Record<string, unknown> | null,
): boolean =>
  !snapshot || !values
    ? snapshot === values
    : Object.entries(snapshot).every(([k, v]) => (v ?? null) === (values[k] ?? null))
const edit = { 'zh-CN': '编辑', ja: '編集', en: 'Edit' }

/** 登录与系统管理接口由框架模拟；数据与后台演示数据（DemoDataInitializer）一致 */
const employeeDept = (employeeId: string | undefined) =>
  db.employees.find((e) => e.id === employeeId)?.deptId

/**
 * 所属部署の承認者（与后台 DeptApprovers 一致）：申請の部署から上位へたどり、承認権限を持つ在籍社員（アカウントあり・申請者以外）が
 * いる最初の部署の人。最上位までいない・部署がないときは権限を持つ全員
 */
function deptApprovers(
  name: MockApprovalStep['name'],
  permission: string,
  deptId: string | null | undefined,
  applicantId: string,
): MockApprovalStep {
  const allowed = new Set(system.permissionRecipients(permission, [applicantId]))
  const now = today()
  const visited = new Set<string>()
  for (let id = deptId ?? null; id && !visited.has(id);) {
    visited.add(id)
    const userIds = db.employees
      .filter((e) => e.deptId === id && e.userId && (!e.retireDate || e.retireDate >= now))
      .map((e) => e.userId as string)
      .filter((u) => allowed.has(u))
    if (userIds.length) return { name, userIds: [...new Set(userIds)] }
    id = db.depts.find((d) => d.id === id)?.parentId ?? null
  }
  return { name, permission }
}

/** 与后台 PmsPermissions 相同：按菜单组分节、按菜单顺序排列 */
const PERMISSION_SECTIONS: { label: Localized; codes: string[] }[] = [
  { label: { 'zh-CN': '作业时间', ja: '作業時間', en: 'Work time' }, codes: ['worktime'] },
  { label: { 'zh-CN': '费用精算', ja: '精算', en: 'Expense claims' }, codes: ['expense'] },
  { label: { 'zh-CN': '项目', ja: 'プロジェクト', en: 'Projects' }, codes: ['project'] },
  { label: { 'zh-CN': '受注管理', ja: '受注管理', en: 'Sales' }, codes: ['order', 'invoice'] },
  {
    label: { 'zh-CN': '发注管理', ja: '発注管理', en: 'Purchasing' },
    codes: ['purchase', 'payable'],
  },
  { label: { 'zh-CN': '经营分析', ja: '経営分析', en: 'Analytics' }, codes: ['profit'] },
  { label: { 'zh-CN': '人员管理', ja: '人員管理', en: 'Personnel' }, codes: ['employee', 'leave'] },
  { label: { 'zh-CN': '工资管理', ja: '給与管理', en: 'Payroll' }, codes: ['payroll'] },
  {
    label: { 'zh-CN': '基础数据', ja: 'マスタ', en: 'Master data' },
    codes: ['dept', 'position', 'partner', 'company', 'calendar'],
  },
]

function withSections(groups: MockPermissionGroup[]): MockPermissionGroup[] {
  const placed = PERMISSION_SECTIONS.flatMap((s) => s.codes)
  const missing = groups.filter((g) => !placed.includes(g.code)).map((g) => g.code)
  if (missing.length) throw new Error(`permission groups without section: ${missing.join(', ')}`)
  return PERMISSION_SECTIONS.flatMap((s) =>
    s.codes.map((code) => {
      const g = groups.find((x) => x.code === code)
      if (!g) throw new Error(`unknown permission group: ${code}`)
      return { ...g, section: s.label }
    }),
  )
}

export const system = createSystemMocks({
  currencies: ['JPY'],
  // AI：后台默认关闭（raku.ai.enabled）；mock 模式为了演示开启。助手只按画面名称给出链接（不是真正的 AI）
  aiChat: screenGuideChat,
  // 粘贴填表、自然语言筛选：同样只在 mock 模式下演示（按「项目名：值」/ 选项名称读取，不是真正的 AI）
  aiFormFill: labelValueFormFill,
  aiFormFillRows: tableFormFillRows,
  aiSearch: optionLabelSearch,
  // 报告草稿：mock 数据的简单汇总（不是真正的 AI）
  aiReports,
  permissionGroups: withSections([
    {
      code: 'employee',
      label: { 'zh-CN': '社员管理', ja: '社員管理', en: 'Employees' },
      permissions: [
        { code: 'employee:view', label: view },
        { code: 'employee:edit', label: edit },
        {
          code: 'employee:bank',
          label: { 'zh-CN': '振込口座', ja: '振込口座', en: 'Bank account' },
        },
        {
          code: 'employee:cost',
          label: { 'zh-CN': '原价单价', ja: '原価単価', en: 'Cost rate' },
        },
      ],
    },
    {
      code: 'partner',
      label: { 'zh-CN': '取引先管理', ja: '取引先管理', en: 'Business partners' },
      permissions: [
        { code: 'partner:view', label: view },
        { code: 'partner:edit', label: edit },
        {
          code: 'partner:bank',
          label: { 'zh-CN': '振込口座', ja: '振込口座', en: 'Bank account' },
        },
      ],
    },
    {
      code: 'project',
      label: { 'zh-CN': '项目管理', ja: 'プロジェクト管理', en: 'Projects' },
      permissions: [
        { code: 'project:view', label: view },
        { code: 'project:edit', label: edit },
      ],
    },
    {
      code: 'order',
      label: { 'zh-CN': '受注管理', ja: '受注管理', en: 'Orders' },
      permissions: [
        { code: 'order:view', label: view },
        { code: 'order:edit', label: edit },
        { code: 'order:approve', label: { 'zh-CN': '承认', ja: '承認', en: 'Approve' } },
      ],
    },
    {
      code: 'purchase',
      label: { 'zh-CN': '发注管理', ja: '発注管理', en: 'Purchase orders' },
      permissions: [
        { code: 'purchase:view', label: view },
        { code: 'purchase:edit', label: edit },
        { code: 'purchase:approve', label: { 'zh-CN': '承认', ja: '承認', en: 'Approve' } },
      ],
    },
    {
      code: 'payable',
      label: { 'zh-CN': '仕入・支付', ja: '仕入・支払', en: 'Supplier bills / payments' },
      permissions: [
        { code: 'payable:view', label: view },
        {
          code: 'payable:edit',
          label: {
            'zh-CN': '仕入确定・支付登记',
            ja: '仕入の確定・支払の登録',
            en: 'Confirm supplier bills / record payments',
          },
        },
      ],
    },
    {
      code: 'profit',
      label: { 'zh-CN': '月度粗利', ja: '月次粗利', en: 'Gross profit' },
      permissions: [{ code: 'profit:view', label: view }],
    },
    {
      code: 'invoice',
      label: { 'zh-CN': '请求管理', ja: '請求管理', en: 'Invoices' },
      permissions: [
        { code: 'invoice:view', label: view },
        { code: 'invoice:edit', label: edit },
        {
          code: 'invoice:issue',
          label: {
            'zh-CN': '确认承认・取消',
            ja: '確定の承認・取消',
            en: 'Approve issue / cancel',
          },
        },
        {
          code: 'payment:edit',
          label: { 'zh-CN': '入金・消込', ja: '入金・消込', en: 'Payments / matching' },
        },
      ],
    },
    {
      code: 'worktime',
      label: { 'zh-CN': '作业时间', ja: '作業時間', en: 'Work hours' },
      permissions: [
        { code: 'worktime:view', label: view },
        {
          code: 'worktime:edit',
          label: { 'zh-CN': '代理录入', ja: '代理入力', en: 'Enter on behalf' },
        },
        { code: 'worktime:approve', label: { 'zh-CN': '承认', ja: '承認', en: 'Approve' } },
      ],
    },
    {
      code: 'leave',
      label: { 'zh-CN': '年休', ja: '年休', en: 'Annual leave' },
      permissions: [
        { code: 'leave:view', label: view },
        {
          code: 'leave:edit',
          label: { 'zh-CN': '付与・调整', ja: '付与・調整', en: 'Grant and adjust' },
        },
      ],
    },
    {
      code: 'payroll',
      label: { 'zh-CN': '工资', ja: '給与', en: 'Payroll' },
      permissions: [
        { code: 'payroll:view', label: view },
        { code: 'payroll:edit', label: edit },
      ],
    },
    {
      code: 'calendar',
      label: { 'zh-CN': '公司日历', ja: '会社カレンダー', en: 'Company calendar' },
      permissions: [{ code: 'calendar:edit', label: edit }],
    },
    {
      code: 'expense',
      label: { 'zh-CN': '经费精算', ja: '経費精算', en: 'Expense claims' },
      permissions: [
        { code: 'expense:view', label: view },
        { code: 'expense:approve', label: { 'zh-CN': '承认', ja: '承認', en: 'Approve' } },
        {
          code: 'expense:pay',
          label: {
            'zh-CN': '确认・支付（经理）',
            ja: '確認・支払（経理）',
            en: 'Check and pay (accounting)',
          },
        },
      ],
    },
    {
      code: 'company',
      label: { 'zh-CN': '自社情報', ja: '自社情報', en: 'Company information' },
      permissions: [{ code: 'company:edit', label: edit }],
    },
    {
      code: 'dept',
      label: { 'zh-CN': '部门管理', ja: '部署管理', en: 'Departments' },
      permissions: [{ code: 'dept:edit', label: edit }],
    },
    {
      code: 'position',
      label: { 'zh-CN': '职务管理', ja: '役職管理', en: 'Positions' },
      permissions: [{ code: 'position:edit', label: edit }],
    },
  ]),
  // 与后台演示数据相同：按机能划分（不用役職名），viewer 以外由权限规则自动分配
  roles: [
    {
      code: 'basic',
      name: '基本利用',
      description:
        '取引先・プロジェクト・受注の参照、AI 助手（AI が見られる内容は各業務の権限による）',
      permissions: ['partner:view', 'project:view', 'order:view', 'system:ai:use'],
    },
    {
      code: 'approver',
      name: '申請承認',
      description: '作業時間・経費精算・発注・受注の承認（一覧の参照を含む）',
      permissions: [
        'employee:view',
        'order:view',
        'order:approve',
        'worktime:view',
        'worktime:approve',
        'expense:view',
        'expense:approve',
        'purchase:view',
        'purchase:approve',
      ],
    },
    {
      code: 'analytics',
      name: '経営分析',
      description: '月度粗利の参照',
      permissions: ['employee:view', 'profit:view'],
    },
    {
      code: 'personnel',
      name: '人事管理',
      description: '社員・部署・役職・年休の管理、姓名等の変更申請の承認',
      permissions: [
        'employee:view',
        'employee:edit',
        'dept:edit',
        'position:edit',
        'leave:view',
        'leave:edit',
        'employee:cost',
        'payroll:view',
        'payroll:edit',
        'system:user:view',
      ],
    },
    {
      code: 'billing',
      name: '請求・入金',
      description: '請求書の作成・確定申請の承認・取消、入金・消込（作業時間の参照を含む）',
      permissions: [
        'invoice:view',
        'invoice:edit',
        'invoice:issue',
        'payment:edit',
        'worktime:view',
      ],
    },
    {
      code: 'payment',
      name: '支払',
      description: '仕入の確定・支払・全銀データ、経費精算の確認・支払',
      permissions: ['purchase:view', 'payable:view', 'payable:edit', 'expense:view', 'expense:pay'],
    },
    {
      code: 'bank',
      name: '口座管理',
      description: '社員・取引先の振込口座の参照・変更、口座変更申請の承認、自社情報（振込元）',
      permissions: ['employee:view', 'employee:bank', 'partner:bank', 'company:edit'],
    },
    {
      code: 'system_admin',
      name: 'システム管理',
      description: 'ユーザー・ロール・権限ルール・操作ログ・ジョブ・申請一覧の管理',
      permissions: [
        'system:user:view',
        'system:user:edit',
        'system:role:view',
        'system:role:edit',
        'system:audit:view',
        'system:job:view',
        'system:job:edit',
        'system:approval:view',
      ],
    },
    {
      code: 'calendar',
      name: '会社カレンダー',
      description: '会社の休日の登録・祝日の取り込み',
      permissions: ['calendar:edit'],
    },
    {
      code: 'partner_editor',
      name: '取引先管理',
      description: '取引先の登録・編集',
      permissions: ['partner:view', 'partner:edit'],
    },
    {
      code: 'order_editor',
      name: '受注管理',
      description:
        'プロジェクト・受注・発注の登録・編集、請求書の作成（下書き）・確定申請、作業時間の参照・代理入力',
      permissions: [
        'project:view',
        'project:edit',
        'order:view',
        'order:edit',
        'invoice:view',
        'invoice:edit',
        'purchase:view',
        'purchase:edit',
        'worktime:view',
        'worktime:edit',
      ],
    },
    {
      code: 'viewer',
      name: '社員閲覧',
      description: '社員の参照のみ（手動で付与）',
      permissions: ['employee:view'],
    },
  ],
  users: [
    { username: 'hr', password: 'viewer123', name: '佐藤 花子', roles: [] },
    { username: 'viewer', password: 'viewer123', name: '田中 健太', roles: ['viewer'] },
    { username: 'bucho', password: 'viewer123', name: '鈴木 一郎', roles: [] },
    { username: 'sysops', password: 'viewer123', name: '伊藤 さくら', roles: [] },
    { username: 'member', password: 'viewer123', name: '中村 愛', roles: [] },
    { username: 'keiri', password: 'viewer123', name: '加藤 由美', roles: [] },
    // BP（協力会社の要員）：自分の作業時間を入力する
    { username: 'bp', password: 'viewer123', name: '山本 直樹', roles: [] },
  ],
  // 权限规则（与后台 PmsRoleSource 相同的判定）。来源的文字用日语（模拟中取不到请求语言）
  roleSource: (userId) => {
    const employee = candidates(db, today()).find((e) => e.userId === userId)
    if (!employee) return []
    return db.roleRules
      .filter((r) => matches(db, r, employee))
      .map((r) => ({ roleCode: r.roleId.replace(/^r-/, ''), source: sourceLabel(db, r, 'ja') }))
  },
  // 社員情報変更申請（与后台 ProfileChangeApproval / BankAccountChangeApproval 一致）
  approvalTypes: [
    {
      type: 'employee.profile',
      name: { 'zh-CN': '姓名等变更', ja: '氏名等変更', en: 'Name / personal details change' },
      viewPermission: 'employee:edit',
      route: () => [{ name: hrStep, permission: 'employee:edit' }],
      onApproved: (payload, request, { snapshot }) => {
        const p = payload as unknown as ProfileChange
        const employee = db.employees.find((e) => e.id === p.employeeId)
        if (!employee) return mockError(request, MESSAGES.employeeNotFound, 404)
        // 申請後に人事担当が変更していた場合は反映しない
        if (!sameValues(profileSnapshot(employee), snapshot))
          return mockError(request, MESSAGES.approvalTargetChanged, 409)
        Object.assign(employee, {
          name: p.name,
          nameKana: p.nameKana,
          nameRomaji: p.nameRomaji ?? null,
          gender: p.gender ?? null,
          birthDate: p.birthDate ?? null,
          version: employee.version + 1,
          ...system.touched(request),
        })
      },
    },
    {
      type: 'employee.bankAccount',
      name: { 'zh-CN': '振込口座变更', ja: '振込口座変更', en: 'Bank account change' },
      viewPermission: 'employee:bank',
      route: () => [{ name: accountingStep, permission: 'employee:bank' }],
      onApproved: (payload, request, { snapshot }) => {
        const { employeeId, reason: _, ...values } = payload as unknown as BankAccountChange
        const account = db.bankAccounts.find((a) => a.employeeId === employeeId)
        if (!sameValues(bankSnapshot(account), snapshot))
          return mockError(request, MESSAGES.approvalTargetChanged, 409)
        // 本人の申請なので「口座が変更された」通知は送らない
        if (account)
          Object.assign(account, values, { version: account.version + 1 }, system.touched(request))
        else
          db.bankAccounts.push({
            id: `ba-new-${db.nextId++}`,
            employeeId,
            ...values,
            version: 0,
            ...system.created(request),
            ...system.touched(request),
          })
      },
    },
    // 受注の承認（与后台 SalesOrderApproval 一致）：受注承認者が承認すると受注
    {
      type: ORDER_APPROVAL_TYPE,
      name: { 'zh-CN': '受注', ja: '受注', en: 'Sales order' },
      viewPermission: 'order:view',
      route: (p, applicant) => [
        deptApprovers(
          { 'zh-CN': '受注承认人', ja: '受注承認者', en: 'Sales order approver' },
          'order:approve',
          db.orders.find((x) => x.id === (p as unknown as OrderPayload).orderId)?.deptId,
          applicant.id,
        ),
      ],
      onApproved: (payload, request) => approveOrder(payload as unknown as OrderPayload, request),
    },
    // 発注の承認（与后台 PurchaseOrderApproval 一致）：発注承認者が承認すると発注済み
    {
      type: PURCHASE_APPROVAL_TYPE,
      name: { 'zh-CN': '发注', ja: '発注', en: 'Purchase order' },
      viewPermission: 'purchase:view',
      route: (p, applicant) => [
        deptApprovers(
          { 'zh-CN': '发注承认人', ja: '発注承認者', en: 'Purchase approver' },
          'purchase:approve',
          db.purchases.find((x) => x.id === (p as unknown as PurchasePayload).purchaseId)?.deptId,
          applicant.id,
        ),
      ],
      onApproved: (payload, request, { applicantId }) =>
        approvePurchase(payload as unknown as PurchasePayload, request, applicantId),
    },
    // 作業時間の提出（与后台 WorkMonthApproval 一致）：作業時間承認者が承認すると承認済み
    {
      type: WORKTIME_APPROVAL_TYPE,
      name: { 'zh-CN': '月度作业时间', ja: '月次作業時間', en: 'Monthly work hours' },
      viewPermission: 'worktime:view',
      route: (p, applicant) => [
        deptApprovers(
          { 'zh-CN': '作业时间承认人', ja: '作業時間承認者', en: 'Work hours approver' },
          'worktime:approve',
          employeeDept(
            db.workMonths.find((x) => x.id === (p as unknown as WorkMonthPayload).workMonthId)
              ?.employeeId,
          ),
          applicant.id,
        ),
      ],
      onApproved: (payload, request) =>
        approveWorkMonth(payload as unknown as WorkMonthPayload, request),
    },
    // 年末調整の申告（与后台 YearEndApproval 一致）：人事が承認すると確定
    {
      type: YEAR_END_APPROVAL_TYPE,
      name: {
        'zh-CN': '年末调整申告',
        ja: '年末調整の申告',
        en: 'Year-end tax adjustment declaration',
      },
      viewPermission: 'payroll:view',
      route: () => [{ name: hrStep, permission: 'payroll:edit' }],
      onApproved: (payload, request) =>
        confirmYearEnd(payload as unknown as YearEndPayload, request),
    },
    // 経費精算（与后台 ExpenseClaimApproval 一致）：経費精算承認者が承認すると承認済み（経理の確認待ち）
    {
      type: EXPENSE_APPROVAL_TYPE,
      name: { 'zh-CN': '经费精算', ja: '経費精算', en: 'Expense claim' },
      viewPermission: 'expense:view',
      route: (p, applicant) => [
        deptApprovers(
          { 'zh-CN': '经费精算承认人', ja: '経費精算承認者', en: 'Expense approver' },
          'expense:approve',
          employeeDept(
            db.expenses.find((x) => x.id === (p as unknown as ExpensePayload).claimId)?.employeeId,
          ),
          applicant.id,
        ),
      ],
      onApproved: (payload, request) =>
        approveExpense(payload as unknown as ExpensePayload, request),
    },
    // 請求書の確定申請（与后台 InvoiceIssueApproval 一致）：経理担当が承認すると確定
    {
      type: ISSUE_TYPE,
      name: { 'zh-CN': '请求书确认', ja: '請求書確定', en: 'Invoice issue' },
      viewPermission: 'invoice:view',
      route: () => [{ name: accountingStep, permission: 'invoice:issue' }],
      onApproved: (payload, request) => {
        const p = payload as unknown as IssuePayload
        const before = db.invoices.find((i) => i.id === p.invoiceId)
        if (!before || before.status !== 'draft' || before.version !== p.invoiceVersion)
          return mockError(request, MESSAGES.approvalTargetChanged, 409)
        const error = issueError(request, db, before)
        if (error) return error
        const invoice = issued(db, before, system.touched(request))
        db.invoices = db.invoices.map((i) => (i.id === invoice.id ? invoice : i))
        system.audit(request, {
          action: 'invoice.issue',
          targetType: 'invoice',
          targetId: invoice.id,
          before,
          after: invoice,
        })
      },
    },
  ],
})

const DEPTS: [code: string, name: string, parent: string | null, sort: number][] = [
  ['HQ', '本社', null, 0],
  ['ADM', '管理本部', 'HQ', 1],
  ['FIN', '財務経理部', 'ADM', 1],
  ['GA', '総務部', 'ADM', 2],
  ['HR', '人事部', 'ADM', 3],
  ['BIZ', '事業本部', 'HQ', 2],
  ['SS', 'システムソリューション事業部', 'BIZ', 1],
  ['SS1', '第一開発部', 'SS', 1],
  ['SS2', '第二開発部', 'SS', 2],
  ['DS', 'デジタルサービス事業部', 'BIZ', 2],
  ['AI', 'AIソリューション事業部', 'BIZ', 3],
  ['BD', '事業推進部', 'BIZ', 9],
]
/** sort が小さいほど上位（権限ルールの「○○以上」に使う） */
const POSITIONS: [code: string, name: string, sort: number][] = [
  ['P10', '代表取締役社長', 10],
  ['P20', '取締役', 20],
  ['P30', '本部長', 30],
  ['P40', '事業部長', 40],
  ['P50', '部長', 50],
  ['P60', '課長', 60],
  ['P70', '主任', 70],
  ['P80', '一般', 80],
]
type DemoEmployee = [
  code: string,
  type: EmployeeType,
  name: string,
  kana: string,
  romaji: string,
  gender: Gender,
  dept: string,
  position: string | null,
  hireDate: string,
  retireDate: string | null,
  company: string | null,
  station: string,
]
const EMPLOYEES: DemoEmployee[] = [
  [
    'E0001',
    'regular',
    '山田 太郎',
    'ヤマダ タロウ',
    'Taro Yamada',
    'male',
    'HQ',
    'P10',
    '2010-04-01',
    null,
    null,
    '渋谷',
  ],
  [
    'E0002',
    'regular',
    '佐藤 花子',
    'サトウ ハナコ',
    'Hanako Sato',
    'female',
    'HR',
    'P50',
    '2012-04-01',
    null,
    null,
    '新宿',
  ],
  [
    'E0003',
    'regular',
    '鈴木 一郎',
    'スズキ イチロウ',
    'Ichiro Suzuki',
    'male',
    'SS',
    'P40',
    '2015-04-01',
    null,
    null,
    '品川',
  ],
  [
    'E0004',
    'regular',
    '高橋 美咲',
    'タカハシ ミサキ',
    'Misaki Takahashi',
    'female',
    'SS2',
    'P60',
    '2016-04-01',
    null,
    null,
    '池袋',
  ],
  [
    'E0005',
    'regular',
    '田中 健太',
    'タナカ ケンタ',
    'Kenta Tanaka',
    'male',
    'SS1',
    'P70',
    '2018-04-01',
    null,
    null,
    '目黒',
  ],
  [
    'E0006',
    'regular',
    '伊藤 さくら',
    'イトウ サクラ',
    'Sakura Ito',
    'female',
    'GA',
    'P60',
    '2017-10-01',
    null,
    null,
    '恵比寿',
  ],
  [
    'E0007',
    'regular',
    '渡辺 翔',
    'ワタナベ ショウ',
    'Sho Watanabe',
    'male',
    'SS2',
    'P80',
    '2021-04-01',
    null,
    null,
    '中野',
  ],
  [
    'E0008',
    'regular',
    '中村 愛',
    'ナカムラ アイ',
    'Ai Nakamura',
    'female',
    'SS1',
    'P80',
    '2022-04-01',
    null,
    null,
    '大崎',
  ],
  [
    'E0009',
    'contract',
    '小林 大輔',
    'コバヤシ ダイスケ',
    'Daisuke Kobayashi',
    'male',
    'AI',
    'P80',
    '2023-07-01',
    null,
    null,
    '五反田',
  ],
  [
    'E0010',
    'contract',
    '加藤 由美',
    'カトウ ユミ',
    'Yumi Kato',
    'female',
    'FIN',
    'P80',
    '2024-01-15',
    null,
    null,
    '大井町',
  ],
  [
    'E0011',
    'regular',
    '木村 優子',
    'キムラ ユウコ',
    'Yuko Kimura',
    'female',
    'DS',
    'P80',
    '2019-04-01',
    '2025-03-31',
    null,
    '田町',
  ],
  [
    'F0001',
    'freelance',
    '吉田 拓也',
    'ヨシダ タクヤ',
    'Takuya Yoshida',
    'male',
    'SS1',
    null,
    '2024-04-01',
    null,
    null,
    '武蔵小杉',
  ],
  [
    'B0001',
    'partner',
    '山本 直樹',
    'ヤマモト ナオキ',
    'Naoki Yamamoto',
    'male',
    'SS1',
    null,
    '2025-01-06',
    null,
    '株式会社テックパートナーズ',
    '川崎',
  ],
  [
    'B0002',
    'partner',
    '松本 恵',
    'マツモト メグミ',
    'Megumi Matsumoto',
    'female',
    'SS2',
    null,
    '2025-04-01',
    null,
    '株式会社テックパートナーズ',
    '横浜',
  ],
  [
    'B0003',
    'partner',
    '井上 亮',
    'イノウエ リョウ',
    'Ryo Inoue',
    'male',
    'DS',
    null,
    '2025-10-01',
    null,
    '有限会社システムワークス',
    '大宮',
  ],
  [
    'B0004',
    'partner',
    '林 正人',
    'ハヤシ マサト',
    'Masato Hayashi',
    'male',
    'SS1',
    null,
    '2024-01-09',
    '2025-06-30',
    '有限会社システムワークス',
    '千葉',
  ],
]
/** 关联了登录账号的社員 */
const ACCOUNTS: Record<string, string> = {
  E0002: 'hr',
  E0005: 'viewer',
  E0003: 'bucho',
  E0006: 'sysops',
  E0008: 'member',
  E0010: 'keiri',
  B0001: 'bp',
}

/** 权限规则：[部署, 下位を含む, 役職, 以上, 社員種別, ロール, 備考] */
const RULES: [
  dept: string | null,
  includeChildren: boolean,
  position: string | null,
  andAbove: boolean,
  types: EmployeeType[],
  role: string,
  note: string | null,
][] = [
  [null, false, null, false, ['regular', 'contract'], 'basic', '全正社員・契約社員'],
  [null, false, 'P50', true, [], 'approver', null],
  [null, false, 'P50', true, [], 'analytics', null],
  ['HR', true, null, false, [], 'personnel', null],
  ['FIN', true, null, false, [], 'billing', null],
  ['FIN', true, null, false, [], 'payment', null],
  ['FIN', true, null, false, [], 'bank', null],
  ['FIN', true, null, false, [], 'analytics', null],
  ['GA', true, null, false, [], 'system_admin', null],
  ['GA', true, null, false, [], 'calendar', null],
  // 取引先：事業推進部・総務部・財務経理部と事業部長以上
  ['BD', true, null, false, [], 'partner_editor', null],
  ['GA', true, null, false, [], 'partner_editor', null],
  ['FIN', true, null, false, [], 'partner_editor', null],
  [null, false, 'P40', true, [], 'partner_editor', null],
  // 受注：事業本部の課長以上と事業推進部
  ['BIZ', true, 'P60', true, [], 'order_editor', null],
  ['BD', true, null, false, [], 'order_editor', null],
]

const pad = (n: number) => String(n).padStart(2, '0')

/** 业务时区（日本）的今天 */
export const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date())

export const employeeStatus = (retireDate?: string | null) =>
  retireDate && retireDate < today() ? ('retired' as const) : ('active' as const)

function seed() {
  const holidays = seedHolidays()
  const depts: Dept[] = []
  for (const [code, name, parent, sort] of DEPTS) {
    depts.push({
      id: `d-${code}`,
      parentId: parent ? `d-${parent}` : null,
      code,
      name,
      sort,
      version: 0,
      ...seeded(),
    })
  }
  const positions: Position[] = POSITIONS.map(([code, name, sort]) => ({
    id: `p-${code}`,
    code,
    name,
    sort,
    version: 0,
    ...seeded(),
  }))
  const employees: Employee[] = EMPLOYEES.map(
    (
      [
        code,
        type,
        name,
        kana,
        romaji,
        gender,
        dept,
        position,
        hireDate,
        retireDate,
        company,
        station,
      ],
      i,
    ) => {
      const internal = company === null
      const partner = company ? PARTNER_IDS[company] : null
      const username = ACCOUNTS[code] ?? null
      return {
        id: `e-${code}`,
        code,
        type,
        name,
        nameKana: kana,
        nameRomaji: romaji,
        gender,
        // 与后台相同的规则生成
        birthDate:
          type === 'regular' ? `${1980 + ((i * 2) % 20)}-${pad((i % 12) + 1)}-${pad(i + 1)}` : null,
        deptId: `d-${dept}`,
        positionId: position ? `p-${position}` : null,
        partnerId: partner?.id ?? null,
        partnerCode: partner?.code ?? null,
        partnerName: company,
        hireDate,
        retireDate,
        status: employeeStatus(retireDate),
        email: internal ? `${romaji.toLowerCase().replace(' ', '.')}@example.com` : null,
        phone: `090-0000-${String(i + 1).padStart(4, '0')}`,
        postalCode: internal ? '105-0011' : null,
        address: internal ? '東京都港区芝公園4-2-8' : null,
        nearestStation: station,
        userId: username ? `u-${username}` : null,
        username,
        note: null,
        version: 0,
        ...seeded(),
      }
    },
  )
  // 振込口座：先頭の 6 人（与后台演示数据相同，名称は金融機関マスタと同じ）
  const banks: [string, string, string, string][] = [
    ['0001', 'みずほ銀行', '001', '東京営業部'],
    ['0005', '三菱ＵＦＪ銀行', '135', '渋谷'],
    ['0009', '三井住友銀行', '220', '神田駅前'],
    ['9900', 'ゆうちょ銀行', '018', '〇一八'],
  ]
  const bankAccounts: BankAccount[] = employees.slice(0, 6).map((e, i) => {
    const [bankCode, bankName, branchCode, branchName] = banks[i % banks.length]
    return {
      id: `ba-${e.code}`,
      employeeId: e.id,
      bankCode,
      bankName,
      branchCode,
      branchName,
      accountType: 'ordinary',
      accountNumber: String(1234560 + i).padStart(7, '0'),
      accountHolder: e.nameKana,
      version: 0,
      ...seeded(),
    }
  })
  const roleRules: StoredRule[] = RULES.map(
    ([dept, includeChildren, position, positionAndAbove, employeeTypes, role, note], i) => ({
      id: `rr-${i + 1}`,
      deptId: dept ? `d-${dept}` : null,
      includeChildren,
      positionId: position ? `p-${position}` : null,
      positionAndAbove,
      employeeTypes,
      roleId: `r-${role}`,
      note,
      version: 0,
      ...seeded(),
    }),
  )
  const { partners, contacts, partnerBankAccounts } = seedPartners(employees)
  const projects = seedProjects(depts, employees, partners)
  const orders = seedOrders(depts, employees, partners, projects)
  const purchases = seedPurchases(depts, employees, partners, orders, contacts, projects)
  const supplierBills = seedSupplierBills(purchases, partners)
  const employeeName = (id: string) => employees.find((e) => e.id === id)?.name ?? null
  const seededInvoices = seedInvoices({ partners, contacts, orders }, employeeName)
  const payments = seedPayments(seededInvoices)
  const invoices = applyPayments(seededInvoices, payments)
  return {
    depts,
    positions,
    employees,
    bankAccounts,
    roleRules,
    partners,
    contacts,
    partnerBankAccounts,
    projects,
    orders,
    purchases,
    supplierBills,
    supplierPayments: seedSupplierPayments(supplierBills),
    invoices,
    payments,
    company: seedCompany(),
    /** 請求書・注文書の送付記録（新しいものが先頭） */
    deliveries: [] as MockDelivery[],
    holidays,
    /** 削除した休日の日付（祝日の取り込みで再登録しない） */
    deletedHolidayDates: new Set<string>(),
    /** 年休の付与（自動付与は参照時に登録する） */
    leaveGrants: [] as MockLeaveGrant[],
    workMonths: seedWorkMonths(employees, orders, partners, new Set(holidays.map((h) => h.date))),
    expenses: seedExpenses(employees, orders),
    /** 旅費規程 */
    /** 社員の原価単価 */
    costRates: seedCostRates(employees),
    /** プロジェクトの予算（プロジェクト ID → 予算） */
    projectBudgets: seedProjectBudgets(),
    /** 給与マスタ・住民税 */
    ...seedSalaries(employees),
    /** 給与計算の料率・源泉徴収税額表・給与計算（演示の 2026-11 は初回参照時に作る） */
    payrollRates: seedPayrollRates(),
    taxTables: seedTaxTables(),
    payrollRuns: [] as MockPayrollRun[],
    payslips: [] as MockPayslip[],
    payrollSeeded: false,
    /** 年末調整の申告 */
    yearEnds: [] as MockYearEnd[],
    /** 導入前の給与支払実績 */
    priorPayments: [] as MockPriorPayment[],
  }
}

/** 送付記録。メールは送信後しばらく「送信中」、その後「送信済み」とする（mock では SMTP に送らない） */
export type MockDelivery = InvoiceDelivery & {
  resource: 'invoices' | 'purchase-orders'
  targetId: string
}

/** BP の所属会社（取引先）：名称 → ID */
const PARTNER_IDS: Record<string, { id: string; code: string }> = {
  株式会社テックパートナーズ: { id: 'pt-2', code: 'T002' },
  有限会社システムワークス: { id: 'pt-5', code: 'T005' },
}

/** 取引先・先方担当者・振込口座（与后台 DemoDataInitializer.demoPartners 相同） */
function seedPartners(employees: Employee[]) {
  const owner = (code: string) => {
    const e = employees.find((x) => x.code === code)!
    return { ownerId: e.id, owner: { code: e.code, name: e.name } }
  }
  const none = { ownerId: null, owner: null }
  const base = {
    shortName: null,
    nameEn: null,
    shortNameEn: null,
    representative: null,
    corporateNumber: null,
    invoiceNumber: null,
    postalCode: null,
    address: null,
    phone: null,
    fax: null,
    url: null,
    closingDay: null,
    paymentMonth: null,
    paymentDay: null,
    transferFeeBearer: 'ours' as const,
    note: null,
    version: 0,
    ...seeded(),
  }
  const partners: Partner[] = [
    {
      ...base,
      id: 'pt-1',
      code: 'T001',
      name: '株式会社さくらシステムズ',
      nameKana: 'サクラシステムズ',
      shortName: 'さくらシステムズ',
      nameEn: 'Sakura Systems Co., Ltd.',
      shortNameEn: 'Sakura Systems',
      customer: true,
      supplier: false,
      representative: '代表取締役 桜井 誠',
      corporateNumber: '4010001234567',
      invoiceNumber: 'T4010001234567',
      postalCode: '100-0005',
      address: '東京都千代田区丸の内1-1-1',
      phone: '03-1234-5678',
      fax: '03-1234-5679',
      url: 'https://sakura-systems.example.com',
      closingDay: 31,
      paymentMonth: 1,
      paymentDay: 31,
      ...owner('E0003'),
      status: 'active',
      note: '基幹システム保守の継続案件あり',
    },
    {
      ...base,
      id: 'pt-2',
      code: 'T002',
      name: '株式会社テックパートナーズ',
      nameKana: 'テックパートナーズ',
      shortName: 'テックパートナーズ',
      nameEn: 'Tech Partners Inc.',
      shortNameEn: 'Tech Partners',
      customer: false,
      supplier: true,
      representative: '代表取締役 竹内 修',
      corporateNumber: '8010401098765',
      invoiceNumber: 'T8010401098765',
      postalCode: '220-0012',
      address: '神奈川県横浜市西区みなとみらい2-2-1',
      phone: '045-123-4567',
      url: 'https://techpartners.example.com',
      closingDay: 31,
      paymentMonth: 1,
      paymentDay: 31,
      ...owner('E0004'),
      status: 'active',
      note: 'BP（山本さん、松本さん）の所属会社',
    },
    {
      ...base,
      id: 'pt-3',
      code: 'T003',
      name: '東都物産株式会社',
      nameKana: 'トウトブッサン',
      shortName: '東都物産',
      nameEn: 'Toto Bussan Corporation',
      customer: true,
      supplier: true,
      representative: '代表取締役社長 東 健司',
      corporateNumber: '1011101055501',
      invoiceNumber: 'T1011101055501',
      postalCode: '103-0027',
      address: '東京都中央区日本橋2-3-4',
      phone: '03-9876-5432',
      fax: '03-9876-5433',
      closingDay: 20,
      paymentMonth: 1,
      paymentDay: 10,
      ...owner('E0003'),
      status: 'active',
    },
    {
      ...base,
      id: 'pt-4',
      code: 'T004',
      name: '株式会社みらいデータ',
      nameKana: 'ミライデータ',
      customer: true,
      supplier: false,
      corporateNumber: '2020001077777',
      address: '大阪府大阪市北区梅田3-1-1',
      phone: '06-1111-2222',
      ...none,
      status: 'stopped',
      note: '2024 年度で取引終了',
    },
    {
      ...base,
      id: 'pt-5',
      code: 'T005',
      name: '有限会社システムワークス',
      nameKana: 'システムワークス',
      shortName: 'システムワークス',
      customer: false,
      supplier: true,
      representative: '代表取締役 西村 透',
      postalCode: '330-0854',
      address: '埼玉県さいたま市大宮区桜木町1-7-5',
      phone: '048-111-2222',
      closingDay: 31,
      paymentMonth: 2,
      paymentDay: 10,
      transferFeeBearer: 'theirs',
      ...owner('E0004'),
      status: 'active',
      note: 'BP（井上さん）の所属会社',
    },
  ]
  const contact = (
    id: string,
    partnerId: string,
    name: string,
    nameKana: string,
    department: string,
    title: string | null,
    email: string,
    phone: string,
    mobile: string | null,
    primary: boolean,
  ): PartnerContact => ({
    id,
    partnerId,
    name,
    nameKana,
    department,
    title,
    email,
    phone,
    mobile,
    primary,
    note: null,
    version: 0,
    ...seeded(),
  })
  const contacts: PartnerContact[] = [
    contact(
      'pc-1',
      'pt-1',
      '桜井 一郎',
      'サクライ イチロウ',
      '情報システム部',
      '部長',
      'ichiro.sakurai@sakura-systems.example.com',
      '03-1234-5600',
      '090-1111-2222',
      true,
    ),
    contact(
      'pc-2',
      'pt-1',
      '森 由紀',
      'モリ ユキ',
      '情報システム部',
      '主任',
      'yuki.mori@sakura-systems.example.com',
      '03-1234-5601',
      null,
      false,
    ),
    contact(
      'pc-3',
      'pt-2',
      '竹内 美穂',
      'タケウチ ミホ',
      '営業部',
      null,
      'miho.takeuchi@techpartners.example.com',
      '045-123-4500',
      null,
      true,
    ),
  ]
  const partnerBankAccounts: PartnerBankAccount[] = [
    {
      id: 'pba-2',
      partnerId: 'pt-2',
      bankCode: '0005',
      bankName: '三菱ＵＦＪ銀行',
      branchCode: '135',
      branchName: '渋谷',
      accountType: 'checking',
      accountNumber: '7654321',
      accountHolder: 'カ)テツクパートナーズ',
      version: 0,
      ...seeded(),
    },
  ]
  return { partners, contacts, partnerBankAccounts }
}

export const db = {
  ...seed(),
  nextId: 1,
  /** 取引先コードの採番（後台はシーケンス） */
  nextPartnerCode: 6,
  reset() {
    Object.assign(this, seed(), {
      nextId: 1,
      nextPartnerCode: 6,
    })
    system.reset()
  },
}

/** 社员（自社担当 / 营业担当）的编码・姓名・假名：取引先・受注的关键字搜索用（与后台一致，担当者也能搜到） */
export const ownerTexts = (employeeId?: string | null) => {
  const e = db.employees.find((x) => x.id === employeeId)
  return e ? [e.code, e.name, e.nameKana] : []
}

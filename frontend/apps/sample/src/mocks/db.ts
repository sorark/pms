import {
  createSystemMocks,
  labelValueFormFill,
  tableFormFillRows,
  mockError,
  optionLabelSearch,
  seeded,
} from '@sorark/raku/mocks'
import { MESSAGES } from '@/mocks/messages'
import { aiActions, customerOverviewReport, sampleChat } from './ai'
import type { CreditLimitChange } from '@/types/credit-limit'
import {
  CUSTOMER_LEVELS,
  CUSTOMER_STATUSES,
  type Customer,
  type CustomerContact,
} from '@/types/customer'

const NAMES = ['张伟', '王芳', '李娜', '刘洋', '陈静', '杨磊', '赵敏', '黄磊', '周杰', '吴琳']

/** 与后台演示数据一致：信用额度为日元，每 7 个客户有 1 个未设定 */
const demoCreditLimit = (i: number) => (i % 7 === 6 ? null : String(1_000_000 * ((i % 10) + 1)))

/** 与后台演示数据一致：每 3 个客户有 0〜2 个联系人 */
function demoContacts(i: number): CustomerContact[] {
  const no = i + 1
  if (i % 3 === 0)
    return [
      {
        name: `担当者${no}A`,
        title: '部长',
        phone: `03-1234-${String(no).padStart(4, '0')}`,
        email: null,
      },
      { name: `担当者${no}B`, title: null, phone: null, email: `contact${no}@example.com` },
    ]
  if (i % 3 === 1) return [{ name: `担当者${no}A`, title: '课长', phone: null, email: null }]
  return []
}

function seedCustomers(count: number): Customer[] {
  const base = new Date('2026-01-01').getTime()
  return Array.from({ length: count }, (_, i) => ({
    id: String(i + 1),
    name: `${NAMES[i % NAMES.length]}${i + 1}`,
    email: `customer${i + 1}@example.com`,
    level: CUSTOMER_LEVELS[i % CUSTOMER_LEVELS.length],
    status: CUSTOMER_STATUSES[i % 5 === 0 ? 1 : 0],
    creditLimit: demoCreditLimit(i),
    currency: 'JPY',
    contacts: demoContacts(i),
    version: 0,
    ...seeded(new Date(base + i * 86_400_000 * 3).toISOString()),
  }))
}

/** 登录与系统管理接口由框架模拟；数据与后台演示数据一致（admin/admin123、viewer/viewer123） */
export const system = createSystemMocks({
  // 与后台 raku.money.currencies 一致
  currencies: ['JPY'],
  // 与后台 raku.system.user-options-permission 一致：所有登录用户都可以选择负责人
  userOptionsPermission: '',
  // AI 填表：后台默认关闭（raku.ai.enabled）；mock 模式为了演示开启，用「项目名：值」的简单读取代替 AI
  aiFormFill: labelValueFormFill,
  aiFormFillRows: tableFormFillRows,
  // AI 对话：同样只在 mock 模式下演示（按画面名称给出链接；客户的等级 / 状态可以生成修改提案）
  aiChat: (request, lang) => sampleChat(request, lang),
  aiActions: {
    update_customer: (params, request) => aiActions.update_customer(params, request),
  },
  // AI 筛选：按选项名称读取（演示）
  aiSearch: optionLabelSearch,
  aiReports: {
    'customer.overview': {
      permission: 'customer:view',
      fileName: () => `customer-overview-${new Date().toISOString().slice(0, 10)}`,
      run: (params, lang) => customerOverviewReport(params, lang),
    },
  },
  permissionGroups: [
    {
      code: 'customer',
      label: { 'zh-CN': '客户管理', ja: '顧客管理', en: 'Customers' },
      // 分类（角色管理画面的小标题），与菜单组对应
      section: { 'zh-CN': '业务示例', ja: '業務サンプル', en: 'Business demo' },
      permissions: [
        { code: 'customer:view', label: { 'zh-CN': '查看', ja: '閲覧', en: 'View' } },
        { code: 'customer:edit', label: { 'zh-CN': '编辑', ja: '編集', en: 'Edit' } },
        { code: 'customer:approve', label: { 'zh-CN': '承认', ja: '承認', en: 'Approve' } },
      ],
    },
  ],
  roles: [
    {
      code: 'editor',
      name: '编辑',
      description: '可维护客户，可查看用户，可使用 AI 填表',
      permissions: ['customer:view', 'customer:edit', 'system:user:view', 'system:ai:use'],
    },
    { code: 'viewer', name: '访客', description: '只读', permissions: ['customer:view'] },
    {
      code: 'approver',
      name: '承认者',
      description: '承认信用额度变更申请',
      permissions: ['customer:view', 'customer:approve'],
    },
  ],
  users: [
    { username: 'viewer', password: 'viewer123', name: '访客', roles: ['viewer'] },
    ...NAMES.map((name, i) => ({
      username: `user${i + 1}`,
      password: 'viewer123',
      name,
      roles: [i % 3 === 0 ? 'editor' : i === 1 ? 'approver' : 'viewer'],
    })),
  ],
  // 与后台 CreditLimitApproval 一致：customer:edit 确认 → customer:approve 承认，最终承认后更新信用额度
  approvalTypes: [
    {
      type: 'customer.creditLimit',
      name: { 'zh-CN': '信用额度变更', ja: '与信限度額変更', en: 'Credit limit change' },
      viewPermission: 'customer:edit',
      route: () => [
        { name: { 'zh-CN': '确认', ja: '確認', en: 'Review' }, permission: 'customer:edit' },
        { name: { 'zh-CN': '承认', ja: '承認', en: 'Approval' }, permission: 'customer:approve' },
      ],
      onApproved: (payload, request, { snapshot }) => {
        const p = payload as unknown as CreditLimitChange
        const customer = db.customers.find((c) => c.id === p.customerId)
        if (!customer) return mockError(request, MESSAGES.customerNotFound, 404)
        // 申请后额度已被他人修改：不更新（承认人差し戻し）
        if ((snapshot?.creditLimit ?? null) !== (customer.creditLimit ?? null))
          return mockError(request, MESSAGES.approvalTargetChanged, 409)
        Object.assign(customer, {
          creditLimit: p.creditLimit,
          currency: p.currency,
          version: customer.version + 1,
          ...system.touched(request),
        })
      },
    },
  ],
})

export const db = {
  customers: seedCustomers(57),
  nextId: 58,
  reset() {
    this.customers = seedCustomers(57)
    this.nextId = 58
    system.reset()
  },
}

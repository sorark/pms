import { createSystemMocks, seeded } from '@sorark/raku/mocks'
import { CUSTOMER_LEVELS, CUSTOMER_STATUSES, type Customer } from '@/types/customer'

const NAMES = ['张伟', '王芳', '李娜', '刘洋', '陈静', '杨磊', '赵敏', '黄磊', '周杰', '吴琳']

/** 与后台演示数据一致：信用额度为日元，每 7 个客户有 1 个未设定 */
const demoCreditLimit = (i: number) => (i % 7 === 6 ? null : String(1_000_000 * ((i % 10) + 1)))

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
  permissionGroups: [
    {
      code: 'customer',
      label: { 'zh-CN': '客户管理', ja: '顧客管理', en: 'Customers' },
      permissions: [
        { code: 'customer:view', label: { 'zh-CN': '查看', ja: '閲覧', en: 'View' } },
        { code: 'customer:edit', label: { 'zh-CN': '编辑', ja: '編集', en: 'Edit' } },
      ],
    },
  ],
  depts: [{ name: '总部' }, { name: '研发部', parent: '总部' }, { name: '销售部', parent: '总部' }],
  roles: [
    {
      code: 'editor',
      name: '编辑',
      description: '可维护客户，可查看用户',
      permissions: ['customer:view', 'customer:edit', 'system:user:view'],
    },
    { code: 'viewer', name: '访客', description: '只读', permissions: ['customer:view'] },
  ],
  users: [
    { username: 'viewer', password: 'viewer123', name: '访客', roles: ['viewer'], dept: '销售部' },
    ...NAMES.map((name, i) => ({
      username: `user${i + 1}`,
      password: 'viewer123',
      name,
      roles: [i % 3 === 0 ? 'editor' : 'viewer'],
      dept: i % 2 === 0 ? '研发部' : '销售部',
    })),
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

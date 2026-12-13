import { useAuthStore } from '@sorark/raku/core'
import { emptyFormValues, newLine } from '@/components/order/form-values'
import { ordersApi } from '@/services/orders'
import { profitsApi } from '@/services/profits'
import { projectsApi } from '@/services/projects'
import { orderFormSchema } from '@/types/order'
import { projectFormSchema, type ProjectFormInput } from '@/types/project'

function loginAs(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    roles: [],
    permissions: [],
  })
}

const input = (patch: Partial<ProjectFormInput> = {}): ProjectFormInput => ({
  name: 'テストプロジェクト',
  type: 'ses',
  status: 'active',
  partnerId: 'pt-1',
  deptId: 'd-SS1',
  managerId: 'e-E0003',
  startDate: '2026-04-01',
  endDate: '',
  note: '',
  ...patch,
})

describe('プロジェクトフォーム', () => {
  it('社内以外は顧客が必須、社内は顧客を送らない、期間の前後', () => {
    const missing = projectFormSchema.safeParse(input({ partnerId: '' }))
    expect(missing.error?.issues.map((i) => i.path.join('.'))).toEqual(['partnerId'])
    expect(projectFormSchema.parse(input({ type: 'internal' })).partnerId).toBeNull()
    const period = projectFormSchema.safeParse(input({ endDate: '2026-03-31' }))
    expect(period.error?.issues.map((i) => i.path.join('.'))).toEqual(['endDate'])
  })
})

describe('プロジェクト API（MSW）', () => {
  it('一覧・受注数、登録・削除、受注のあるプロジェクトは削除できない', async () => {
    loginAs('member')
    const list = await projectsApi.list({})
    expect(list.total).toBe(7)
    expect(list.list[6]).toMatchObject({ name: 'さくらシステムズ 基幹システム', orderCount: 2 })
    expect((await projectsApi.list({ keyword: 'みらい' })).total).toBe(2)
    await expect(projectsApi.create(projectFormSchema.parse(input()))).rejects.toMatchObject({
      status: 403,
    })

    loginAs('bucho')
    const created = await projectsApi.create(projectFormSchema.parse(input()))
    expect(created.number).toMatch(/^P\d{4}-0008$/)
    expect(created.partner?.name).toBe('株式会社さくらシステムズ')
    await projectsApi.remove(created.id, created.version)

    const withOrders = list.list[6]
    await expect(projectsApi.remove(withOrders.id, withOrders.version)).rejects.toMatchObject({
      status: 409,
    })
  })

  it('受注は社内プロジェクトに登録できず、顧客はプロジェクトの顧客と同じ', async () => {
    loginAs('bucho')
    const order = (projectId: string, partnerId: string) =>
      orderFormSchema.parse({
        ...emptyFormValues({ projectId, partnerId }),
        title: 'テスト',
        startDate: '2026-04-01',
        endDate: '2026-09-30',
        deptId: 'd-SS1',
        ownerId: 'e-E0003',
        lines: [{ ...newLine(), item: 'SE', unitPrice: '800000', quantity: '6' }],
      })
    await expect(ordersApi.create(order('pj-7', 'pt-1'))).rejects.toMatchObject({
      status: 400,
      fieldErrors: { projectId: expect.any(String) },
    })
    await expect(ordersApi.create(order('pj-6', 'pt-1'))).rejects.toMatchObject({
      status: 400,
      fieldErrors: { partnerId: expect.any(String) },
    })
    const created = await ordersApi.create(order('pj-1', 'pt-1'))
    expect(created.project?.name).toBe('さくらシステムズ 基幹システム')
    expect((await ordersApi.list({ projectId: 'pj-1' })).total).toBe(3)
  })

  it('月度粗利をプロジェクト別に集計し、プロジェクトで絞り込める', async () => {
    loginAs('bucho')
    const s = await profitsApi.summary({ from: '2026-10', to: '2026-10', groupBy: 'project' })
    expect(s.rows[0]).toMatchObject({ id: 'pj-1', name: 'さくらシステムズ 基幹システム' })
    const only = await profitsApi.summary({ from: '2026-10', to: '2026-10', projectId: 'pj-6' })
    expect(only.totals[0].amounts.sales).toBe('0')
  })
})

describe('プロジェクトの実績（MSW）', () => {
  it('作業時間・経費は権限のある人だけに返り、受注経由の経費も集計される', async () => {
    loginAs('member')
    const hidden = await projectsApi.actuals('pj-1')
    expect(hidden.work).toBeNull()
    expect(hidden.expenses).toBeNull()

    loginAs('bucho')
    const actuals = await projectsApi.actuals('pj-1')
    expect(actuals.work).not.toBeNull()
    expect(actuals.expenses?.length).toBeGreaterThan(0)
    expect(actuals.expenseTotals?.length).toBeGreaterThan(0)
  })
})

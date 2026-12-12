import { useAuthStore, type ApiError } from '@sorark/raku/core'
import { approvalsApi, notificationsApi } from '@sorark/raku/system'
import { expensesApi } from '@/services/expenses'
import { profitsApi } from '@/services/profits'
import { expenseFormSchema, type ExpenseFormInput, type ExpenseLineInput } from '@/types/expense'

function loginAs(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    roles: [],
    permissions: [],
  })
}

const line = (patch: Partial<ExpenseLineInput> = {}): ExpenseLineInput => ({
  expenseDate: '2026-12-10',
  category: 'transport',
  description: '新宿 → 渋谷',
  payee: 'JR 東日本',
  amount: '200',
  note: '',
  ...patch,
})
const form = (patch: Partial<ExpenseFormInput> = {}) =>
  expenseFormSchema.parse({
    title: '12 月 交通費',
    currency: 'JPY',
    note: '',
    lines: [line(), line({ expenseDate: '2026-12-05', amount: '1300' })],
    files: [],
    version: null,
    ...patch,
  })

async function fails(promise: Promise<unknown>) {
  try {
    await promise
  } catch (e) {
    return e as ApiError
  }
  throw new Error('expected an error')
}

describe('経費精算', () => {
  it('入力の検査：明細 1 行以上、金額は 0 より大きく、JPY は整数', () => {
    const errors = (patch: Partial<ExpenseFormInput>) =>
      expenseFormSchema
        .safeParse({ ...{ title: 'x', currency: 'JPY', lines: [line()] }, ...patch })
        .error?.issues.map((i) => i.path.join('.')) ?? []
    expect(errors({})).toEqual([])
    expect(errors({ lines: [] })).toEqual(['lines'])
    expect(errors({ lines: [line({ amount: '0' })] })).toEqual(['lines.0.amount'])
    expect(errors({ lines: [line({ amount: '10.5' })] })).toEqual(['lines.0.amount'])
  })

  it('本人が入力・申請 → 部長が承認 → 経理が確認。合計は後台で計算、明細は日付順', async () => {
    loginAs('member')
    const created = await expensesApi.create(form())
    expect(created).toMatchObject({
      employeeCode: 'E0008',
      status: 'open',
      totalAmount: '1500',
      firstDate: '2026-12-05',
      lastDate: '2026-12-10',
      editable: true,
      confirmable: false,
    })
    expect(created.lines.map((l) => l.expenseDate)).toEqual(['2026-12-05', '2026-12-10'])

    const request = await expensesApi.submit(created.id, created.version)
    expect(request.summary).toBe(`${created.number} 中村 愛 12 月 交通費 JPY 1500`)
    const pending = await expensesApi.detail(created.id)
    expect(pending).toMatchObject({ status: 'pending', editable: false })
    // 承認中は変更・削除できない
    expect(
      (await fails(expensesApi.update(created.id, form({ version: pending.version })))).status,
    ).toBe(409)
    expect((await fails(expensesApi.remove(created.id, pending.version))).status).toBe(409)

    // 部長：差し戻す → 本人が修正して再申請 → 承認
    loginAs('bucho')
    let detail = await approvalsApi.detail(request.id)
    await approvalsApi.act(request.id, 'return', {
      version: detail.request.version,
      comment: '領収書の日付を確認してください',
    })
    loginAs('member')
    const returned = await expensesApi.detail(created.id)
    expect(returned).toMatchObject({ status: 'returned', editable: true })
    await expensesApi.update(
      created.id,
      form({ version: returned.version, lines: [line({ amount: '400' })] }),
    )
    await expensesApi.resubmit(returned.approval!.id, returned.approval!.version)
    loginAs('bucho')
    detail = await approvalsApi.detail(request.id)
    await approvalsApi.act(request.id, 'approve', { version: detail.request.version })

    // 経理：通知を受けて確認する
    loginAs('keiri')
    const { list: notices } = await notificationsApi.list({})
    expect(notices[0]).toMatchObject({ type: 'expense.approved', link: `/expenses/${created.id}` })
    const approved = await expensesApi.detail(created.id)
    expect(approved).toMatchObject({
      status: 'approved',
      totalAmount: '400',
      confirmable: true,
      approvedByName: '鈴木 一郎',
    })
    const confirmed = await expensesApi.confirm(created.id, approved.version)
    expect(confirmed).toMatchObject({ status: 'confirmed', confirmable: false })
    expect((await fails(expensesApi.confirm(created.id, confirmed.version))).status).toBe(409)
  })

  it('経理の差し戻し：理由を本人に通知し、再び入力できる', async () => {
    loginAs('keiri')
    const { list } = await expensesApi.list({ page: 1, pageSize: 20, status: 'approved' })
    const trip = list.find((c) => c.title === '大阪出張（採用説明会）')!
    expect(trip).toMatchObject({ employeeCode: 'E0002', totalAmount: '42240' })
    const reopened = await expensesApi.returnToApplicant(trip.id, {
      version: trip.version,
      reason: '宿泊費の領収書を添付してください',
    })
    expect(reopened).toMatchObject({ status: 'open', approvedByName: null })

    loginAs('hr')
    const { list: notices } = await notificationsApi.list({})
    expect(notices[0]).toMatchObject({ type: 'expense.returned', link: `/expenses/${trip.id}` })
    expect((await expensesApi.detail(trip.id)).editable).toBe(true)
  })

  it('閲覧範囲：参照権限がなければ自分の分だけ。BP は申請できない', async () => {
    loginAs('member')
    const mine = await expensesApi.list({ page: 1, pageSize: 20 })
    expect(new Set(mine.list.map((c) => c.employeeCode))).toEqual(new Set(['E0008']))
    loginAs('keiri')
    const others = (await expensesApi.list({ page: 1, pageSize: 20 })).list.filter(
      (c) => c.employeeCode !== 'E0008',
    )
    expect(others.length).toBeGreaterThan(0)
    loginAs('member')
    expect((await fails(expensesApi.detail(others[0].id))).status).toBe(403)

    loginAs('bp')
    expect((await fails(expensesApi.create(form()))).status).toBe(400)
  })

  it('経理：確認済みを支払登録 → 全銀データ（申請者ごと）→ 取消すと確認済みに戻る', async () => {
    loginAs('keiri')
    const { list } = await expensesApi.list({ page: 1, pageSize: 20, status: 'confirmed' })
    const transport = list.find((c) => c.title === '11 月 客先訪問の交通費')!
    expect(transport.lines[0]).toMatchObject({ orderTitle: '基幹システム保守・開発支援' })

    // 確認済み以外は支払登録できない
    const approved = (await expensesApi.list({ page: 1, pageSize: 20, status: 'approved' })).list[0]
    expect(
      (await fails(expensesApi.pay({ ids: [transport.id, approved.id], paidOn: '2026-12-25' })))
        .status,
    ).toBe(409)

    expect(await expensesApi.pay({ ids: [transport.id], paidOn: '2026-12-25' })).toEqual({
      count: 1,
    })
    const paid = await expensesApi.detail(transport.id)
    expect(paid).toMatchObject({ status: 'paid', paidOn: '2026-12-25', paidByName: '加藤 由美' })
    const text = await (await expensesApi.zengin([transport.id])).text()
    const rows = text.split('\r\n')
    expect(rows[1].slice(80, 91)).toBe('0000001520' + '0')
    expect(rows[2]).toMatch(/^8000001000000001520/)
    // 支払済みでないものは全銀データにできない
    expect((await fails(expensesApi.zengin([approved.id]))).status).toBe(400)

    const canceled = await expensesApi.cancelPayment(paid.id, paid.version)
    expect(canceled).toMatchObject({ status: 'confirmed', paidOn: null })

    loginAs('viewer')
    const { list: notices } = await notificationsApi.list({})
    expect(notices[0]).toMatchObject({ type: 'expense.paid', link: `/expenses/${transport.id}` })
  })

  it('受注に関連付けた経費は月度粗利の原価（利用日の月）に入る', async () => {
    loginAs('keiri')
    const nov = await profitsApi.summary({ from: '2026-11', to: '2026-11', groupBy: 'order' })
    expect(nov.totals[0].amounts.cost).toBe('1520')
    expect(nov.rows[0]).toMatchObject({ name: '基幹システム保守・開発支援' })
  })
})

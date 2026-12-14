import { useAuthStore } from '@sorark/raku/core'
import { payrollApi } from '@/services/payroll'

function loginAs(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    roles: [],
    permissions: [],
  })
}

async function status(promise: Promise<unknown>) {
  try {
    await promise
    return 200
  } catch (e) {
    return (e as { status: number }).status
  }
}

describe('給与計算', () => {
  it('演示の 2026-11 は下書きで、各明細の差引支給額 = 総支給額 − 控除合計', async () => {
    loginAs('hr')
    const runs = await payrollApi.runs({ page: 1, pageSize: 10 })
    const run = runs.list.find((r) => r.month === '2026-11')!
    expect(run.status).toBe('draft')
    expect(run.payDate).toBe('2026-12-25')
    const detail = await payrollApi.run(run.id)
    expect(detail.payslips.length).toBeGreaterThan(0)
    for (const p of detail.payslips)
      expect(Number(p.net)).toBe(Number(p.gross) - Number(p.deductions))
    // 2026-10 から昇給した E0005 の基本給
    const tanaka = detail.payslips.find((p) => p.code === 'E0005')!
    const slip = await payrollApi.payslip(run.id, tanaka.id)
    expect(slip.lines.find((l) => l.code === 'BASE')?.amount).toBe('300000')
    expect(slip.lines.some((l) => l.code === 'INCOME_TAX')).toBe(true)
  })

  it('作成・重複・確定後の変更不可・差し戻し・削除', async () => {
    loginAs('hr')
    const created = await payrollApi.createRun({ month: '2026-10', payDate: null, note: null })
    expect(created.run.payDate).toBe('2026-11-25')
    expect(
      await status(payrollApi.createRun({ month: '2026-10', payDate: null, note: null })),
    ).toBe(409)
    const confirmed = await payrollApi.confirm(created.run.id, created.run.version)
    expect(confirmed.run.status).toBe('confirmed')
    expect(
      await status(
        payrollApi.updateRun(created.run.id, {
          payDate: '2026-11-20',
          version: confirmed.run.version,
        }),
      ),
    ).toBe(409)
    const reopened = await payrollApi.reopen(created.run.id, confirmed.run.version)
    expect(reopened.run.status).toBe('draft')
    await payrollApi.removeRun(created.run.id, reopened.run.version)
    expect(await status(payrollApi.run(created.run.id))).toBe(404)
  })

  it('明細の手修正は adjusted になり、再計算で戻る', async () => {
    loginAs('hr')
    const run = (await payrollApi.runs({})).list.find((r) => r.month === '2026-11')!
    const first = (await payrollApi.run(run.id)).payslips[0]
    const slip = await payrollApi.payslip(run.id, first.id)
    const lines = slip.lines.map((l) => ({
      kind: l.kind,
      code: l.code,
      name: l.name,
      amount: l.code === 'BASE' ? String(Number(l.amount) + 1000) : l.amount,
      taxable: l.taxable,
    }))
    const adjusted = await payrollApi.adjustPayslip(run.id, slip.id, {
      lines,
      version: slip.version,
    })
    expect(adjusted.adjusted).toBe(true)
    expect(Number(adjusted.gross)).toBe(Number(slip.gross) + 1000)
    const back = await payrollApi.recalculatePayslip(run.id, slip.id, adjusted.version)
    expect(back.adjusted).toBe(false)
    expect(back.gross).toBe(slip.gross)
  })

  it('権限のない人は 403', async () => {
    loginAs('bucho')
    expect(await status(payrollApi.runs({}))).toBe(403)
    expect(await status(payrollApi.rates())).toBe(403)
  })

  it('本人の明細は確定後だけ見え、他人の明細は見えない', async () => {
    loginAs('hr')
    const run = (await payrollApi.runs({})).list.find((r) => r.month === '2026-11')!
    const slips = (await payrollApi.run(run.id)).payslips
    const mine = slips.find((p) => p.code === 'E0005')!
    const other = slips.find((p) => p.code === 'E0001')!
    loginAs('viewer')
    expect(await payrollApi.mine()).toEqual([])
    expect(await status(payrollApi.myPayslip(mine.id))).toBe(404)

    loginAs('hr')
    await payrollApi.confirm(run.id, run.version)
    loginAs('viewer')
    const rows = await payrollApi.mine()
    expect(rows.map((r) => [r.month, r.payDate])).toEqual([['2026-11', '2026-12-25']])
    const slip = await payrollApi.myPayslip(mine.id)
    expect(slip.warnings).toEqual([])
    expect(slip.net).toBe(rows[0].net)
    expect(await status(payrollApi.myPayslip(other.id))).toBe(404)
    // 人事向けの PDF・全銀データは使えない
    expect(await status(payrollApi.payslipPdf(run.id, mine.id))).toBe(403)
    expect(await status(payrollApi.zengin(run.id))).toBe(403)
  })
})

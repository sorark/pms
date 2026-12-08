import { http, HttpResponse } from 'msw'
import { db, system } from '@/mocks/db'
import { applyPayments, tokyoToday } from '@/mocks/invoice-data'
import { sumAmounts } from '@/mocks/order-data'
import type { Aging, ReceivableRow, ReceivableSummary } from '@/types/receivable'

const API = '*/api'
const DAY = 86_400_000

const zero = (): Aging => ({
  notDue: '0',
  overdue30: '0',
  overdue60: '0',
  overdueOver60: '0',
  total: '0',
})
const add = (a: Aging, b: Aging): Aging => ({
  notDue: sumAmounts([a.notDue, b.notDue]),
  overdue30: sumAmounts([a.overdue30, b.overdue30]),
  overdue60: sumAmounts([a.overdue60, b.overdue60]),
  overdueOver60: sumAmounts([a.overdueOver60, b.overdueOver60]),
  total: sumAmounts([a.total, b.total]),
})

/** 売掛金残高（与后台 ReceivableService.summary 相同的区分：期限内 / 1〜30 / 31〜60 / 61 日以上） */
export function receivableSummary(): ReceivableSummary {
  const today = tokyoToday()
  const rows = new Map<string, ReceivableRow>()
  for (const i of applyPayments(db.invoices, db.payments)) {
    if (i.status !== 'issued' || Number(i.balance) <= 0) continue
    const days = (Date.parse(today) - Date.parse(i.dueDate)) / DAY
    const bucket =
      days <= 0 ? 'notDue' : days <= 30 ? 'overdue30' : days <= 60 ? 'overdue60' : 'overdueOver60'
    const aging = { ...zero(), [bucket]: i.balance, total: i.balance }
    const partner = db.partners.find((p) => p.id === i.partnerId)
    const key = `${i.partnerId}-${i.currency}`
    const current = rows.get(key)
    rows.set(key, {
      partnerId: i.partnerId,
      partnerCode: partner?.code ?? '',
      partnerName: partner?.name ?? '',
      currency: i.currency,
      invoiceCount: (current?.invoiceCount ?? 0) + 1,
      oldestDueDate:
        current && current.oldestDueDate < i.dueDate ? current.oldestDueDate : i.dueDate,
      aging: add(current?.aging ?? zero(), aging),
    })
  }
  const list = [...rows.values()].sort(
    (a, b) =>
      Number(b.aging.total) - Number(a.aging.total) || a.partnerCode.localeCompare(b.partnerCode),
  )
  const totals = new Map<string, ReceivableSummary['totals'][number]>()
  for (const r of list) {
    const t = totals.get(r.currency)
    totals.set(r.currency, {
      currency: r.currency,
      invoiceCount: (t?.invoiceCount ?? 0) + r.invoiceCount,
      aging: add(t?.aging ?? zero(), r.aging),
    })
  }
  return { asOf: today, rows: list, totals: [...totals.values()] }
}

/** 売掛金残高（与后台 ReceivableController 相同） */
export const receivableHandlers = [
  http.get(`${API}/receivables`, ({ request }) => {
    const denied = system.authorize(request, 'invoice:view')
    if (denied) return denied
    return HttpResponse.json(receivableSummary())
  }),
  http.post(`${API}/receivables/export`, ({ request }) => {
    const denied = system.authorize(request, 'invoice:view')
    if (denied) return denied
    return system.submitJob(request, {
      type: 'receivable.export',
      title: { 'zh-CN': '导出売掛金残高', ja: '売掛金残高の出力', en: 'Export receivables' },
      durationMs: 800,
      run: (lang) => {
        const s = receivableSummary()
        const head = {
          'zh-CN':
            '取引先代码,取引先,币种,件数,最早支付期限,未到期,逾期1〜30天,逾期31〜60天,逾期61天以上,合计',
          ja: '取引先コード,取引先,通貨,件数,最古の支払期限,期限内,1〜30日超過,31〜60日超過,61日以上超過,合計',
          en: 'Partner code,Partner,Currency,Invoices,Oldest due date,Not due,1-30 days overdue,31-60 days overdue,61+ days overdue,Total',
        }[lang]
        const total = { 'zh-CN': '合计', ja: '合計', en: 'Total' }[lang]
        const amounts = (a: Aging) => [a.notDue, a.overdue30, a.overdue60, a.overdueOver60, a.total]
        const lines = [
          head,
          ...s.rows.map((r) =>
            [
              r.partnerCode,
              r.partnerName,
              r.currency,
              r.invoiceCount,
              r.oldestDueDate,
              ...amounts(r.aging),
            ].join(','),
          ),
          ...s.totals.map((x) =>
            [total, '', x.currency, x.invoiceCount, '', ...amounts(x.aging)].join(','),
          ),
        ]
        return {
          file: {
            name: `receivables-${s.asOf.replaceAll('-', '')}.csv`,
            content: '﻿' + lines.join('\r\n') + '\r\n',
            contentType: 'text/csv',
          },
          message: {
            'zh-CN': `已导出 ${s.rows.length} 行（基准日 ${s.asOf}）`,
            ja: `${s.rows.length} 行を出力しました（基準日 ${s.asOf}）`,
            en: `Exported ${s.rows.length} row(s) as of ${s.asOf}`,
          }[lang],
        }
      },
    })
  }),
]

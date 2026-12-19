import { costLines } from './expense-data'
import { http, HttpResponse } from 'msw'
import { mockError } from '@sorark/raku/mocks'
import { currentMonth, shiftMonth } from '@/components/invoice/form-values'
import { db, system } from '@/mocks/db'
import { MESSAGES } from '@/mocks/messages'
import type { ProfitAmounts, ProfitRow, ProfitSummary } from '@/types/profit'
import { MAX_PROFIT_MONTHS } from '@/types/profit'

const API = '*/api'
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/

/** 粗利・粗利率（与后台 ProfitService.amounts 相同：粗利率は小数 1 位で四捨五入、売上 0 は null） */
function amounts(sales: number, cost: number): ProfitAmounts {
  const profit = sales - cost
  return {
    sales: String(sales),
    cost: String(cost),
    profit: String(profit),
    rate: sales === 0 ? null : (Math.round((profit * 1000) / sales) / 10).toFixed(1),
  }
}

/** 部署とその下位部署 */
function subtree(id: string) {
  const result = new Set([id])
  let added = true
  while (added) {
    added = false
    for (const d of db.depts)
      if (d.parentId && result.has(d.parentId) && !result.has(d.id)) {
        result.add(d.id)
        added = true
      }
  }
  return result
}

interface Line {
  month: string
  currency: string
  deptId: string | null
  orderId: string | null
  /** 受注を経由しないプロジェクト（経費のみ） */
  projectId?: string | null
  sales: number
  cost: number
}

/** 月度粗利（与后台 ProfitService.summary 相同） */
/** 受注 → プロジェクト（受注のない原価はプロジェクトなし） */
const projectOf = (orderId: string | null) =>
  (orderId && db.orders.find((o) => o.id === orderId)?.projectId) || null

export function profitSummary(q: Record<string, string | null>): ProfitSummary | string {
  const to = q.to || currentMonth()
  const from = q.from || shiftMonth(to, -11)
  if (!MONTH.test(to) || !MONTH.test(from)) return 'badRequest'
  if (from > to) return 'range'
  if (shiftMonth(from, MAX_PROFIT_MONTHS - 1) < to) return 'rangeMax'
  const groupBy = q.groupBy || 'dept'
  if (groupBy !== 'dept' && groupBy !== 'order' && groupBy !== 'project') return 'badRequest'
  const depts = q.deptId ? subtree(q.deptId) : null
  const inRange = (m: string) => m >= from && m <= to
  const lines: Line[] = [
    ...db.invoices
      .filter((i) => i.status === 'issued' && inRange(i.billingMonth))
      .map((i) => ({
        month: i.billingMonth,
        currency: i.currency,
        deptId: db.orders.find((o) => o.id === i.orderId)?.deptId ?? null,
        orderId: i.orderId ?? null,
        sales: Number(i.subtotal),
        cost: 0,
      })),
    ...db.supplierBills
      .filter((b) => b.status === 'confirmed' && inRange(b.billingMonth))
      .map((b) => {
        const po = db.purchases.find((p) => p.id === b.purchaseOrderId)
        return {
          month: b.billingMonth,
          currency: b.currency,
          deptId: po?.deptId ?? null,
          orderId: po?.salesOrderId ?? null,
          projectId: po?.salesOrderId ? null : (po?.projectId ?? null),
          sales: 0,
          cost: Number(b.subtotal),
        }
      }),
    // 受注・プロジェクトに関連付けた経費（経理確認済み・支払済み、税込）は利用日の月の原価。
    // 部署は受注の部署、受注がなければプロジェクトの部署
    ...db.expenses
      .filter((c) => c.stage === 'confirmed' || c.stage === 'paid')
      .flatMap((c) =>
        costLines(c)
          .filter((l) => (l.orderId || l.projectId) && inRange(l.date.slice(0, 7)))
          .map((l) => ({
            month: l.date.slice(0, 7),
            currency: c.currency,
            deptId:
              (l.orderId
                ? db.orders.find((o) => o.id === l.orderId)?.deptId
                : db.projects.find((p) => p.id === l.projectId)?.deptId) ?? null,
            orderId: l.orderId ?? null,
            projectId: l.orderId ? null : l.projectId,
            sales: 0,
            cost: Number(l.amount),
          })),
      ),
  ]
    .filter((l: Line) => !depts || (l.deptId && depts.has(l.deptId)))
    .filter((l: Line) => !q.projectId || (l.projectId ?? projectOf(l.orderId)) === q.projectId)

  const sum = (list: Line[]) => list.reduce((s, l) => [s[0] + l.sales, s[1] + l.cost], [0, 0])
  const currencies = [...new Set(lines.map((l) => l.currency))].sort()
  if (currencies.length === 0) currencies.push('JPY')
  const months: ProfitSummary['months'] = []
  for (let m = from; m <= to; m = shiftMonth(m, 1))
    for (const c of currencies) {
      const [s, k] = sum(lines.filter((l) => l.month === m && l.currency === c))
      months.push({ month: m, currency: c, amounts: amounts(s, k) })
    }
  const groups = new Map<string, Line[]>()
  for (const l of lines) {
    const id =
      groupBy === 'dept'
        ? l.deptId
        : groupBy === 'project'
          ? (l.projectId ?? projectOf(l.orderId))
          : l.orderId
    const key = `${id ?? ''}|${l.currency}`
    groups.set(key, [...(groups.get(key) ?? []), l])
  }
  const rows: ProfitRow[] = [...groups.entries()].map(([key, list]) => {
    const [id, currency] = key.split('|')
    const [s, k] = sum(list)
    const named =
      groupBy === 'dept'
        ? db.depts.find((d) => d.id === id)
        : groupBy === 'project'
          ? (() => {
              const p = db.projects.find((x) => x.id === id)
              return p && { code: p.number, name: p.name }
            })()
          : (() => {
              const o = db.orders.find((x) => x.id === id)
              return o && { code: o.number, name: o.title }
            })()
    return {
      id: id || null,
      code: named?.code ?? null,
      name: named?.name ?? null,
      currency,
      amounts: amounts(s, k),
    }
  })
  rows.sort(
    (a, b) =>
      Number(b.amounts.profit) - Number(a.amounts.profit) ||
      (a.code ?? '￿').localeCompare(b.code ?? '￿'),
  )
  const totals = currencies.map((c) => {
    const [s, k] = sum(lines.filter((l) => l.currency === c))
    return { currency: c, amounts: amounts(s, k) }
  })
  return { from, to, groupBy, months, rows, totals }
}

function query(request: Request) {
  const p = new URL(request.url).searchParams
  return Object.fromEntries(
    ['from', 'to', 'groupBy', 'deptId', 'projectId'].map((k) => [k, p.get(k)]),
  )
}

function failed(request: Request, result: string) {
  if (result === 'range') return mockError(request, MESSAGES.profitRange, 400, 'from')
  if (result === 'rangeMax') return mockError(request, MESSAGES.profitRangeMax, 400, 'from')
  return mockError(request, MESSAGES.badRequest, 400)
}

/** 月度粗利（与后台 ProfitController 相同） */
export const profitHandlers = [
  http.get(`${API}/profits`, ({ request }) => {
    const denied = system.authorize(request, 'profit:view')
    if (denied) return denied
    const s = profitSummary(query(request))
    return typeof s === 'string' ? failed(request, s) : HttpResponse.json(s)
  }),
  http.post(`${API}/profits/export`, ({ request }) => {
    const denied = system.authorize(request, 'profit:view')
    if (denied) return denied
    const q = query(request)
    const first = profitSummary(q)
    if (typeof first === 'string') return failed(request, first)
    return system.submitJob(request, {
      type: 'profit.export',
      title: { 'zh-CN': '导出月度粗利', ja: '月次粗利の出力', en: 'Export gross profit' },
      durationMs: 800,
      run: (lang) => {
        const s = profitSummary(q) as ProfitSummary
        const L = {
          'zh-CN': [
            '区分,月 / 代码,名称,币种,売上,原価,粗利,粗利率（%）',
            '月',
            '部门',
            '受注',
            '（无）',
            '合计',
            '项目',
          ],
          ja: [
            '区分,月 / コード,名称,通貨,売上,原価,粗利,粗利率（%）',
            '月',
            '部署',
            '受注',
            '（なし）',
            '合計',
            'プロジェクト',
          ],
          en: [
            'Type,Month / code,Name,Currency,Sales,Cost,Gross profit,Margin (%)',
            'Month',
            'Department',
            'Sales order',
            '(none)',
            'Total',
            'Project',
          ],
        }[lang]
        const v = (a: ProfitAmounts) => [a.sales, a.cost, a.profit, a.rate ?? '']
        const lines = [
          L[0],
          ...s.months.map((m) => [L[1], m.month, '', m.currency, ...v(m.amounts)].join(',')),
          ...s.rows.map((r) =>
            [
              s.groupBy === 'dept' ? L[2] : s.groupBy === 'project' ? L[6] : L[3],
              r.code ?? L[4],
              r.name ?? '',
              r.currency,
              ...v(r.amounts),
            ].join(','),
          ),
          ...s.totals.map((x) =>
            [L[5], `${s.from}〜${s.to}`, '', x.currency, ...v(x.amounts)].join(','),
          ),
        ]
        return {
          file: {
            name: `profits-${s.from.replace('-', '')}-${s.to.replace('-', '')}.csv`,
            content: '﻿' + lines.join('\r\n') + '\r\n',
            contentType: 'text/csv',
          },
          message: {
            'zh-CN': `已导出 ${s.from}〜${s.to} 的粗利`,
            ja: `${s.from}〜${s.to} の粗利を出力しました`,
            en: `Exported the gross profit for ${s.from} to ${s.to}`,
          }[lang],
        }
      },
    })
  }),
]

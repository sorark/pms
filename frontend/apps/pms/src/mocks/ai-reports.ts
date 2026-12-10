import { db } from '@/mocks/db'

type Lang = 'zh-CN' | 'ja' | 'en'

const TEXT = {
  'zh-CN': {
    note: '（mock 模式的演示：数字来自 mock 数据，不是 AI 写的。）',
    monthly: (m: string) => `# 月度经营报告（${m}）`,
    receivables: '# 売掛金报告',
    staffing: '# 人员报告',
    orders: '受注件数',
    invoices: '请求书件数',
    unpaid: '未结清的请求书',
    employees: '社员人数',
  },
  ja: {
    note: '（mock モードのデモ：数字は mock データから作成したもので、AI が書いたものではありません。）',
    monthly: (m: string) => `# 月次経営レポート（${m}）`,
    receivables: '# 売掛金レポート',
    staffing: '# 人員レポート',
    orders: '受注件数',
    invoices: '請求書件数',
    unpaid: '未消込の請求書',
    employees: '社員数',
  },
  en: {
    note: '(Mock mode demo: the numbers come from the mock data; this was not written by AI.)',
    monthly: (m: string) => `# Monthly business report (${m})`,
    receivables: '# Receivables report',
    staffing: '# Staffing report',
    orders: 'Orders',
    invoices: 'Invoices',
    unpaid: 'Invoices not fully paid',
    employees: 'Employees',
  },
} as const

const lastMonth = () => {
  const d = new Date()
  d.setDate(1)
  d.setMonth(d.getMonth() - 1)
  return d.toISOString().slice(0, 7)
}

/** mock 模式下代替 AI 报告草稿（与后台的 pms.monthly / pms.receivables / pms.staffing 对应） */
export const aiReports = {
  'pms.monthly': {
    permission: 'invoice:view',
    fileName: (params: Record<string, unknown>) =>
      `monthly-report-${(params.month as string | undefined) ?? lastMonth()}`,
    run: (params: Record<string, unknown>, lang: Lang) => {
      const T = TEXT[lang]
      const month = (params.month as string | undefined) ?? lastMonth()
      return [
        T.monthly(month),
        `- ${T.orders}: ${db.orders.length}`,
        `- ${T.invoices}: ${db.invoices.filter((i) => i.billingMonth === month).length}`,
        T.note,
      ].join('\n\n')
    },
  },
  'pms.receivables': {
    permission: 'invoice:view',
    fileName: () => `receivables-report-${new Date().toISOString().slice(0, 10)}`,
    run: (_params: Record<string, unknown>, lang: Lang) => {
      const T = TEXT[lang]
      const unpaid = db.invoices.filter((i) => i.status === 'issued' && i.paymentStatus !== 'paid')
      return [T.receivables, `- ${T.unpaid}: ${unpaid.length}`, T.note].join('\n\n')
    },
  },
  'pms.staffing': {
    permission: 'employee:view',
    fileName: () => `staffing-report-${new Date().toISOString().slice(0, 10)}`,
    run: (_params: Record<string, unknown>, lang: Lang) => {
      const T = TEXT[lang]
      return [T.staffing, `- ${T.employees}: ${db.employees.length}`, T.note].join('\n\n')
    },
  },
}

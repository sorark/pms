import { http } from 'msw'
import { mockError, type Lang, type Localized } from '@sorark/raku/mocks'
import { CUSTOMER_LEVELS, CUSTOMER_STATUSES } from '@/types/customer'
import { db, system } from '@/mocks/db'

const API = '*/api'

/** CSV 的一个值（与后台 CsvWriter 一致：必要时加引号） */
const cell = (v: unknown) => {
  const s = v == null ? '' : String(v)
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}
const csv = (rows: unknown[][]) =>
  '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'

const HEADERS: Record<Lang, string[]> = {
  'zh-CN': ['名称', '邮箱', '等级', '状态', '信用额度', '币种', '最后更新', '更新人'],
  ja: [
    '名称',
    'メールアドレス',
    'ランク',
    'ステータス',
    '与信限度額',
    '通貨',
    '最終更新',
    '更新者',
  ],
  en: [
    'Name',
    'Email',
    'Level',
    'Status',
    'Credit limit',
    'Currency',
    'Last updated',
    'Updated by',
  ],
}

const T = {
  exportTitle: { 'zh-CN': '客户导出', ja: '顧客エクスポート', en: 'Customer export' },
  importTitle: { 'zh-CN': '客户导入', ja: '顧客インポート', en: 'Customer import' },
  mailTitle: { 'zh-CN': '发送邮件', ja: 'メール送信', en: 'Send email' },
  mailSent: (to: string): Localized => ({
    'zh-CN': `已发送给 ${to}`,
    ja: `${to} に送信しました`,
    en: `Sent to ${to}`,
  }),
  exported: (n: number): Localized => ({
    'zh-CN': `已导出 ${n} 件客户`,
    ja: `${n} 件の顧客をエクスポートしました`,
    en: `${n} customers exported`,
  }),
  imported: (ok: number, ng: number): Localized => ({
    'zh-CN': `成功 ${ok} 件，失败 ${ng} 件`,
    ja: `成功 ${ok} 件、失敗 ${ng} 件`,
    en: `${ok} imported, ${ng} failed`,
  }),
  errorHeader: { 'zh-CN': ['行号', '错误'], ja: ['行', 'エラー'], en: ['Line', 'Error'] },
  invalid: {
    'zh-CN': '名称、邮箱、等级或状态不正确',
    ja: '名称・メールアドレス・ランク・ステータスのいずれかが正しくありません',
    en: 'Invalid name, email, level or status',
  },
  emailExists: {
    'zh-CN': '邮箱已存在',
    ja: 'このメールアドレスは既に使用されています',
    en: 'Email already exists',
  },
}

/** 简单的 CSV 解析（模拟用：不支持引号内换行） */
function parseCsv(text: string) {
  return text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line, i) => ({ line: i + 1, cells: line.match(/("([^"]|"")*"|[^,]*)(,|$)/g) ?? [] }))
    .filter((r) => r.cells.join('').trim() !== '')
    .map((r) => ({
      line: r.line,
      cells: r.cells.map((c) =>
        c
          .replace(/,$/, '')
          .replace(/^"(.*)"$/s, '$1')
          .replaceAll('""', '"')
          .trim(),
      ),
    }))
}

/** 客户导出、导入（后台任务）的模拟 */
export const jobHandlers = [
  http.post(`${API}/customers/export`, async ({ request }) => {
    const denied = system.authorize(request, 'customer:view')
    if (denied) return denied
    const { keyword, level, status } = (await request.json()) as Record<string, string | undefined>
    return system.submitJob(request, {
      type: 'customer.export',
      title: T.exportTitle,
      durationMs: 2500,
      run: (lang) => {
        const kw = keyword?.toLowerCase()
        const list = db.customers.filter(
          (c) =>
            (!kw || c.name.toLowerCase().includes(kw) || c.email.includes(kw)) &&
            (!level || c.level === level) &&
            (!status || c.status === status),
        )
        const rows = list.map((c) => [
          c.name,
          c.email,
          c.level,
          c.status,
          c.creditLimit,
          c.currency,
          c.updatedAt.slice(0, 19).replace('T', ' '),
          c.updatedByName,
        ])
        return {
          message: T.exported(list.length)[lang],
          file: { name: 'customers.csv', content: csv([HEADERS[lang], ...rows]) },
        }
      },
    })
  }),

  http.post(`${API}/customers/import`, async ({ request }) => {
    const denied = system.authorize(request, 'customer:edit')
    if (denied) return denied
    const { fileId } = (await request.json()) as { fileId: string }
    const file = system.state.files.get(fileId)
    if (!file) return mockError(request, 'notFound', 404)
    const created = system.created(request)
    return system.submitJob(request, {
      type: 'customer.import',
      title: T.importTitle,
      run: async (lang) => {
        const [, ...rows] = parseCsv(await file.blob.text())
        const errors: unknown[][] = []
        for (const { line, cells } of rows) {
          const [name = '', email = '', level = '', status = '', creditLimit = ''] = cells
          if (
            name.length < 2 ||
            !email.includes('@') ||
            !(CUSTOMER_LEVELS as readonly string[]).includes(level) ||
            !(CUSTOMER_STATUSES as readonly string[]).includes(status)
          ) {
            errors.push([line, T.invalid[lang]])
          } else if (db.customers.some((c) => c.email === email)) {
            errors.push([line, T.emailExists[lang]])
          } else {
            db.customers.unshift({
              id: String(db.nextId++),
              name,
              email,
              level: level as (typeof CUSTOMER_LEVELS)[number],
              status: status as (typeof CUSTOMER_STATUSES)[number],
              creditLimit: creditLimit.replaceAll(',', '') || null,
              currency: 'JPY',
              contacts: [],
              version: 0,
              ...created,
            })
          }
        }
        return {
          message: T.imported(rows.length - errors.length, errors.length)[lang],
          file: errors.length
            ? { name: 'customer-import-errors.csv', content: csv([T.errorHeader[lang], ...errors]) }
            : undefined,
        }
      },
    })
  }),

  // 发送邮件（mock 不真正发送）
  http.post(`${API}/customers/:id/mail`, ({ params, request }) => {
    const denied = system.authorize(request, 'customer:edit')
    if (denied) return denied
    const customer = db.customers.find((c) => c.id === params.id)
    if (!customer) return mockError(request, 'notFound', 404)
    return system.submitJob(request, {
      type: 'raku.mail',
      title: T.mailTitle,
      durationMs: 800,
      run: (lang) => ({ message: T.mailSent(customer.email)[lang] }),
    })
  }),
]

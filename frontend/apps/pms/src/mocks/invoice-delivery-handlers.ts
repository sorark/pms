import { delay, http, HttpResponse } from 'msw'
import { mockError } from '@sorark/raku/mocks'
import { db, system, type MockDelivery } from '@/mocks/db'
import { tokyoToday } from '@/mocks/invoice-data'
import { MESSAGES } from '@/mocks/messages'
import { DEFAULT_MAIL_BODY, DEFAULT_MAIL_SUBJECT } from '@/types/company'
import type { Invoice } from '@/types/invoice'
import type {
  DeliveryRecordValues,
  InvoiceDelivery,
  InvoiceMailValues,
} from '@/types/invoice-delivery'

const API = '*/api'
/** mock のメールは送信後この時間「送信中」 */
const SENDING_MS = 1500

/** 送信状況：mock では SMTP に送らず、少し経つと送信済みにする */
const present = ({ invoiceId: _, ...d }: MockDelivery): InvoiceDelivery => ({
  ...d,
  mailStatus:
    d.method !== 'mail'
      ? null
      : Date.now() - Date.parse(d.createdAt) < SENDING_MS
        ? 'queued'
        : 'succeeded',
})

/** 請求書の最後の送付日（与后台 InvoiceService.deliveredOn 相同。mock では送信失敗はない） */
export const deliveredOn = (invoiceId: string) =>
  db.deliveries
    .filter((d) => d.invoiceId === invoiceId)
    .map((d) => d.deliveredOn)
    .sort()
    .at(-1) ?? null

/** 確定した請求書のみ送付できる */
function issued(request: Request, id: unknown) {
  const invoice = db.invoices.find((i) => i.id === id)
  if (!invoice) return mockError(request, MESSAGES.invoiceNotFound, 404)
  if (invoice.status !== 'issued') return mockError(request, MESSAGES.invoiceNotDeliverable, 409)
  return invoice
}

/** 差し込み項目（与后台 InvoiceDeliveryService.placeholders 相同） */
function fill(template: string, inv: Invoice) {
  const [y, m, d] = inv.dueDate.split('-').map(Number)
  const values: Record<string, string> = {
    取引先: inv.billTo.name,
    担当者: inv.billTo.contact ?? 'ご担当者',
    請求番号: inv.number ?? '',
    件名: inv.title,
    請求金額: new Intl.NumberFormat('ja-JP', { style: 'currency', currency: inv.currency }).format(
      Number(inv.total),
    ),
    支払期限: `${y}年${m}月${d}日`,
    自社名: db.company.name,
  }
  return Object.entries(values).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, v), template)
}

const pdfName = (inv: Invoice) =>
  `請求書_${inv.number}_${inv.billTo.name}`.replace(/[\\/:*?"<>|]/g, '_') + '.pdf'

/** 請求書の送付（与后台 InvoiceController の mail-draft / mail / deliveries 相同） */
export const invoiceDeliveryHandlers = [
  http.get(`${API}/invoices/:id/mail-draft`, ({ params, request }) => {
    const denied = system.authorize(request, 'invoice:issue')
    if (denied) return denied
    const inv = issued(request, params.id)
    if (inv instanceof Response) return inv
    const contact = db.contacts.find((c) => c.id === inv.contactId)
    const me = system.currentUser(request)
    return HttpResponse.json({
      to: contact?.email ? [contact.email] : [],
      cc: me?.email ? [me.email] : [],
      subject: fill(db.company.mailSubject ?? DEFAULT_MAIL_SUBJECT, inv).slice(0, 200),
      text: fill(db.company.mailBody ?? DEFAULT_MAIL_BODY, inv),
      attachmentName: pdfName(inv),
    })
  }),
  http.post(`${API}/invoices/:id/mail`, async ({ params, request }) => {
    const denied = system.authorize(request, 'invoice:issue')
    if (denied) return denied
    const inv = issued(request, params.id)
    if (inv instanceof Response) return inv
    const data = (await request.json()) as InvoiceMailValues
    const cc = data.cc ?? []
    db.deliveries.unshift({
      id: `dl-${db.nextId++}`,
      invoiceId: inv.id,
      method: 'mail',
      deliveredOn: tokyoToday(),
      to: data.to,
      cc,
      subject: data.subject,
      note: null,
      mailStatus: 'queued',
      mailError: null,
      createdAt: new Date().toISOString(),
      createdByName: system.currentUser(request)?.name ?? null,
    })
    system.audit(request, { action: 'invoice.mail', targetType: 'invoice', targetId: inv.id })
    return system.submitJob(request, {
      type: 'raku.mail',
      title: { 'zh-CN': '发送邮件', ja: 'メール送信', en: 'Send email' },
      durationMs: SENDING_MS,
      run: (lang) => ({
        message: {
          'zh-CN': `已发送给 ${data.to.join(', ')}`,
          ja: `${data.to.join(', ')} に送信しました`,
          en: `Sent to ${data.to.join(', ')}`,
        }[lang],
      }),
    })
  }),
  http.get(`${API}/invoices/:id/deliveries`, ({ params, request }) => {
    const denied = system.authorize(request, 'invoice:view')
    if (denied) return denied
    if (!db.invoices.some((i) => i.id === params.id))
      return mockError(request, MESSAGES.invoiceNotFound, 404)
    return HttpResponse.json(
      db.deliveries
        .filter((d) => d.invoiceId === params.id)
        .sort((a, b) => b.deliveredOn.localeCompare(a.deliveredOn))
        .map(present),
    )
  }),
  http.post(`${API}/invoices/:id/deliveries`, async ({ params, request }) => {
    const denied = system.authorize(request, 'invoice:issue')
    if (denied) return denied
    const inv = issued(request, params.id)
    if (inv instanceof Response) return inv
    await delay(200)
    const data = (await request.json()) as DeliveryRecordValues
    if (data.deliveredOn > tokyoToday())
      return mockError(request, MESSAGES.deliveredOnFuture, 400, 'deliveredOn')
    const record: MockDelivery = {
      id: `dl-${db.nextId++}`,
      invoiceId: inv.id,
      method: data.method,
      deliveredOn: data.deliveredOn,
      to: [],
      cc: [],
      subject: null,
      note: data.note?.trim() || null,
      mailStatus: null,
      mailError: null,
      createdAt: new Date().toISOString(),
      createdByName: system.currentUser(request)?.name ?? null,
    }
    db.deliveries.unshift(record)
    system.audit(request, { action: 'invoice.deliver', targetType: 'invoice', targetId: inv.id })
    return HttpResponse.json(present(record), { status: 201 })
  }),
]

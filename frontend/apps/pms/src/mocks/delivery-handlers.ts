import { delay, http, HttpResponse } from 'msw'
import { mockError } from '@sorark/raku/mocks'
import { db, system, type MockDelivery } from '@/mocks/db'
import { tokyoToday } from '@/mocks/invoice-data'
import { MESSAGES } from '@/mocks/messages'
import type { DeliveryResource } from '@/services/deliveries'
import { DEFAULT_MAIL_BODY, DEFAULT_MAIL_SIGNATURE, DEFAULT_MAIL_SUBJECT } from '@/types/company'
import type { Invoice } from '@/types/invoice'
import type {
  DeliveryRecordValues,
  InvoiceDelivery,
  InvoiceMailValues,
} from '@/types/invoice-delivery'
import type { Purchase } from '@/types/purchase'

const API = '*/api'
/** mock のメールは送信後この時間「送信中」 */
const SENDING_MS = 1500

/** 送信状況：mock では SMTP に送らず、少し経つと送信済みにする */
const present = ({ resource: _r, targetId: _t, ...d }: MockDelivery): InvoiceDelivery => ({
  ...d,
  mailStatus:
    d.method !== 'mail'
      ? null
      : Date.now() - Date.parse(d.createdAt) < SENDING_MS
        ? 'queued'
        : 'succeeded',
})

/** 帳票の最後の送付日（与后台 deliveredOn 相同。mock では送信失敗はない） */
export const deliveredOn = (resource: DeliveryResource, id: string) =>
  db.deliveries
    .filter((d) => d.resource === resource && d.targetId === id)
    .map((d) => d.deliveredOn)
    .sort()
    .at(-1) ?? null

/** 与后台 MailTemplates.fill 相同：差し込み項目があってその値がすべて空の行は削除、差し込みのある行は前后の空白を詰める */
const fill = (template: string, values: Record<string, string>) =>
  template
    .split(/\r?\n/)
    .filter((line) => {
      const keys = [...line.matchAll(/\{([^{}]+)\}/g)].map((m) => m[1])
      return !(keys.length > 0 && keys.every((k) => k in values && !values[k]?.trim()))
    })
    .map((line) =>
      /\{[^{}]+\}/.test(line)
        ? Object.entries(values)
            .reduce((s, [k, v]) => s.replaceAll(`{${k}}`, v), line)
            .trim()
        : line,
    )
    .join('\n')

/** 署名の差し込み項目（与后台 MailTemplates.signature 相同）：送信する本人（登录用户）与自社 */
function signature(request: Request): Record<string, string> {
  const me = system.currentUser(request)
  const employee = me && db.employees.find((e) => e.userId === me.id)
  const c = db.company
  return {
    送信者: me?.name ?? '',
    送信者部署: db.depts.find((d) => d.id === employee?.deptId)?.name ?? '',
    送信者メール: me?.email ?? '',
    送信者電話: me?.phone ?? '',
    自社名: c.name,
    郵便番号: c.postalCode ?? '',
    住所: c.address ?? '',
    自社電話: c.phone ?? '',
    ホームページ: c.url ?? '',
  }
}

const yen = (amount: string, currency: string) =>
  new Intl.NumberFormat('ja-JP', { style: 'currency', currency }).format(Number(amount))
const jaDate = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return `${y}年${m}月${d}日`
}

/** 送付できる帳票ごとの違い */
interface DeliveryDoc {
  resource: DeliveryResource
  auditTarget: string
  viewPermission: string
  sendPermission: string
  /** 送付できる帳票、できなければエラーの Response */
  deliverable: (request: Request, id: unknown) => Response | DocInfo
  exists: (id: unknown) => boolean
  notFound: (typeof MESSAGES)[keyof typeof MESSAGES]
}

interface DocInfo {
  id: string
  contactId: string | null | undefined
  /** テンプレートと差し込み値（署名は送信者ごとに mail-draft で加える） */
  subject: string
  text: string
  values: Record<string, string>
  attachmentName: string
}

const safeName = (s: string) => s.replace(/[\\/:*?"<>|]/g, '_') + '.pdf'

const INVOICE: DeliveryDoc = {
  resource: 'invoices',
  auditTarget: 'invoice',
  viewPermission: 'invoice:view',
  sendPermission: 'invoice:issue',
  exists: (id) => db.invoices.some((i) => i.id === id),
  notFound: MESSAGES.invoiceNotFound,
  deliverable: (request, id) => {
    const inv = db.invoices.find((i) => i.id === id)
    if (!inv) return mockError(request, MESSAGES.invoiceNotFound, 404)
    if (inv.status !== 'issued') return mockError(request, MESSAGES.invoiceNotDeliverable, 409)
    return invoiceDoc(inv)
  },
}

/** 差し込み項目（与后台 InvoiceDeliveryService.placeholders 相同） */
function invoiceDoc(inv: Invoice): DocInfo {
  const values = {
    取引先: inv.billTo.name,
    担当者: inv.billTo.contact ?? 'ご担当者',
    請求番号: inv.number ?? '',
    件名: inv.title,
    請求金額: yen(inv.total, inv.currency),
    支払期限: jaDate(inv.dueDate),
    自社名: db.company.name,
  }
  return {
    id: inv.id,
    contactId: inv.contactId,
    subject: db.company.mailSubject ?? DEFAULT_MAIL_SUBJECT,
    text: db.company.mailBody ?? DEFAULT_MAIL_BODY,
    values,
    attachmentName: safeName(`請求書_${inv.number}_${inv.billTo.name}`),
  }
}

/** 注文書のメール（与后台 PurchaseDeliveryService 相同） */
const PURCHASE_SUBJECT = '【注文書送付】{件名}（{発注番号}）'
const PURCHASE_BODY = `{発注先}
{担当者} 様

いつもお世話になっております。{自社名}でございます。

{件名}の注文書を添付にてお送りいたします。
ご確認のほど、よろしくお願いいたします。

発注番号：{発注番号}
発注金額：{発注金額}（税抜）
期間：{期間}

${DEFAULT_MAIL_SIGNATURE}`

function purchaseDoc(p: Purchase): DocInfo {
  const values = {
    発注先: p.partner?.name ?? '',
    担当者: p.contactName ?? 'ご担当者',
    発注番号: p.number,
    件名: p.title,
    発注金額: yen(p.amount, p.currency),
    期間: `${jaDate(p.startDate)}〜${jaDate(p.endDate)}`,
    自社名: db.company.name,
  }
  return {
    id: p.id,
    contactId: p.contactId,
    subject: PURCHASE_SUBJECT,
    text: PURCHASE_BODY,
    values,
    attachmentName: safeName(`注文書_${p.number}_${p.partner?.name ?? ''}`),
  }
}

const PURCHASE: DeliveryDoc = {
  resource: 'purchase-orders',
  auditTarget: 'purchase',
  viewPermission: 'purchase:view',
  sendPermission: 'purchase:edit',
  exists: (id) => db.purchases.some((p) => p.id === id),
  notFound: MESSAGES.purchaseNotFound,
  deliverable: (request, id) => {
    const p = db.purchases.find((x) => x.id === id)
    if (!p) return mockError(request, MESSAGES.purchaseNotFound, 404)
    if (p.status !== 'ordered' && p.status !== 'completed')
      return mockError(request, MESSAGES.purchaseNotDeliverable, 409)
    return purchaseDoc(p)
  },
}

/** 送付（与后台の mail-draft / mail / deliveries 相同） */
function handlersOf(doc: DeliveryDoc) {
  const base = `${API}/${doc.resource}/:id`
  return [
    http.get(`${base}/mail-draft`, ({ params, request }) => {
      const denied = system.authorize(request, doc.sendPermission)
      if (denied) return denied
      const d = doc.deliverable(request, params.id)
      if (d instanceof Response) return d
      const contact = db.contacts.find((c) => c.id === d.contactId)
      const me = system.currentUser(request)
      return HttpResponse.json({
        to: contact?.email ? [contact.email] : [],
        cc: me?.email ? [me.email] : [],
        subject: fill(d.subject, { ...d.values, ...signature(request) }).slice(0, 200),
        text: fill(d.text, { ...d.values, ...signature(request) }),
        attachmentName: d.attachmentName,
      })
    }),
    http.post(`${base}/mail`, async ({ params, request }) => {
      const denied = system.authorize(request, doc.sendPermission)
      if (denied) return denied
      const d = doc.deliverable(request, params.id)
      if (d instanceof Response) return d
      const data = (await request.json()) as InvoiceMailValues
      db.deliveries.unshift({
        id: `dl-${db.nextId++}`,
        resource: doc.resource,
        targetId: d.id,
        method: 'mail',
        deliveredOn: tokyoToday(),
        to: data.to,
        cc: data.cc ?? [],
        subject: data.subject,
        note: null,
        mailStatus: 'queued',
        mailError: null,
        createdAt: new Date().toISOString(),
        createdByName: system.currentUser(request)?.name ?? null,
      })
      system.audit(request, {
        action: `${doc.auditTarget}.mail`,
        targetType: doc.auditTarget,
        targetId: d.id,
      })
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
    http.get(`${base}/deliveries`, ({ params, request }) => {
      const denied = system.authorize(request, doc.viewPermission)
      if (denied) return denied
      if (!doc.exists(params.id)) return mockError(request, doc.notFound, 404)
      return HttpResponse.json(
        db.deliveries
          .filter((d) => d.resource === doc.resource && d.targetId === params.id)
          .sort((a, b) => b.deliveredOn.localeCompare(a.deliveredOn))
          .map(present),
      )
    }),
    http.post(`${base}/deliveries`, async ({ params, request }) => {
      const denied = system.authorize(request, doc.sendPermission)
      if (denied) return denied
      const d = doc.deliverable(request, params.id)
      if (d instanceof Response) return d
      await delay(200)
      const data = (await request.json()) as DeliveryRecordValues
      if (data.deliveredOn > tokyoToday())
        return mockError(request, MESSAGES.deliveredOnFuture, 400, 'deliveredOn')
      const record: MockDelivery = {
        id: `dl-${db.nextId++}`,
        resource: doc.resource,
        targetId: d.id,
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
      system.audit(request, {
        action: `${doc.auditTarget}.deliver`,
        targetType: doc.auditTarget,
        targetId: d.id,
      })
      return HttpResponse.json(present(record), { status: 201 })
    }),
  ]
}

export const deliveryHandlers = [...handlersOf(INVOICE), ...handlersOf(PURCHASE)]

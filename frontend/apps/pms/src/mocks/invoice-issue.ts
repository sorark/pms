/**
 * 請求書の確定（与后台 InvoiceService.checkLines / issue、InvoiceIssueApproval 相同）。
 * 申請種類（db.ts の approvalTypes）と請求書の接口（invoice-handlers.ts）の両方から使うので、db を import しない
 */
import { mockError } from '@sorark/raku/mocks'
import type { AuditFields } from '@sorark/raku/core'
import type { Invoice } from '@/types/invoice'
import { billToOf, invoiceNumber, invoicedLineIds, type InvoiceContext } from './invoice-data'
import { MESSAGES } from './messages'
import { nextInYear } from './numbering'

/** 確定申請の種類と対象 key（后台 InvoiceIssueApproval） */
export const ISSUE_TYPE = 'invoice.issue'
export const issueSubject = (invoiceId: string) => `invoice:${invoiceId}`

/** 確定申請の内容（后台 IssuePayload） */
export interface IssuePayload {
  invoiceId: string
  invoiceVersion: number
}

type Localized = (typeof MESSAGES)['invoiceLineInvoiced']
/** {0} を埋めた文言 */
export const fill = (m: Localized, arg: string | number): Localized => ({
  'zh-CN': m['zh-CN'].replace('{0}', String(arg)),
  ja: m.ja.replace('{0}', String(arg)),
  en: m.en.replace('{0}', String(arg)),
})

/** 確定できるか（申請・再申請・承認時）：数量・稼働時間の入力、同じ月に請求済みの受注明細 */
export function issueError(request: Request, ctx: InvoiceContext, inv: Invoice) {
  for (const [i, l] of inv.lines.entries()) {
    if (Number(l.quantity) === 0)
      return mockError(request, fill(MESSAGES.invoiceQuantityZero, i + 1), 400)
    if (l.lowerHours != null && l.workHours == null)
      return mockError(request, fill(MESSAGES.invoiceHoursRequired, i + 1), 400)
  }
  const taken = invoicedLineIds(ctx, inv.billingMonth, inv.id)
  const i = inv.lines.findIndex((l) => l.orderLineId && taken.has(l.orderLineId))
  if (i >= 0)
    return mockError(
      request,
      fill(MESSAGES.invoiceLineInvoiced, inv.billingMonth),
      409,
      `lines[${i}].orderLineId`,
    )
  return null
}

/** 確定後の請求書：番号を採番し、宛名を写す */
export function issued(
  ctx: InvoiceContext,
  before: Invoice,
  touched: Pick<AuditFields, 'updatedAt' | 'updatedByName'>,
): Invoice {
  const partner = ctx.partners.find((p) => p.id === before.partnerId)
  const contact = ctx.contacts.find((c) => c.id === before.contactId)
  return {
    ...before,
    number: invoiceNumber(
      nextInYear(
        ctx.invoices.flatMap((i) => (i.number ? [i.number] : [])),
        'S',
        before.invoiceDate,
      ),
      before.invoiceDate,
    ),
    status: 'issued',
    billTo: billToOf(partner, contact),
    issuedAt: touched.updatedAt,
    issuedByName: touched.updatedByName,
    version: before.version + 1,
    ...touched,
  }
}

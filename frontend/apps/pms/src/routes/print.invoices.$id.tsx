import { createFileRoute, type ParsedLocation } from '@tanstack/react-router'
import { PrinterIcon } from 'lucide-react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { formatAmount, requireAuth, requirePermission } from '@sorark/raku/core'
import { Button } from '@sorark/raku/ui/button'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { InvoiceNotFound } from '@/components/invoice/invoice-not-found'
import { useCompany } from '@/services/company'
import { invoiceHooks } from '@/services/invoices'
import type { Invoice } from '@/types/invoice'

/** 請求書の印刷画面（A4）。後台布局の外、ブラウザの印刷で PDF に保存する */
export const Route = createFileRoute('/print/invoices/$id')({
  beforeLoad: (ctx: { location: ParsedLocation }) => {
    requireAuth(ctx)
    requirePermission('invoice:view')()
  },
  component: InvoicePrintPage,
})

/** 和暦ではなく西暦の「2026年10月31日」 */
const jaDate = (d: string) => {
  const [y, m, day] = d.split('-').map(Number)
  return `${y}年${m}月${day}日`
}

/** 表のセル */
const cell = 'border px-2 py-1'
const num = `${cell} text-right tabular-nums`
const head = `${cell} bg-muted/60 font-normal print:bg-transparent`

function InvoicePrintPage() {
  const { id } = Route.useParams()
  const { i18n } = useTranslation()
  const { data: invoice, isPending } = invoiceHooks.useDetail(id)
  const { data: company } = useCompany()
  // 請求書は日本の取引先に出すので、画面の言語によらず日本語
  const t = i18n.getFixedT('ja')

  if (!invoice) {
    return (
      <div className="mx-auto max-w-3xl p-8">
        {isPending ? <Skeleton className="h-[60vh]" /> : <InvoiceNotFound />}
      </div>
    )
  }
  const i = invoice
  const yen = (v: string) => formatAmount(v, 'ja', { currency: i.currency })
  const banner =
    i.status === 'draft'
      ? t('invoice.print.draft')
      : i.status === 'cancelled'
        ? t('invoice.print.cancelled')
        : null

  return (
    <div className="min-h-screen bg-muted/40 py-6 print:bg-transparent print:py-0">
      <style>{'@page { size: A4; margin: 15mm; }'}</style>
      <div className="mx-auto mb-4 flex max-w-[210mm] justify-end gap-2 print:hidden">
        {!company?.name && (
          <p className="mr-auto text-sm text-destructive" role="alert">
            {t('invoice.print.noCompany')}
          </p>
        )}
        <Button onClick={() => window.print()}>
          <PrinterIcon />
          {t('invoice.printButton')}
        </Button>
      </div>
      <article
        lang="ja"
        className="relative mx-auto min-h-[297mm] max-w-[210mm] bg-background p-[15mm] text-[10pt] leading-relaxed text-foreground shadow-sm print:min-h-0 print:max-w-none print:bg-transparent print:p-0 print:text-black print:shadow-none"
        data-testid="invoice-print"
      >
        {banner && (
          <p className="mb-4 rounded border border-destructive px-3 py-1 text-center font-semibold text-destructive">
            {banner}
          </p>
        )}
        <h1 className="mb-8 text-center text-[20pt] font-bold tracking-[0.5em]">
          {t('invoice.print.title')}
        </h1>

        <div className="mb-8 grid grid-cols-[1fr_auto] gap-8">
          <div>
            <p className="border-b pb-1 text-[13pt] font-semibold">
              {i.billTo.name} {t('invoice.print.honorific')}
            </p>
            {i.billTo.contact && (
              <p className="mt-1">
                {i.billTo.contact} {t('invoice.print.contactHonorific')}
              </p>
            )}
            {i.billTo.postalCode && <p className="mt-2">〒{i.billTo.postalCode}</p>}
            {i.billTo.address && <p>{i.billTo.address}</p>}
          </div>
          <dl className="grid grid-cols-[auto_auto] gap-x-4 self-start text-right">
            <dt>{t('invoice.print.number')}</dt>
            <dd>{i.number ?? '-'}</dd>
            <dt>{t('invoice.print.date')}</dt>
            <dd>{jaDate(i.invoiceDate)}</dd>
          </dl>
        </div>

        <div className="mb-8 grid grid-cols-[1fr_auto] gap-8">
          <div>
            <p className="mb-2">{i.title}</p>
            <p className="mb-4">{t('invoice.print.lead')}</p>
            <p className="flex items-baseline justify-between gap-4 border-b-2 pb-1">
              <span>{t('invoice.print.totalLabel')}</span>
              <span className="text-[16pt] font-bold tabular-nums" data-testid="print-total">
                {yen(i.total)}
              </span>
            </p>
            <p className="mt-2">
              {t('invoice.print.dueDate')}：{jaDate(i.dueDate)}
            </p>
          </div>
          {company?.name && <Issuer company={company} t={t} />}
        </div>

        <LinesTable invoice={i} t={t} yen={yen} />
        <TaxSummary invoice={i} t={t} yen={yen} />

        {company && company.bankAccounts.length > 0 && <BankTable company={company} t={t} />}
        {i.note && (
          <section className="mt-6 break-inside-avoid">
            <h2 className="mb-1 font-semibold">{t('invoice.print.note')}</h2>
            <p className="whitespace-pre-wrap">{i.note}</p>
          </section>
        )}
      </article>
    </div>
  )
}

type FixedT = TFunction

function Issuer({
  company,
  t,
}: {
  company: NonNullable<ReturnType<typeof useCompany>['data']>
  t: FixedT
}) {
  return (
    <div className="self-start text-[9pt]" data-testid="print-issuer">
      <p className="text-[11pt] font-semibold">{company.name}</p>
      {company.postalCode && <p>〒{company.postalCode}</p>}
      {company.address && <p>{company.address}</p>}
      {company.phone && <p>TEL {company.phone}</p>}
      {company.invoiceNumber && (
        <p>
          {t('invoice.print.registration')}：{company.invoiceNumber}
        </p>
      )}
    </div>
  )
}

/** 明細・精算行・小計・税率ごとの消費税・合計（インボイス制度の記載事項） */
function LinesTable({
  invoice: i,
  t,
  yen,
}: {
  invoice: Invoice
  t: FixedT
  yen: (v: string) => string
}) {
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr>
          <th className={head}>{t('invoice.print.item')}</th>
          <th className={`${head} w-[18%]`}>{t('invoice.print.quantity')}</th>
          <th className={`${head} w-[18%]`}>{t('invoice.print.unitPrice')}</th>
          <th className={`${head} w-[18%]`}>{t('invoice.print.amount')}</th>
        </tr>
      </thead>
      <tbody>
        {i.lines.map((l) => {
          const mark = l.taxCategory === 'reduced' ? ' ※' : ''
          const settlement =
            l.settlementAmount != null && !/^-?0(\.0+)?$/.test(l.settlementAmount)
              ? l.settlementAmount
              : null
          return [
            <tr key={l.id} className="break-inside-avoid">
              <td className={cell}>
                {l.item}
                {mark}
                {l.note && <span className="block text-[8pt]">{l.note}</span>}
              </td>
              <td className={num}>
                {l.quantity} {t(`order.units.${l.unit}`)}
              </td>
              <td className={num}>{yen(l.unitPrice)}</td>
              <td className={num}>{yen(l.amount)}</td>
            </tr>,
            settlement && (
              <tr key={`${l.id}-s`} className="break-inside-avoid">
                <td className={cell}>
                  {settlement.startsWith('-')
                    ? t('invoice.print.deduction')
                    : t('invoice.print.excess')}
                  {mark}
                  <span className="block text-[8pt]">
                    {t('invoice.settlementText', {
                      hours: l.workHours ?? '',
                      lower: l.lowerHours ?? '',
                      upper: l.upperHours ?? '',
                    })}
                  </span>
                </td>
                <td className={num} />
                <td className={num} />
                <td className={num}>{yen(settlement)}</td>
              </tr>
            ),
          ]
        })}
      </tbody>
    </table>
  )
}

/**
 * 税率別内訳（左）と小計・消費税・合計（右）。
 * インボイス制度の記載事項：税率ごとに区分した対象金額（税抜）と消費税額
 */
function TaxSummary({
  invoice: i,
  t,
  yen,
}: {
  invoice: Invoice
  t: FixedT
  yen: (v: string) => string
}) {
  const reduced = i.lines.some((l) => l.taxCategory === 'reduced')
  const rateLabel = (x: Invoice['taxes'][number]) =>
    x.taxCategory === 'exempt'
      ? t('invoice.print.exemptBase')
      : `${t('invoice.print.taxBase', { rate: x.rate })}${x.taxCategory === 'reduced' ? ' ※' : ''}`
  return (
    <div className="mt-4 grid break-inside-avoid grid-cols-[1fr_auto] items-start gap-6">
      <div>
        <table className="w-full border-collapse" data-testid="print-tax-breakdown">
          <caption className="mb-1 text-left font-semibold">
            {t('invoice.print.taxBreakdown')}
          </caption>
          <thead>
            <tr>
              <th className={head}>{t('invoice.print.taxRate')}</th>
              <th className={head}>{t('invoice.print.taxableAmount')}</th>
              <th className={head}>{t('invoice.print.taxAmount')}</th>
            </tr>
          </thead>
          <tbody>
            {i.taxes.map((x) => (
              <tr key={x.taxCategory}>
                <td className={cell}>{rateLabel(x)}</td>
                <td className={num}>{yen(x.base)}</td>
                <td className={num}>{x.taxCategory === 'exempt' ? '—' : yen(x.tax)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {reduced && <p className="mt-1 text-[8pt]">{t('invoice.print.reducedMark')}</p>}
      </div>
      <table className="min-w-[60mm] border-collapse" data-testid="print-totals">
        <tbody>
          <tr>
            <th className={`${head} text-left`}>{t('invoice.print.subtotal')}</th>
            <td className={num}>{yen(i.subtotal)}</td>
          </tr>
          <tr>
            <th className={`${head} text-left`}>{t('invoice.print.tax')}</th>
            <td className={num}>{yen(i.tax)}</td>
          </tr>
          <tr>
            <th className={`${head} text-left font-semibold`}>{t('invoice.print.total')}</th>
            <td className={`${num} font-semibold`}>{yen(i.total)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}

/** 振込先：口座ごとに 1 行 */
function BankTable({
  company,
  t,
}: {
  company: NonNullable<ReturnType<typeof useCompany>['data']>
  t: FixedT
}) {
  return (
    <section className="mt-6 break-inside-avoid">
      <table className="w-full border-collapse" data-testid="print-bank">
        <caption className="mb-1 text-left font-semibold">{t('invoice.print.bank')}</caption>
        <thead>
          <tr>
            <th className={head}>{t('invoice.print.bankName')}</th>
            <th className={head}>{t('invoice.print.branchName')}</th>
            <th className={head}>{t('invoice.print.accountType')}</th>
            <th className={head}>{t('invoice.print.accountNumber')}</th>
            <th className={head}>{t('invoice.print.accountHolder')}</th>
          </tr>
        </thead>
        <tbody>
          {company.bankAccounts.map((a, n) => (
            <tr key={n}>
              <td className={cell}>{a.bankName}</td>
              <td className={cell}>{a.branchName}</td>
              <td className={cell}>{t(`bankAccount.types.${a.accountType}`)}</td>
              <td className={`${cell} tabular-nums`}>{a.accountNumber}</td>
              <td className={cell}>{a.accountHolder}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

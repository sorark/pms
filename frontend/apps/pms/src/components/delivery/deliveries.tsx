import { useState } from 'react'
import { format } from 'date-fns'
import { Loader2Icon, MailIcon, PaperclipIcon, TruckIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatDateTime, useAccess } from '@sorark/raku/core'
import {
  DataTable,
  ModalForm,
  SectionTitle,
  StatusTag,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader } from '@sorark/raku/ui/card'
import {
  useDeliveries,
  useDeliveryActions,
  useMailDraft,
  type DeliveryResource,
} from '@/services/deliveries'
import {
  deliveryRecordSchema,
  invoiceMailSchema,
  MANUAL_DELIVERY_METHODS,
  type InvoiceDelivery,
} from '@/types/invoice-delivery'

type MailStatus = NonNullable<InvoiceDelivery['mailStatus']>
const MAIL_STATUS_COLORS = {
  queued: 'warning',
  running: 'warning',
  succeeded: 'success',
  failed: 'error',
  cancelled: 'default',
} as const satisfies Record<MailStatus, string>

/** 送付対象の帳票（請求書・注文書） */
export interface DeliveryTarget {
  resource: DeliveryResource
  id: string
  /** 画面のタイトルに出す番号 */
  number?: string | null
  /** 送付できる状態か（請求書は確定済み、発注は承認済み） */
  sendable: boolean
  /** 送付・記録に必要な権限 */
  permission: string
}

/** 送付：帳票をメールで送る・郵送／手渡しを記録する、送付記録の一覧 */
export function Deliveries({
  target,
  description,
  testId,
}: {
  target: DeliveryTarget
  description: string
  testId: string
}) {
  const { t } = useTranslation()
  const can = useAccess()
  const { data = [] } = useDeliveries(target.resource, target.id)
  const canSend = target.sendable && can(target.permission)

  const columns: DataTableColumnDef<InvoiceDelivery>[] = [
    {
      accessorKey: 'deliveredOn',
      header: t('invoice.delivery.fields.deliveredOn'),
      meta: { title: t('invoice.delivery.fields.deliveredOn'), mobile: 'title' },
    },
    {
      accessorKey: 'method',
      header: t('invoice.delivery.fields.method'),
      meta: { title: t('invoice.delivery.fields.method') },
      cell: ({ row }) => {
        const d = row.original
        return (
          <span className="inline-flex flex-wrap items-center gap-1">
            {t(`invoice.delivery.methods.${d.method}`)}
            {d.mailStatus && (
              <StatusTag color={MAIL_STATUS_COLORS[d.mailStatus]}>
                {t(`invoice.delivery.mailStatus.${d.mailStatus}`)}
              </StatusTag>
            )}
          </span>
        )
      },
    },
    {
      id: 'detail',
      header: t('invoice.delivery.fields.detail'),
      meta: { title: t('invoice.delivery.fields.detail') },
      cell: ({ row }) => {
        const d = row.original
        if (d.method !== 'mail') return d.note ?? '-'
        return (
          <div className="space-y-0.5 text-sm">
            <div className="break-all">
              {t('invoice.delivery.fields.to')}: {d.to.join(', ')}
            </div>
            {d.cc.length > 0 && (
              <div className="break-all text-muted-foreground">
                {t('invoice.delivery.fields.cc')}: {d.cc.join(', ')}
              </div>
            )}
            <div className="text-muted-foreground">{d.subject}</div>
            {d.mailError && <div className="text-destructive">{d.mailError}</div>}
          </div>
        )
      },
    },
    {
      id: 'createdBy',
      header: t('invoice.delivery.fields.createdBy'),
      meta: { title: t('invoice.delivery.fields.createdBy'), mobile: 'hidden' },
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground">
          {row.original.createdByName ?? '-'} {formatDateTime(row.original.createdAt)}
        </span>
      ),
    },
  ]

  return (
    <Card className="gap-4" data-testid={testId}>
      <CardHeader className="space-y-1.5">
        <SectionTitle as="h2" className="text-base">
          {t('invoice.delivery.title')}
        </SectionTitle>
        <CardDescription>{description}</CardDescription>
        {canSend && (
          <CardAction className="flex flex-wrap justify-end gap-2">
            <RecordDelivery target={target} />
            <SendMail target={target} />
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('invoice.delivery.empty')}</p>
        ) : (
          <DataTable columns={columns} data={data} />
        )}
      </CardContent>
    </Card>
  )
}

/** メール送信：開くと宛先・CC・件名・本文の初期値を読み込む。PDF は確定（承認）時の原本を必ず添付 */
function SendMail({ target }: { target: DeliveryTarget }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const { data: draft, isFetching } = useMailDraft(target.resource, target.id, open)
  const { sendMail } = useDeliveryActions(target.resource, target.id)
  return (
    <>
      <Button onClick={() => setOpen(true)} disabled={open && isFetching}>
        {open && isFetching ? <Loader2Icon className="animate-spin" /> : <MailIcon />}
        {t('invoice.delivery.sendMail')}
      </Button>
      {draft && !isFetching && (
        <ModalForm
          open={open}
          onOpenChange={setOpen}
          title={`${t('invoice.delivery.sendMail')}：${target.number ?? ''}`}
          description={
            <span className="inline-flex items-center gap-1">
              <PaperclipIcon className="size-3.5" />
              {draft.attachmentName}
            </span>
          }
          widthClassName="sm:max-w-2xl"
          schema={invoiceMailSchema}
          defaultValues={{
            to: draft.to.join(', '),
            cc: draft.cc.join(', '),
            subject: draft.subject,
            text: draft.text,
          }}
          fields={[
            {
              name: 'to',
              label: t('invoice.delivery.fields.to'),
              placeholder: 'name@example.com',
              description: t('invoice.delivery.recipientsHint'),
            },
            { name: 'cc', label: t('invoice.delivery.fields.cc') },
            { name: 'subject', label: t('invoice.delivery.fields.subject') },
            { name: 'text', label: t('invoice.delivery.fields.text'), type: 'textarea' },
          ]}
          confirm={{ description: t('invoice.delivery.confirmSend') }}
          submitText={t('invoice.delivery.send')}
          onSubmit={(values) => sendMail.mutateAsync(values)}
        />
      )}
    </>
  )
}

/** 郵送・手渡しの記録 */
function RecordDelivery({ target }: { target: DeliveryTarget }) {
  const { t } = useTranslation()
  const { record } = useDeliveryActions(target.resource, target.id)
  return (
    <ModalForm
      title={`${t('invoice.delivery.record')}：${target.number ?? ''}`}
      trigger={
        <Button variant="outline">
          <TruckIcon />
          {t('invoice.delivery.record')}
        </Button>
      }
      schema={deliveryRecordSchema}
      defaultValues={{ method: 'post', deliveredOn: format(new Date(), 'yyyy-MM-dd'), note: '' }}
      fields={[
        {
          name: 'method',
          label: t('invoice.delivery.fields.method'),
          type: 'radio',
          options: MANUAL_DELIVERY_METHODS.map((m) => ({
            value: m,
            label: t(`invoice.delivery.methods.${m}`),
          })),
        },
        { name: 'deliveredOn', label: t('invoice.delivery.fields.deliveredOn'), type: 'date' },
        { name: 'note', label: t('invoice.delivery.fields.note'), type: 'textarea' },
      ]}
      onSubmit={(values) => record.mutateAsync(values)}
    />
  )
}

/** 一覧の送付状況：送付できる帳票のみ（送付済みは最後の送付日） */
export function DeliveryState({
  sendable,
  deliveredOn,
}: {
  sendable: boolean
  deliveredOn?: string | null
}) {
  const { t } = useTranslation()
  if (!sendable) return <span className="text-muted-foreground">-</span>
  return deliveredOn ? (
    <StatusTag color="success">{t('invoice.delivery.delivered', { date: deliveredOn })}</StatusTag>
  ) : (
    <StatusTag color="warning">{t('invoice.delivery.undelivered')}</StatusTag>
  )
}

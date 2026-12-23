import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useWatch, type FieldValues, type UseFormReturn } from 'react-hook-form'
import { currencyOptions, useMoneySettings, type FileInfo } from '@sorark/raku/core'
import { useLocale } from '@sorark/raku/i18n'
import {
  FileUpload,
  mapToOptions,
  SchemaForm,
  type FieldConfig,
  type ListItemField,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent } from '@sorark/raku/ui/card'
import { useOrderLabels } from '@/components/order/use-order-labels'
import { usePartnerLabels } from '@/components/partner/use-partner-labels'
import { employeeRemoteOptions } from '@/services/employees'
import { orderHooks } from '@/services/orders'
import { useDepts } from '@/services/organization'
import { partnerHooks, supplierRemoteOptions, useContacts } from '@/services/partners'
import { projectRemoteOptions } from '@/services/projects'
import { salesOrderRemoteOptions } from '@/services/purchase-orders'
import { deptOptions } from '@/types/dept'
import { MAX_LINES, type Order } from '@/types/order'
import {
  paymentWarning,
  purchaseFormSchema,
  selectableStatuses,
  type PurchaseFormInput,
  type PurchaseFormValues,
  type PurchaseLineInput,
  type PurchaseStatus,
} from '@/types/purchase'
import { newPurchaseLine } from './form-values'
import { usePurchaseLabels } from './use-purchase-labels'
import { LIST_AMOUNT_WIDTH } from '@/components/form-widths'

const row = (r: FieldValues) => r as PurchaseLineInput
const notMonth = (r: FieldValues) => row(r).unit !== 'month'
const notRange = (r: FieldValues) => notMonth(r) || row(r).settlement !== 'range'

/** 受注明細の選択肢：「1. SE（開発支援）」 */
const salesLineOptions = (order?: Order) =>
  (order?.lines ?? []).map((l, i) => ({
    value: l.id,
    label: `${i + 1}. ${l.item}${l.employee ? `（${l.employee.name}）` : ''}`,
  }))

function useLineFields(
  currency: (values: FieldValues) => string | undefined,
  salesOrder?: Order,
): ListItemField[] {
  const { t } = useTranslation()
  const { lf, unitOptions, settlementOptions, unitWidth, settlementWidth } = useOrderLabels()
  const amount = (name: string, label: string) =>
    ({
      name,
      label,
      type: 'amount',
      currency: (_r: FieldValues, values: FieldValues) => currency(values),
    }) satisfies ListItemField
  // 精算条件（上下割のとき）・受注明細・期間・備考は行の下の附属行（常に表示、入りきらなければ折り返す）
  const settlement = { group: 'detail', hidden: notRange } as const
  return [
    { name: 'item', label: lf.item, span: 2, placeholder: 'PG（開発支援）' },
    {
      name: 'employeeId',
      label: lf.employee,
      type: 'combobox',
      emptyLabel: '-',
      remote: employeeRemoteOptions,
      span: 2,
      width: '13rem',
    },
    { name: 'unit', label: lf.unit, type: 'select', options: unitOptions, width: unitWidth },
    { ...amount('unitPrice', lf.unitPrice), width: LIST_AMOUNT_WIDTH },
    { name: 'quantity', label: lf.quantity, placeholder: '1', width: '5.5rem' },
    {
      name: 'settlement',
      label: lf.settlement,
      type: 'select',
      options: settlementOptions,
      disabled: notMonth,
      disabledValue: 'none',
      width: settlementWidth,
    },
    { name: 'lowerHours', label: lf.lowerHours, placeholder: '140', width: '8rem', ...settlement },
    { name: 'upperHours', label: lf.upperHours, placeholder: '180', width: '8rem', ...settlement },
    { ...amount('excessRate', lf.excessRate), width: LIST_AMOUNT_WIDTH, ...settlement },
    { ...amount('deductionRate', lf.deductionRate), width: LIST_AMOUNT_WIDTH, ...settlement },
    {
      name: 'salesLineId',
      label: t('purchase.line.salesLine'),
      type: 'select',
      emptyLabel: '-',
      options: salesLineOptions(salesOrder),
      description: t('purchase.hints.salesLine'),
      span: 2,
      group: 'detail',
    },
    {
      name: 'startDate',
      label: lf.startDate,
      type: 'date',
      width: '10rem',
      group: 'detail',
    },
    { name: 'endDate', label: lf.endDate, type: 'date', width: '10rem', group: 'detail' },
    { name: 'note', label: lf.note, span: 2, group: 'detail' },
  ]
}

/** 表单中正在看的值：発注先（担当者の選択肢）・受注（受注明細の選択肢）・支払条件（60 日の警告） */
interface Watched {
  partnerId: string
  salesOrderId: string
  terms: [string, string, string]
}

function useFormFields(
  watched: Watched,
  salesOrder: Order | undefined,
  currentStatus: PurchaseStatus | undefined,
): FieldConfig<PurchaseFormInput>[] {
  const { t } = useTranslation()
  const { dayOptions, monthOptions } = usePartnerLabels()
  const { data: contacts = [] } = useContacts(watched.partnerId)
  const [closing, month, day] = watched.terms.map((v) => (v ? Number(v) : null))
  const warning = paymentWarning(closing, month, day)
  const statuses = selectableStatuses(currentStatus)
  const { lang } = useLocale()
  const money = useMoneySettings()
  const { data: depts = [] } = useDepts()
  const { typeMap } = useOrderLabels()
  const { f, statusMap } = usePurchaseLabels()
  const currency = (v: FieldValues) => (v.currency as string) || money.defaultCurrency
  const lineFields = useLineFields(currency, salesOrder)
  const basic = t('order.sections.basic')
  const period = t('order.sections.period')
  const lines = t('order.sections.lines')
  const other = t('order.sections.other')
  const terms = t('purchase.sections.terms')
  return [
    {
      section: basic,
      name: 'partnerId',
      label: f.partner,
      type: 'combobox',
      remote: supplierRemoteOptions,
    },
    {
      section: basic,
      name: 'contactId',
      label: f.contact,
      type: 'select',
      emptyLabel: '-',
      options: contacts.map((c) => ({
        value: c.id,
        label: c.department ? `${c.name}（${c.department}）` : c.name,
      })),
      description: t('purchase.hints.contact'),
    },
    {
      section: basic,
      name: 'title',
      label: f.title,
      placeholder: '基幹システム開発支援（PG 要員）',
    },
    {
      section: basic,
      name: 'salesOrderId',
      label: f.salesOrder,
      type: 'combobox',
      emptyLabel: '-',
      remote: salesOrderRemoteOptions,
      description: t('purchase.hints.salesOrder'),
    },
    {
      section: basic,
      name: 'projectId',
      label: f.project,
      type: 'combobox',
      emptyLabel: '-',
      remote: projectRemoteOptions,
      // 受注を選んだ発注は受注のプロジェクト（Watch で受注のプロジェクトを入れる）
      disabled: !!watched.salesOrderId,
      description: t('purchase.hints.project'),
    },
    {
      section: basic,
      name: 'contractType',
      label: f.contractType,
      type: 'select',
      options: mapToOptions(typeMap),
    },
    {
      section: basic,
      name: 'status',
      label: f.status,
      type: 'select',
      options: mapToOptions(statusMap).filter((o) => statuses.includes(o.value as PurchaseStatus)),
      description:
        currentStatus === 'ordered' || currentStatus === 'completed'
          ? t('purchase.hints.statusApproved')
          : t('purchase.hints.statusDraft'),
      hidden: () => currentStatus == null,
    },
    {
      // 下書きの間だけ：過去の発注を後から登録するときの実際の発注日（空なら承認日）
      section: basic,
      name: 'orderDate',
      label: f.orderDate,
      type: 'date',
      description: t('purchase.hints.orderDate'),
      hidden: () => currentStatus != null && currentStatus !== 'draft',
    },
    { section: period, name: 'startDate', label: f.startDate, type: 'date' },
    { section: period, name: 'endDate', label: f.endDate, type: 'date' },
    {
      section: period,
      name: 'deptId',
      label: f.dept,
      type: 'combobox',
      options: deptOptions(depts),
    },
    {
      section: period,
      name: 'ownerId',
      label: f.owner,
      type: 'combobox',
      remote: employeeRemoteOptions,
    },
    {
      section: period,
      name: 'currency',
      label: f.currency,
      type: 'select',
      options: currencyOptions(money.currencies, lang),
      hidden: () => !money.multiple,
    },
    {
      section: lines,
      name: 'lines',
      label: f.lines,
      type: 'list',
      itemGroups: [{ name: 'detail' }],
      itemFields: lineFields,
      newItem: newPurchaseLine,
      minItems: 1,
      maxItems: MAX_LINES,
      addText: t('order.line.add'),
      description: t('purchase.hints.lines'),
    },
    {
      section: terms,
      name: 'closingDay',
      label: f.closingDay,
      type: 'select',
      emptyLabel: '-',
      options: dayOptions,
      description: t('purchase.hints.terms'),
    },
    {
      section: terms,
      name: 'paymentMonth',
      label: f.paymentMonth,
      type: 'select',
      emptyLabel: '-',
      options: monthOptions,
    },
    {
      section: terms,
      name: 'paymentDay',
      label: f.paymentDay,
      type: 'select',
      emptyLabel: '-',
      options: dayOptions,
      description: warning ? t(`purchase.paymentWarnings.${warning}`) : undefined,
    },
    {
      section: other,
      name: 'files',
      label: f.files,
      render: (field) => (
        <FileUpload
          value={field.value as FileInfo[]}
          onChange={field.onChange}
          maxCount={20}
          multiple
        />
      ),
    },
    { section: other, name: 'note', label: f.note, type: 'textarea', span: 2 },
  ]
}

/**
 * 表单の値を見る：選んだ発注先・受注・支払条件を親に伝える。受注を選ぶとプロジェクトは受注のもの。新建で発注先を選んだときは、
 * 支払条件が空なら発注先の設定を、宛先が空なら主担当を入れる。発注先を変えたら他社の担当者は外す
 */
function Watch({
  form,
  creating,
  onChange,
}: {
  form: UseFormReturn<PurchaseFormInput, unknown, PurchaseFormValues>
  creating: boolean
  onChange: (w: Watched) => void
}) {
  const { control, getValues, setValue } = form
  const [partnerId = '', salesOrderId = '', closingDay, paymentMonth, paymentDay, contactId] =
    useWatch({
      control,
      name: ['partnerId', 'salesOrderId', 'closingDay', 'paymentMonth', 'paymentDay', 'contactId'],
    })
  const { data: partner } = partnerHooks.useDetail(creating && partnerId ? partnerId : undefined)
  const { data: salesOrder } = orderHooks.useDetail(salesOrderId || undefined)
  const { data: contacts } = useContacts(partnerId)
  useEffect(
    () =>
      onChange({
        partnerId,
        salesOrderId,
        terms: [closingDay ?? '', paymentMonth ?? '', paymentDay ?? ''],
      }),
    [partnerId, salesOrderId, closingDay, paymentMonth, paymentDay, onChange],
  )
  useEffect(() => {
    if (!partner || partner.id !== partnerId) return
    const v = getValues()
    if (!v.closingDay && !v.paymentMonth && !v.paymentDay && partner.closingDay != null) {
      const opts = { shouldDirty: true }
      setValue('closingDay', String(partner.closingDay), opts)
      setValue('paymentMonth', String(partner.paymentMonth ?? ''), opts)
      setValue('paymentDay', String(partner.paymentDay ?? ''), opts)
    }
  }, [partner, partnerId, getValues, setValue])
  // 受注を選んだら、プロジェクトは受注のプロジェクト
  useEffect(() => {
    if (
      salesOrder &&
      salesOrder.id === salesOrderId &&
      getValues('projectId') !== salesOrder.projectId
    )
      setValue('projectId', salesOrder.projectId, { shouldDirty: true })
  }, [salesOrder, salesOrderId, getValues, setValue])
  useEffect(() => {
    if (!contacts) return
    if (contactId && !contacts.some((c) => c.id === contactId))
      setValue('contactId', '', { shouldDirty: true })
    else if (!contactId && creating) {
      const primary = contacts.find((c) => c.primary)
      if (primary) setValue('contactId', primary.id, { shouldDirty: true })
    }
  }, [contacts, contactId, creating, setValue])
  return null
}

/** 発注的新建 / 编辑表单（独立页面中使用）。currentStatus は編集中の発注の状態（新建は undefined） */
export function PurchaseForm({
  defaultValues,
  currentStatus,
  onSubmit,
  onCancel,
}: {
  defaultValues: PurchaseFormInput
  currentStatus?: PurchaseStatus
  onSubmit: (values: PurchaseFormValues) => Promise<unknown>
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const [watched, setWatched] = useState<Watched>({
    partnerId: defaultValues.partnerId ?? '',
    salesOrderId: defaultValues.salesOrderId ?? '',
    terms: [
      defaultValues.closingDay ?? '',
      defaultValues.paymentMonth ?? '',
      defaultValues.paymentDay ?? '',
    ],
  })
  const { data: salesOrder } = orderHooks.useDetail(watched.salesOrderId || undefined)
  const fields = useFormFields(
    watched,
    watched.salesOrderId ? salesOrder : undefined,
    currentStatus,
  )
  return (
    <Card className="max-w-6xl pb-0">
      <CardContent>
        <SchemaForm
          aiFill={{ context: t('purchase.title') }}
          schema={purchaseFormSchema}
          columns={2}
          className="space-y-6"
          fields={fields}
          defaultValues={defaultValues}
          onSubmit={onSubmit}
          confirmLeave
          footer={(form) => (
            <div className="sticky bottom-0 z-10 -mx-6 grid grid-cols-2 gap-2 rounded-b-xl border-t bg-card px-6 py-3 sm:flex sm:justify-end">
              <Watch form={form} creating={currentStatus == null} onChange={setWatched} />
              <Button type="button" variant="outline" onClick={onCancel}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {t('common.save')}
              </Button>
            </div>
          )}
        />
      </CardContent>
    </Card>
  )
}

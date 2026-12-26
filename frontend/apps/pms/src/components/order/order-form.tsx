import { useEffect } from 'react'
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
import { employeeRemoteOptions } from '@/services/employees'
import { useDepts } from '@/services/organization'
import { customerRemoteOptions } from '@/services/partners'
import { orderProjectRemoteOptions, projectHooks } from '@/services/projects'
import { deptOptions } from '@/types/dept'
import {
  MAX_LINES,
  NEEDS_ORDER_DATE,
  orderFormSchema,
  selectableOrderStatuses,
  type OrderFormInput,
  type OrderFormValues,
  type OrderLineInput,
  type OrderStatus,
} from '@/types/order'
import { newLine } from './form-values'
import { useOrderLabels } from './use-order-labels'
import { LIST_AMOUNT_WIDTH } from '@/components/form-widths'

const row = (r: FieldValues) => r as OrderLineInput
/** 精算の項目は単位が人月の明細だけ、基準時間・単価は上下割のときだけ */
const notMonth = (r: FieldValues) => row(r).unit !== 'month'
const notRange = (r: FieldValues) => notMonth(r) || row(r).settlement !== 'range'

function useLineFields(currency: (values: FieldValues) => string | undefined): ListItemField[] {
  const { lf, unitOptions, settlementOptions, unitWidth, settlementWidth } = useOrderLabels()
  const amount = (name: string, label: string, hidden?: (r: FieldValues) => boolean) =>
    ({
      name,
      label,
      type: 'amount',
      currency: (_r: FieldValues, values: FieldValues) => currency(values),
      hidden,
    }) satisfies ListItemField
  // 表格的主行：品目〜精算。精算条件（上下割のとき）・期間・備考は行の下の附属行（常に表示、入りきらなければ折り返す）
  const settlement = { group: 'detail', hidden: notRange } as const
  return [
    { name: 'item', label: lf.item, span: 2, placeholder: 'SE（開発支援）' },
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
      // 人月以外は「无」固定（列は表示）
      disabled: notMonth,
      disabledValue: 'none',
      width: settlementWidth,
    },
    { name: 'lowerHours', label: lf.lowerHours, placeholder: '140', width: '8rem', ...settlement },
    { name: 'upperHours', label: lf.upperHours, placeholder: '180', width: '8rem', ...settlement },
    { ...amount('excessRate', lf.excessRate), width: LIST_AMOUNT_WIDTH, ...settlement },
    { ...amount('deductionRate', lf.deductionRate), width: LIST_AMOUNT_WIDTH, ...settlement },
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

function useFormFields(currentStatus: OrderStatus | undefined): FieldConfig<OrderFormInput>[] {
  const { t } = useTranslation()
  const { lang } = useLocale()
  const money = useMoneySettings()
  const { data: depts = [] } = useDepts()
  const { f, statusMap, typeMap } = useOrderLabels()
  const currency = (v: FieldValues) => (v.currency as string) || money.defaultCurrency
  const lineFields = useLineFields(currency)
  const basic = t('order.sections.basic')
  const period = t('order.sections.period')
  const lines = t('order.sections.lines')
  const other = t('order.sections.other')
  return [
    {
      section: basic,
      name: 'projectId',
      label: f.project,
      type: 'combobox',
      remote: orderProjectRemoteOptions,
      description: t('order.hints.project'),
      span: 2,
    },
    {
      section: basic,
      name: 'partnerId',
      label: f.partner,
      type: 'combobox',
      remote: customerRemoteOptions,
    },
    { section: basic, name: 'title', label: f.title, placeholder: '基幹システム保守・開発支援' },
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
      options: mapToOptions(statusMap).filter((o) =>
        selectableOrderStatuses(currentStatus).includes(o.value as OrderStatus),
      ),
      description:
        currentStatus && NEEDS_ORDER_DATE.includes(currentStatus)
          ? t('order.hints.statusOrdered')
          : t('order.hints.statusProspect'),
    },
    { section: basic, name: 'orderDate', label: f.orderDate, type: 'date' },
    { section: basic, name: 'customerOrderNo', label: f.customerOrderNo },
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
    // 只启用一种币种时不显示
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
      newItem: newLine,
      minItems: 1,
      maxItems: MAX_LINES,
      addText: t('order.line.add'),
      description: t('order.hints.lines'),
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
 * プロジェクトを選んだら顧客をプロジェクトの顧客に合わせ（受注の顧客はプロジェクトの顧客と同じ）、
 * 部署・営業担当が空ならプロジェクトの部署・責任者を入れる
 */
function ProjectDefaults({
  form,
}: {
  form: UseFormReturn<OrderFormInput, unknown, OrderFormValues>
}) {
  const { control, getValues, setValue } = form
  const projectId = useWatch({ control, name: 'projectId' })
  const { data: project } = projectHooks.useDetail(projectId || undefined)
  useEffect(() => {
    if (!project || project.id !== projectId) return
    const v = getValues()
    const opts = { shouldDirty: true, shouldValidate: false }
    if (project.partnerId && v.partnerId !== project.partnerId)
      setValue('partnerId', project.partnerId, opts)
    if (!v.deptId) setValue('deptId', project.deptId, opts)
    if (!v.ownerId) setValue('ownerId', project.managerId, opts)
  }, [project, projectId, getValues, setValue])
  return null
}

/** 受注的新建 / 编辑表单（独立页面中使用）。明細は行ごとのカード。currentStatus は編集中の受注の状態（新建は undefined） */
export function OrderForm({
  defaultValues,
  currentStatus,
  onSubmit,
  onCancel,
}: {
  defaultValues: OrderFormInput
  currentStatus?: OrderStatus
  onSubmit: (values: OrderFormValues) => Promise<unknown>
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const fields = useFormFields(currentStatus)
  return (
    <Card className="max-w-6xl pb-0">
      <CardContent>
        <SchemaForm
          aiFill={{ context: t('order.title') }}
          schema={orderFormSchema}
          columns={2}
          className="space-y-6"
          fields={fields}
          defaultValues={defaultValues}
          onSubmit={onSubmit}
          confirmLeave
          footer={(form) => (
            <div className="sticky bottom-0 z-10 -mx-6 grid grid-cols-2 gap-2 rounded-b-xl border-t bg-card px-6 py-3 sm:flex sm:justify-end">
              <ProjectDefaults form={form} />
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

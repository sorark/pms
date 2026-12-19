import { useTranslation } from 'react-i18next'
import type { FieldValues } from 'react-hook-form'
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
import {
  EXPENSE_INPUT_CATEGORIES,
  expenseFormSchema,
  MAX_EXPENSE_LINES,
  type ExpenseFormInput,
  type ExpenseFormValues,
} from '@/types/expense'
import { salesOrderRemoteOptions } from '@/services/purchase-orders'
import { projectRemoteOptions } from '@/services/projects'
import { newExpenseLine } from './form-values'
import { useExpenseLabels } from './use-expense-labels'
import { LIST_AMOUNT_WIDTH } from '@/components/form-widths'

function useFormFields(): FieldConfig<ExpenseFormInput>[] {
  const { t } = useTranslation()
  const { lang } = useLocale()
  const money = useMoneySettings()
  const { f, lf, categoryMap } = useExpenseLabels()
  const currency = (v: FieldValues) => (v.currency as string) || money.defaultCurrency
  const basic = t('expense.sections.basic')
  const lines = t('expense.sections.lines')
  const other = t('expense.sections.other')
  const lineFields: ListItemField[] = [
    { name: 'expenseDate', label: lf.expenseDate, type: 'date', width: '10rem' },
    {
      name: 'category',
      label: lf.category,
      type: 'select',
      options: mapToOptions(categoryMap).filter((o) =>
        (EXPENSE_INPUT_CATEGORIES as readonly string[]).includes(o.value),
      ),
      width: '8rem',
    },
    { name: 'description', label: lf.description, span: 2, placeholder: '打ち合わせ時の飲食' },
    { name: 'payee', label: lf.payee, width: '10rem' },
    {
      name: 'amount',
      label: lf.amount,
      type: 'amount',
      currency: (_r: FieldValues, values: FieldValues) => currency(values),
      width: LIST_AMOUNT_WIDTH,
    },
    {
      name: 'orderId',
      label: lf.order,
      type: 'combobox',
      emptyLabel: '-',
      remote: salesOrderRemoteOptions,
      span: 2,
      group: 'more',
      description: t('expense.hints.order'),
    },
    {
      name: 'projectId',
      label: lf.project,
      type: 'combobox',
      emptyLabel: '-',
      remote: projectRemoteOptions,
      span: 2,
      group: 'more',
      // 受注を選んだ明細は受注のプロジェクト（保存時に后台で設定）
      disabled: (row) => !!row.orderId,
      disabledValue: '',
      description: t('expense.hints.project'),
    },
    { name: 'note', label: lf.note, span: 2, group: 'more' },
  ]
  return [
    { section: basic, name: 'title', label: f.title, placeholder: '技術書の購入' },
    {
      section: basic,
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
      // 受注・プロジェクト・備考は行の下の附属行（常に表示）
      itemGroups: [{ name: 'more' }],
      itemFields: lineFields,
      newItem: newExpenseLine,
      minItems: 1,
      maxItems: MAX_EXPENSE_LINES,
      addText: t('expense.line.add'),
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

/** 経費精算の新建 / 编辑表单（独立页面中使用）。合計は后台で計算 */
export function ExpenseForm({
  defaultValues,
  onSubmit,
  onCancel,
}: {
  defaultValues: ExpenseFormInput
  onSubmit: (values: ExpenseFormValues) => Promise<unknown>
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const fields = useFormFields()
  return (
    <Card className="max-w-6xl pb-0">
      <CardContent>
        <SchemaForm
          schema={expenseFormSchema}
          columns={2}
          className="space-y-6"
          fields={fields}
          defaultValues={defaultValues}
          onSubmit={onSubmit}
          confirmLeave
          footer={(form) => (
            <div className="sticky bottom-0 z-10 -mx-6 grid grid-cols-2 gap-2 rounded-b-xl border-t bg-card px-6 py-3 sm:flex sm:justify-end">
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

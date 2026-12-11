import { useTranslation } from 'react-i18next'
import { mapToOptions, SchemaForm, type FieldConfig } from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent } from '@sorark/raku/ui/card'
import { employeeRemoteOptions } from '@/services/employees'
import { toKatakana } from '@/types/employee'
import { partnerFormSchema, type PartnerFormInput, type PartnerFormValues } from '@/types/partner'
import { usePartnerLabels } from './use-partner-labels'

function useFormFields(): FieldConfig<PartnerFormInput>[] {
  const { t } = useTranslation()
  const { f, statusMap, dayOptions, monthOptions, feeBearerOptions } = usePartnerLabels()
  const basic = t('partner.sections.basic')
  const contact = t('partner.sections.contact')
  const terms = t('partner.sections.terms')
  const other = t('partner.sections.other')
  return [
    { section: basic, name: 'name', label: f.name, placeholder: '株式会社さくらシステムズ' },
    {
      section: basic,
      name: 'nameKana',
      label: f.nameKana,
      placeholder: 'サクラシステムズ',
      description: t('partner.hints.nameKana'),
      normalize: toKatakana,
    },
    { section: basic, name: 'shortName', label: f.shortName, placeholder: 'さくらシステムズ' },
    { section: basic, name: 'representative', label: f.representative },
    {
      section: basic,
      name: 'nameEn',
      label: f.nameEn,
      placeholder: 'Sakura Systems Co., Ltd.',
    },
    { section: basic, name: 'shortNameEn', label: f.shortNameEn, placeholder: 'Sakura Systems' },
    // 区分：少なくとも一方（未選択のエラーは表单上方）
    { section: basic, name: 'customer', label: t('partner.types.customer'), type: 'checkbox' },
    { section: basic, name: 'supplier', label: t('partner.types.supplier'), type: 'checkbox' },
    {
      section: basic,
      name: 'corporateNumber',
      label: f.corporateNumber,
      placeholder: '1234567890123',
      description: t('partner.hints.corporateNumber'),
    },
    {
      section: basic,
      name: 'invoiceNumber',
      label: f.invoiceNumber,
      placeholder: 'T1234567890123',
      description: t('partner.hints.invoiceNumber'),
    },
    { section: contact, name: 'postalCode', label: f.postalCode, placeholder: '123-4567' },
    { section: contact, name: 'url', label: f.url, placeholder: 'https://example.com' },
    { section: contact, name: 'address', label: f.address, span: 2 },
    { section: contact, name: 'phone', label: f.phone, placeholder: '03-1234-5678' },
    { section: contact, name: 'fax', label: f.fax, placeholder: '03-1234-5679' },
    {
      section: terms,
      name: 'closingDay',
      label: f.closingDay,
      type: 'select',
      emptyLabel: '-',
      options: dayOptions,
      description: t('partner.hints.terms'),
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
    },
    {
      section: terms,
      name: 'transferFeeBearer',
      label: f.transferFeeBearer,
      type: 'select',
      options: feeBearerOptions,
      description: t('partner.hints.transferFeeBearer'),
      // 支払先（協力会社）のときだけ
      hidden: (v) => !v.supplier,
    },
    {
      section: terms,
      name: 'ownerId',
      label: f.owner,
      type: 'combobox',
      emptyLabel: '-',
      remote: employeeRemoteOptions,
    },
    {
      section: terms,
      name: 'status',
      label: f.status,
      type: 'radio',
      options: mapToOptions(statusMap),
    },
    { section: other, name: 'note', label: f.note, type: 'textarea', span: 2 },
  ]
}

/** 取引先的新建 / 编辑表单（独立页面中使用）。可粘贴名刺・署名等由 AI 填入 */
export function PartnerForm({
  defaultValues,
  onSubmit,
  onCancel,
}: {
  defaultValues: PartnerFormInput
  onSubmit: (values: PartnerFormValues) => Promise<unknown>
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const fields = useFormFields()
  return (
    <Card className="max-w-4xl pb-0">
      <CardContent>
        <SchemaForm
          schema={partnerFormSchema}
          columns={2}
          className="space-y-6"
          fields={fields}
          defaultValues={defaultValues}
          onSubmit={onSubmit}
          confirmLeave
          aiFill={{ context: t('partner.title') }}
          footer={(form) => (
            <div className="sticky bottom-0 -mx-6 grid grid-cols-2 gap-2 rounded-b-xl border-t bg-card px-6 py-3 sm:flex sm:justify-end">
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

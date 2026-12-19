import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { FileInfo } from '@sorark/raku/core'
import { FileUpload, SchemaForm, type FieldConfig } from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent } from '@sorark/raku/ui/card'
import { useYearEndActions } from '@/services/year-end'
import {
  INSURANCE_FIELDS,
  PREV_AMOUNT_FIELDS,
  yearEndFormSchema,
  type YearEnd,
  type YearEndFormInput,
} from '@/types/year-end'
import { toYearEndValues } from './form-values'
import { useYearEndLabels } from './use-year-end-labels'
import { LIST_AMOUNT_WIDTH } from '@/components/form-widths'

const YEN = 'JPY'

/** 申告の入力：本人・配偶者と扶養親族・保険料・前職・住宅借入金等特別控除・添付 */
export function YearEndForm({ data, onDone }: { data: YearEnd; onDone: () => void }) {
  const { t } = useTranslation()
  const { save } = useYearEndActions()
  const l = useYearEndLabels()
  const f = (k: string) => t(`yearEnd.fields.${k}` as never)
  const s = (k: string) => t(`yearEnd.sections.${k}` as never)
  const amount = (name: string, section: string, description?: string, span?: 2) =>
    ({
      name,
      label: f(name),
      type: 'amount',
      currency: YEN,
      section,
      description,
      span,
    }) as FieldConfig<YearEndFormInput>

  const fields: FieldConfig<YearEndFormInput>[] = [
    {
      name: 'selfDisability',
      label: f('selfDisability'),
      type: 'select',
      options: l.selfDisabilityOptions,
      required: false,
      section: s('self'),
    },
    {
      name: 'widow',
      label: f('widow'),
      type: 'select',
      options: l.widowOptions,
      required: false,
      section: s('self'),
    },
    {
      name: 'workingStudent',
      label: f('workingStudent'),
      type: 'switch',
      section: s('self'),
    },
    amount('otherIncome', s('self'), t('yearEnd.hints.otherIncome')),
    {
      name: 'dependents',
      label: f('dependentCount'),
      type: 'list',
      span: 2,
      section: s('dependents'),
      addText: t('yearEnd.addDependent'),
      maxItems: 20,
      newItem: () => ({
        name: '',
        nameKana: '',
        relation: 'child',
        birthDate: '',
        income: '',
        livingTogether: true,
        disability: 'none',
        nonResident: false,
        note: '',
      }),
      itemFields: [
        { name: 'name', label: f('name'), width: '9rem' },
        { name: 'nameKana', label: f('nameKana'), width: '9rem' },
        {
          name: 'relation',
          label: f('relation'),
          type: 'select',
          options: l.relationOptions,
          width: '7rem',
        },
        { name: 'birthDate', label: f('birthDate'), type: 'date', width: '10rem' },
        {
          name: 'income',
          label: f('income'),
          type: 'amount',
          currency: YEN,
          description: t('yearEnd.hints.income'),
          width: LIST_AMOUNT_WIDTH,
        },
        { name: 'livingTogether', label: f('livingTogether'), type: 'switch', width: '3.5rem' },
        {
          name: 'disability',
          label: f('disability'),
          type: 'select',
          options: l.disabilityOptions,
          width: '8.5rem',
        },
        { name: 'nonResident', label: f('nonResident'), type: 'switch', width: '4.5rem' },
        { name: 'note', label: f('dependentNote') },
      ],
    },
    ...INSURANCE_FIELDS.map((k) =>
      amount(
        k,
        s('insurance'),
        k === 'socialInsurance' || k === 'smallBusiness' ? t(`yearEnd.hints.${k}`) : undefined,
      ),
    ),
    { name: 'prevCompany', label: f('prevCompany'), section: s('previous') },
    ...PREV_AMOUNT_FIELDS.map((k) => amount(k, s('previous'))),
    amount('housingLoanCredit', s('housing'), t('yearEnd.hints.housingLoanCredit'), 2),
    {
      name: 'files',
      label: f('files'),
      span: 4,
      section: s('other'),
      description: t('yearEnd.hints.files'),
      render: (field) => (
        <FileUpload value={field.value as FileInfo[]} onChange={field.onChange} maxCount={20} />
      ),
    },
    { name: 'note', label: f('note'), type: 'textarea', span: 4, section: s('other') },
  ]

  return (
    <Card>
      <CardContent>
        <SchemaForm
          schema={yearEndFormSchema}
          fields={fields}
          columns={4}
          defaultValues={toYearEndValues(data)}
          confirmLeave
          onSubmit={async (values) => {
            await save.mutateAsync({ employeeId: data.employeeId, year: data.year, data: values })
            toast.success(t('yearEnd.saved'))
            onDone()
          }}
          footer={(form) => (
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={onDone}>
                {t('yearEnd.cancel')}
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {t('yearEnd.save')}
              </Button>
            </div>
          )}
        />
      </CardContent>
    </Card>
  )
}

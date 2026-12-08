import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { requirePermission } from '@sorark/raku/core'
import { PageContainer, SchemaForm, UpdatedInfo } from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent } from '@sorark/raku/ui/card'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { useCompany, useSaveCompany } from '@/services/company'
import { BANK_ACCOUNT_TYPES } from '@/types/bank-account'
import {
  companyFormSchema,
  DEFAULT_MAIL_BODY,
  DEFAULT_MAIL_SUBJECT,
  MAIL_PLACEHOLDERS,
  MAX_COMPANY_ACCOUNTS,
  type Company,
  type CompanyFormInput,
} from '@/types/company'

export const Route = createFileRoute('/_layout/company')({
  beforeLoad: requirePermission('company:edit'),
  component: CompanyPage,
})

const toFormValues = (c: Company): CompanyFormInput => ({
  name: c.name,
  invoiceNumber: c.invoiceNumber ?? '',
  postalCode: c.postalCode ?? '',
  address: c.address ?? '',
  phone: c.phone ?? '',
  bankAccounts: c.bankAccounts,
  mailSubject: c.mailSubject ?? '',
  mailBody: c.mailBody ?? '',
  version: c.version,
})

/** 自社情報：請求書に記載する発行者と振込先 */
function CompanyPage() {
  const { t } = useTranslation()
  const { data: company } = useCompany()
  const save = useSaveCompany()
  const basic = t('invoice.sections.basic')
  const bank = t('company.fields.bankAccounts')
  const mail = t('company.mail.section')
  const placeholders = MAIL_PLACEHOLDERS.map((p) => `{${p}}`).join(' ')

  return (
    <PageContainer
      title={t('company.title')}
      description={t('company.description')}
      extra={
        company?.version != null &&
        company.updatedAt != null && (
          <span className="text-sm text-muted-foreground">
            {t('common.lastUpdated')}:{' '}
            <UpdatedInfo at={company.updatedAt} by={company.updatedByName} />
          </span>
        )
      }
    >
      {!company ? (
        <Skeleton className="h-96 max-w-4xl" />
      ) : (
        <Card className="max-w-4xl pb-0">
          <CardContent>
            <SchemaForm
              // 保存後（version 更新）にフォームを最新値で作り直す
              key={company.version ?? 'new'}
              schema={companyFormSchema}
              columns={2}
              className="space-y-6"
              defaultValues={toFormValues(company)}
              onSubmit={(values) => save.mutateAsync(values)}
              confirmLeave
              fields={[
                { section: basic, name: 'name', label: t('company.fields.name'), span: 2 },
                {
                  section: basic,
                  name: 'invoiceNumber',
                  label: t('company.fields.invoiceNumber'),
                  placeholder: 'T1234567890123',
                },
                {
                  section: basic,
                  name: 'phone',
                  label: t('company.fields.phone'),
                  placeholder: '03-1234-5678',
                },
                {
                  section: basic,
                  name: 'postalCode',
                  label: t('company.fields.postalCode'),
                  placeholder: '100-0005',
                },
                { section: basic, name: 'address', label: t('company.fields.address'), span: 2 },
                {
                  section: bank,
                  name: 'bankAccounts',
                  label: bank,
                  type: 'list',
                  maxItems: MAX_COMPANY_ACCOUNTS,
                  addText: t('company.bank.add'),
                  newItem: () => ({
                    bankName: '',
                    branchName: '',
                    accountType: 'ordinary',
                    accountNumber: '',
                    accountHolder: '',
                  }),
                  itemFields: [
                    { name: 'bankName', label: t('company.bank.bankName') },
                    { name: 'branchName', label: t('company.bank.branchName') },
                    {
                      name: 'accountType',
                      label: t('company.bank.accountType'),
                      type: 'select',
                      options: BANK_ACCOUNT_TYPES.map((v) => ({
                        value: v,
                        label: t(`bankAccount.types.${v}`),
                      })),
                      width: '7rem',
                    },
                    {
                      name: 'accountNumber',
                      label: t('company.bank.accountNumber'),
                      placeholder: '1234567',
                      width: '8rem',
                    },
                    { name: 'accountHolder', label: t('company.bank.accountHolder') },
                  ],
                },
                {
                  section: mail,
                  name: 'mailSubject',
                  label: t('company.mail.subject'),
                  placeholder: DEFAULT_MAIL_SUBJECT,
                  description: t('company.mail.description', { placeholders }),
                  span: 2,
                },
                {
                  section: mail,
                  name: 'mailBody',
                  label: t('company.mail.body'),
                  type: 'textarea',
                  placeholder: DEFAULT_MAIL_BODY,
                  span: 2,
                },
              ]}
              footer={(form) => (
                <div className="sticky bottom-0 z-10 -mx-6 flex justify-end gap-2 rounded-b-xl border-t bg-card px-6 py-3">
                  <Button type="submit" disabled={form.formState.isSubmitting}>
                    {t('common.save')}
                  </Button>
                </div>
              )}
            />
          </CardContent>
        </Card>
      )}
    </PageContainer>
  )
}

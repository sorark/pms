import { useTranslation } from 'react-i18next'
import { currencyOptions, useMoneySettings } from '@sorark/raku/core'
import { useLocale } from '@sorark/raku/i18n'
import { Amount, ChangeDiff, ModalForm, type FieldConfig } from '@sorark/raku/pro'
import type { ApprovalDetail } from '@sorark/raku/system'
import { useApplyCreditLimit, useResubmitCreditLimit } from '@/services/credit-limit'
import {
  creditLimitFormSchema,
  type CreditLimitChange,
  type CreditLimitFormValues,
  type CreditLimitSnapshot,
} from '@/types/credit-limit'
import type { Customer } from '@/types/customer'

function useCreditLimitFields(): FieldConfig<CreditLimitFormValues>[] {
  const { t } = useTranslation()
  const { lang } = useLocale()
  const money = useMoneySettings()
  return [
    {
      name: 'currency',
      label: t('customer.fields.currency'),
      type: 'select',
      options: currencyOptions(money.currencies, lang),
      hidden: () => !money.multiple,
    },
    {
      name: 'creditLimit',
      label: t('creditLimit.newLimit'),
      type: 'amount',
      currency: (v) => v.currency ?? money.defaultCurrency,
      // 说明随输入变化：空着时提醒承认后会取消额度
      description: (v) =>
        v.creditLimit ? t('creditLimit.newLimitHint') : t('creditLimit.removeHint'),
    },
    { name: 'reason', label: t('creditLimit.reason'), type: 'textarea' },
  ]
}

/** 与信限度額変更申請（客户一览的操作）：提交后进入两步承认 */
export function CreditLimitApplyDialog({
  customer,
  onClose,
}: {
  customer: Customer | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const apply = useApplyCreditLimit()
  const fields = useCreditLimitFields()
  return (
    <ModalForm
      title={t('creditLimit.apply')}
      description={
        customer ? (
          <>
            {customer.name} — {t('creditLimit.current')}:{' '}
            <Amount value={customer.creditLimit} currency={customer.currency} />
          </>
        ) : undefined
      }
      open={customer !== null}
      onOpenChange={(o) => !o && onClose()}
      schema={creditLimitFormSchema}
      defaultValues={{ creditLimit: '', currency: customer?.currency, reason: '' }}
      fields={fields}
      confirm
      submitText={t('creditLimit.submit')}
      onSubmit={(v) =>
        apply.mutateAsync({
          customerId: customer!.id,
          creditLimit: v.creditLimit ?? undefined,
          currency: v.currency,
          reason: v.reason,
        })
      }
    />
  )
}

/** 差し戻し后修改再申请（承认详细画面中打开） */
export function CreditLimitResubmitDialog({
  detail,
  open,
  onOpenChange,
  onDone,
}: {
  detail: ApprovalDetail
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => void
}) {
  const { t } = useTranslation()
  const resubmit = useResubmitCreditLimit()
  const fields = useCreditLimitFields()
  const p = detail.payload as unknown as CreditLimitChange
  return (
    <ModalForm
      title={t('approval.op.resubmit')}
      description={detail.request.summary}
      open={open}
      onOpenChange={onOpenChange}
      schema={creditLimitFormSchema}
      defaultValues={{ creditLimit: p.creditLimit ?? '', currency: p.currency, reason: p.reason }}
      fields={fields}
      confirm
      submitText={t('creditLimit.submit')}
      onSubmit={async (v) => {
        await resubmit.mutateAsync({
          id: detail.request.id,
          data: {
            version: detail.request.version,
            creditLimit: v.creditLimit ?? undefined,
            currency: v.currency,
            reason: v.reason,
          },
        })
        onDone()
      }}
    />
  )
}

/** 承认画面中的申请内容：申请时的额度 → 申请的额度 */
export function CreditLimitDetail({ detail }: { detail: ApprovalDetail }) {
  const { t } = useTranslation()
  const after = detail.payload as unknown as CreditLimitChange
  const before = detail.snapshot as unknown as CreditLimitSnapshot | null
  return (
    <div className="space-y-4">
      <ChangeDiff<CreditLimitChange>
        fields={[
          {
            name: 'creditLimit',
            label: t('customer.fields.creditLimit'),
            render: (_, r) => <Amount value={r.creditLimit ?? null} currency={r.currency ?? ''} />,
            equals: (a, b) => Number(a ?? NaN) === Number(b ?? NaN) || (a == null && b == null),
          },
        ]}
        before={before ? { creditLimit: before.creditLimit, currency: before.currency } : null}
        after={after}
      />
      <div className="space-y-1">
        <div className="text-sm text-muted-foreground">{t('creditLimit.reason')}</div>
        <p className="text-sm whitespace-pre-wrap">{after.reason}</p>
      </div>
    </div>
  )
}

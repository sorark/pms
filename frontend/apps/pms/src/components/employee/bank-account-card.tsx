import { HistoryIcon, LandmarkIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Access,
  ConfirmButton,
  Descriptions,
  ModalForm,
  SectionTitle,
  UpdatedInfo,
} from '@sorark/raku/pro'
import { SYSTEM_PERMISSIONS, type ChangeLabels } from '@sorark/raku/system'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@sorark/raku/ui/card'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { HistoryDialog } from '@/components/history-dialog'
import { useBankAccount, useRemoveBankAccount, useSaveBankAccount } from '@/services/bank-account'
import {
  BANK_ACCOUNT_TYPES,
  bankAccountFormSchema,
  toAccountHolder,
  type BankAccount,
} from '@/types/bank-account'
import type { Employee } from '@/types/employee'

/**
 * 振込口座（権限 employee:bank の人だけに表示）。登録・変更・削除すると本人に通知される。
 * 社員の詳細接口には含まれないので、ここで別に取得する
 */
export function BankAccountCard({ employee }: { employee: Employee }) {
  const { t } = useTranslation()
  const { data: account, isPending } = useBankAccount(employee.id)
  const save = useSaveBankAccount(employee.id)
  const remove = useRemoveBankAccount(employee.id)
  const [editing, setEditing] = useState(false)
  const [history, setHistory] = useState(false)
  const f = (k: keyof typeof FIELDS) => t(`bankAccount.fields.${k}`)
  const typeLabel = (v: string) =>
    BANK_ACCOUNT_TYPES.includes(v as BankAccount['accountType'])
      ? t(`bankAccount.types.${v as BankAccount['accountType']}`)
      : v

  const historyLabels: ChangeLabels = {
    fields: Object.fromEntries(Object.keys(FIELDS).map((k) => [k, f(k as keyof typeof FIELDS)])),
    value: (field, value) =>
      field === 'accountType' && typeof value === 'string'
        ? typeLabel(value.toLowerCase())
        : undefined,
  }

  return (
    <Card className="gap-4" data-testid="bank-account">
      <CardHeader className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1.5">
          <SectionTitle as="h2" className="text-base">
            {t('bankAccount.title')}
          </SectionTitle>
          <CardDescription>{t('bankAccount.description')}</CardDescription>
        </div>
        {account && (
          <div className="flex gap-1">
            <Access permission={SYSTEM_PERMISSIONS.auditView}>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t('system.audit.history')}
                onClick={() => setHistory(true)}
              >
                <HistoryIcon />
              </Button>
            </Access>
            <ConfirmButton
              variant="ghost"
              size="icon-sm"
              aria-label={t('common.delete')}
              danger
              title={t('bankAccount.deleteConfirm', { name: employee.name })}
              onConfirm={() => remove.mutateAsync(account.version)}
            >
              <Trash2Icon className="text-destructive" />
            </ConfirmButton>
            <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
              <PencilIcon />
              {t('common.edit')}
            </Button>
          </div>
        )}
      </CardHeader>
      <CardContent>
        {isPending ? (
          <Skeleton className="h-20" />
        ) : account ? (
          <Descriptions
            columns={3}
            items={[
              { label: f('bank'), value: `${account.bankCode} ${account.bankName}` },
              { label: f('branch'), value: `${account.branchCode} ${account.branchName}` },
              { label: f('accountType'), value: typeLabel(account.accountType) },
              { label: f('accountNumber'), value: account.accountNumber },
              { label: f('accountHolder'), value: account.accountHolder },
              {
                label: t('common.lastUpdated'),
                value: <UpdatedInfo at={account.updatedAt} by={account.updatedByName} />,
              },
            ]}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <LandmarkIcon className="size-4" />
            {t('bankAccount.notRegistered')}
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
              <PlusIcon />
              {t('bankAccount.register')}
            </Button>
          </div>
        )}
      </CardContent>

      <ModalForm
        title={t(account ? 'bankAccount.editTitle' : 'bankAccount.registerTitle', {
          name: employee.name,
        })}
        description={t('bankAccount.description')}
        open={editing}
        onOpenChange={setEditing}
        schema={bankAccountFormSchema}
        columns={2}
        widthClassName="sm:max-w-2xl"
        // 振込先は間違えると給与が届かない：保存前に確認画面
        confirm
        fields={[
          {
            name: 'bankCode',
            label: f('bankCode'),
            placeholder: '0001',
            description: t('bankAccount.hints.bankCode'),
          },
          { name: 'bankName', label: f('bankName') },
          {
            name: 'branchCode',
            label: f('branchCode'),
            placeholder: '001',
            description: t('bankAccount.hints.branchCode'),
          },
          { name: 'branchName', label: f('branchName') },
          {
            name: 'accountType',
            label: f('accountType'),
            type: 'radio',
            options: BANK_ACCOUNT_TYPES.map((v) => ({ value: v, label: typeLabel(v) })),
          },
          {
            name: 'accountNumber',
            label: f('accountNumber'),
            placeholder: '1234567',
            description: t('bankAccount.hints.accountNumber'),
          },
          {
            name: 'accountHolder',
            label: f('accountHolder'),
            placeholder: 'ヤマダ タロウ',
            description: t('bankAccount.hints.accountHolder'),
            normalize: toAccountHolder,
            span: 2,
          },
        ]}
        defaultValues={
          account
            ? {
                bankCode: account.bankCode,
                bankName: account.bankName,
                branchCode: account.branchCode,
                branchName: account.branchName,
                accountType: account.accountType,
                accountNumber: account.accountNumber,
                accountHolder: account.accountHolder,
                version: account.version,
              }
            : {
                bankCode: '',
                bankName: '',
                branchCode: '',
                branchName: '',
                accountType: 'ordinary',
                accountNumber: '',
                // 名義は社員のカナを初期値に
                accountHolder: toAccountHolder(employee.nameKana),
                version: null,
              }
        }
        onSubmit={(values) => save.mutateAsync(values)}
      />
      <HistoryDialog
        entityType="employeeBankAccount"
        target={history && account ? { id: account.id, name: employee.name } : null}
        labels={historyLabels}
        onClose={() => setHistory(false)}
      />
    </Card>
  )
}

/** 修改历史中显示的字段 */
const FIELDS = {
  bank: true,
  branch: true,
  bankCode: true,
  bankName: true,
  branchCode: true,
  branchName: true,
  accountType: true,
  accountNumber: true,
  accountHolder: true,
} as const

import { HistoryIcon, LandmarkIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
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
import {
  bankAccountFormSchema,
  toAccountHolder,
  type BankAccountFormValues,
  type BankAccountInfo,
} from '@/types/bank-account'
import { useBankAccountLabels } from './bank-account-fields'

export interface BankAccountCardProps {
  /** 口座の持ち主（社員の氏名・取引先名）：ダイアログのタイトル、削除確認に使う */
  ownerName: string
  /** 登録時の口座名義の初期値（カナ） */
  defaultHolder: string
  /** カードとダイアログの説明 */
  description: string
  /** 修改历史的对象种类 */
  historyEntityType: 'employeeBankAccount' | 'partnerBankAccount'
  /** 未登録は null */
  account: BankAccountInfo | null | undefined
  isPending: boolean
  onSave: (values: BankAccountFormValues) => Promise<unknown>
  onRemove: (version: number) => Promise<unknown>
  /** 未登録のときに登録ボタンの代わりに表示する内容（登録できない理由など） */
  registerDisabled?: ReactNode
  testId?: string
}

/**
 * 振込口座カード（社員・取引先で共用）。表示・登録・変更・削除・修改历史。
 * 振込先を間違えると支払いが届かないので、保存前に確認画面を出す
 */
export function BankAccountCard({
  ownerName,
  defaultHolder,
  description,
  historyEntityType,
  account,
  isPending,
  onSave,
  onRemove,
  registerDisabled,
  testId = 'bank-account',
}: BankAccountCardProps) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  const [history, setHistory] = useState(false)
  const { f, typeLabel, fields } = useBankAccountLabels()

  const historyLabels: ChangeLabels = {
    fields: Object.fromEntries(Object.keys(FIELDS).map((k) => [k, f(k as keyof typeof FIELDS)])),
    value: (field, value) =>
      field === 'accountType' && typeof value === 'string'
        ? typeLabel(value.toLowerCase())
        : undefined,
  }

  return (
    <Card className="gap-4" data-testid={testId}>
      <CardHeader className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1.5">
          <SectionTitle as="h2" className="text-base">
            {t('bankAccount.title')}
          </SectionTitle>
          <CardDescription>{description}</CardDescription>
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
              title={t('bankAccount.deleteConfirm', { name: ownerName })}
              onConfirm={() => onRemove(account.version)}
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
            {registerDisabled ?? (
              <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                <PlusIcon />
                {t('bankAccount.register')}
              </Button>
            )}
          </div>
        )}
      </CardContent>

      <ModalForm
        title={t(account ? 'bankAccount.editTitle' : 'bankAccount.registerTitle', {
          name: ownerName,
        })}
        description={description}
        open={editing}
        onOpenChange={setEditing}
        schema={bankAccountFormSchema}
        columns={2}
        widthClassName="sm:max-w-2xl"
        confirm
        fields={fields}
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
                accountHolder: toAccountHolder(defaultHolder),
                version: null,
              }
        }
        onSubmit={onSave}
      />
      <HistoryDialog
        entityType={historyEntityType}
        target={history && account ? { id: account.id, name: ownerName } : null}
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

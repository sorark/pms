import { useTranslation } from 'react-i18next'
import { ChangeDiff, ModalForm, type FieldConfig } from '@sorark/raku/pro'
import type { ApprovalDetail } from '@sorark/raku/system'
import {
  useResubmitChangeRequest,
  useSubmitChangeRequest,
  type ChangeRequestKind,
} from '@/services/change-requests'
import {
  bankAccountChangeSchema,
  toAccountHolder,
  type BankAccount,
  type BankAccountChange,
  type BankAccountChangeInput,
  type BankAccountSnapshot,
} from '@/types/bank-account'
import {
  GENDERS,
  profileChangeSchema,
  toKatakana,
  type Gender,
  type MyEmployee,
  type ProfileChange,
  type ProfileChangeInput,
  type ProfileSnapshot,
} from '@/types/employee'
import { useBankAccountLabels } from '@/components/bank-account/bank-account-fields'
import { useEmployeeLabels } from './use-employee-labels'

// ---------------------------------------------------------------- 入力欄

function useProfileFields(): FieldConfig<ProfileChangeInput>[] {
  const { t } = useTranslation()
  const { f, genderLabel } = useEmployeeLabels()
  return [
    { name: 'name', label: f.name, placeholder: '山田 太郎' },
    {
      name: 'nameKana',
      label: f.nameKana,
      placeholder: 'ヤマダ タロウ',
      description: t('employee.hints.nameKana'),
      normalize: toKatakana,
    },
    { name: 'nameRomaji', label: f.nameRomaji, placeholder: 'Taro Yamada' },
    {
      name: 'gender',
      label: f.gender,
      type: 'select',
      emptyLabel: '-',
      options: GENDERS.map((g) => ({ value: g, label: genderLabel(g) })),
    },
    { name: 'birthDate', label: f.birthDate, type: 'date' },
    {
      name: 'reason',
      label: t('me.reason'),
      type: 'textarea',
      placeholder: t('me.reasonPlaceholder'),
      span: 2,
    },
  ]
}

function useBankFields(): FieldConfig<BankAccountChangeInput>[] {
  const { t } = useTranslation()
  const { fields } = useBankAccountLabels()
  return [
    ...(fields as unknown as FieldConfig<BankAccountChangeInput>[]),
    { name: 'reason', label: t('me.reason'), type: 'textarea', span: 2 },
  ]
}

const profileValues = (v: Partial<ProfileSnapshot> & { reason?: string | null }) => ({
  name: v.name ?? '',
  nameKana: v.nameKana ?? '',
  nameRomaji: v.nameRomaji ?? '',
  gender: (v.gender ?? '') as Gender | '',
  birthDate: v.birthDate ?? '',
  reason: v.reason ?? '',
})

const bankValues = (v: BankAccountSnapshot & { reason?: string | null }) => ({
  bankCode: v.bankCode,
  bankName: v.bankName,
  branchCode: v.branchCode,
  branchName: v.branchName,
  accountType: v.accountType,
  accountNumber: v.accountNumber,
  accountHolder: v.accountHolder,
  reason: v.reason ?? '',
})

// ---------------------------------------------------------------- 申請（マイページ）

interface DialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** 氏名・カナ・ローマ字・生年月日・性別の変更申請（人事担当が承認すると反映） */
export function ProfileChangeDialog({ me, ...props }: DialogProps & { me: MyEmployee }) {
  const { t } = useTranslation()
  const submit = useSubmitChangeRequest('profile')
  return (
    <ModalForm
      {...props}
      title={t('me.profileRequest')}
      description={t('me.profileRequestDescription')}
      schema={profileChangeSchema}
      columns={2}
      widthClassName="sm:max-w-2xl"
      confirm
      submitText={t('me.submit')}
      fields={useProfileFields()}
      defaultValues={profileValues(me)}
      onSubmit={(v) => submit.mutateAsync(v)}
    />
  )
}

/** 振込口座の登録・変更申請（口座担当が承認すると反映） */
export function BankAccountChangeDialog({
  me,
  account,
  ...props
}: DialogProps & { me: MyEmployee; account: BankAccount | null }) {
  const { t } = useTranslation()
  const submit = useSubmitChangeRequest('bankAccount')
  return (
    <ModalForm
      {...props}
      title={t('me.bankAccountRequest')}
      description={t('me.bankAccountRequestDescription')}
      schema={bankAccountChangeSchema}
      columns={2}
      widthClassName="sm:max-w-2xl"
      // 振込先は間違えると給与が届かない：確認画面あり
      confirm
      submitText={t('me.submit')}
      fields={useBankFields()}
      defaultValues={
        account
          ? bankValues(account)
          : {
              ...bankValues({
                bankCode: '',
                bankName: '',
                branchCode: '',
                branchName: '',
                accountType: 'ordinary',
                accountNumber: '',
                accountHolder: toAccountHolder(me.nameKana),
              }),
            }
      }
      onSubmit={(v) => submit.mutateAsync(v)}
    />
  )
}

// ---------------------------------------------------------------- 承認画面

function Reason({ reason }: { reason?: string | null }) {
  const { t } = useTranslation()
  if (!reason) return null
  return (
    <div className="space-y-1">
      <div className="text-sm text-muted-foreground">{t('me.reason')}</div>
      <p className="text-sm whitespace-pre-wrap">{reason}</p>
    </div>
  )
}

/** 承認画面：氏名等の変更前（申請時）→ 変更後 */
export function ProfileChangeDetail({ detail }: { detail: ApprovalDetail }) {
  const { f, genderLabel } = useEmployeeLabels()
  const after = detail.payload as unknown as ProfileChange
  const gender = (v: unknown) => genderLabel(v as Gender | null)
  return (
    <div className="space-y-4">
      <ChangeDiff<ProfileSnapshot>
        fields={[
          { name: 'name', label: f.name },
          { name: 'nameKana', label: f.nameKana },
          { name: 'nameRomaji', label: f.nameRomaji },
          { name: 'gender', label: f.gender, render: gender },
          { name: 'birthDate', label: f.birthDate },
        ]}
        before={detail.snapshot as unknown as ProfileSnapshot | null}
        after={after}
      />
      <Reason reason={after.reason} />
    </div>
  )
}

/** 承認画面：口座の変更前（未登録は -）→ 変更後 */
export function BankAccountChangeDetail({ detail }: { detail: ApprovalDetail }) {
  const { f, typeLabel } = useBankAccountLabels()
  const after = detail.payload as unknown as BankAccountChange
  return (
    <div className="space-y-4">
      <ChangeDiff<BankAccountSnapshot>
        fields={[
          { name: 'bankCode', label: f('bankCode') },
          { name: 'bankName', label: f('bankName') },
          { name: 'branchCode', label: f('branchCode') },
          { name: 'branchName', label: f('branchName') },
          { name: 'accountType', label: f('accountType'), render: (v) => typeLabel(String(v)) },
          { name: 'accountNumber', label: f('accountNumber') },
          { name: 'accountHolder', label: f('accountHolder') },
        ]}
        // 未登録の場合も「変更前」列を表示する
        before={(detail.snapshot as unknown as BankAccountSnapshot | null) ?? {}}
        after={after}
      />
      <Reason reason={after.reason} />
    </div>
  )
}

// ---------------------------------------------------------------- 差し戻し後の再申請

interface ResubmitProps {
  detail: ApprovalDetail
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => void
}

function useResubmit(kind: ChangeRequestKind, { detail, onDone }: ResubmitProps) {
  const resubmit = useResubmitChangeRequest(kind)
  return async (data: Parameters<typeof resubmit.mutateAsync>[0]['data']) => {
    await resubmit.mutateAsync({ id: detail.request.id, version: detail.request.version, data })
    onDone()
  }
}

export function ProfileChangeResubmit(props: ResubmitProps) {
  const { t } = useTranslation()
  const submit = useResubmit('profile', props)
  return (
    <ModalForm
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('approval.op.resubmit')}
      description={props.detail.request.summary}
      schema={profileChangeSchema}
      columns={2}
      widthClassName="sm:max-w-2xl"
      confirm
      submitText={t('me.submit')}
      fields={useProfileFields()}
      defaultValues={profileValues(props.detail.payload as unknown as ProfileChange)}
      onSubmit={(v) => submit(v)}
    />
  )
}

export function BankAccountChangeResubmit(props: ResubmitProps) {
  const { t } = useTranslation()
  const submit = useResubmit('bankAccount', props)
  return (
    <ModalForm
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('approval.op.resubmit')}
      description={props.detail.request.summary}
      schema={bankAccountChangeSchema}
      columns={2}
      widthClassName="sm:max-w-2xl"
      confirm
      submitText={t('me.submit')}
      fields={useBankFields()}
      defaultValues={bankValues(props.detail.payload as unknown as BankAccountChange)}
      onSubmit={(v) => submit(v as never)}
    />
  )
}

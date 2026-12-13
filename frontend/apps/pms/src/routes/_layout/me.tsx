import { createFileRoute, Link } from '@tanstack/react-router'
import {
  CalendarDaysIcon,
  FileClockIcon,
  FilePenIcon,
  PencilIcon,
  UserRoundXIcon,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '@sorark/raku/core'
import {
  Descriptions,
  EnumTag,
  ModalForm,
  PageContainer,
  SectionTitle,
  type DescriptionItem,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@sorark/raku/ui/card'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { BankAccountChangeDialog, ProfileChangeDialog } from '@/components/employee/change-requests'
import { useEmployeeLabels } from '@/components/employee/use-employee-labels'
import { useActiveChangeRequest, type ChangeRequestKind } from '@/services/change-requests'
import { useLeave } from '@/services/leave'
import { useMyBankAccount, useMyEmployee, useUpdateMyContact } from '@/services/me'
import { BANK_ACCOUNT_TYPES, type BankAccount } from '@/types/bank-account'
import { isInternal, myContactSchema, type MyEmployee } from '@/types/employee'
import { partnerLabel } from '@/types/partner'

/** マイページ：登录即可。本人的社員信息、振込口座（只读），联系方式可以直接修改 */
export const Route = createFileRoute('/_layout/me')({
  component: MyPage,
})

function MyPage() {
  const { t } = useTranslation()
  const { data: me, isPending, error } = useMyEmployee()

  return (
    <PageContainer title={t('me.title')} description={me ? t('me.description') : undefined}>
      {me ? (
        <Profile me={me} />
      ) : isPending ? (
        <Skeleton className="h-96" />
      ) : (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center text-sm text-muted-foreground">
            <UserRoundXIcon className="size-8" />
            {error instanceof ApiError && error.status === 404 ? t('me.notLinked') : error?.message}
          </CardContent>
        </Card>
      )}
    </PageContainer>
  )
}

function Section({
  title,
  description,
  extra,
  items,
  testId,
}: {
  title: string
  description?: string
  extra?: ReactNode
  items: DescriptionItem[]
  testId?: string
}) {
  return (
    <Card className="gap-4" data-testid={testId}>
      <CardHeader className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1.5">
          <SectionTitle as="h2" className="text-base">
            {title}
          </SectionTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
        {extra}
      </CardHeader>
      <CardContent>
        <Descriptions items={items} columns={2} />
      </CardContent>
    </Card>
  )
}

function Profile({ me }: { me: MyEmployee }) {
  const { t } = useTranslation()
  const { f, typeMap, statusMap, genderLabel } = useEmployeeLabels()
  const [editing, setEditing] = useState(false)
  const [requesting, setRequesting] = useState(false)
  const update = useUpdateMyContact()

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Section
        title={t('employee.sections.basic')}
        testId="my-profile"
        extra={<RequestButton kind="profile" onRequest={() => setRequesting(true)} />}
        items={[
          { label: f.code, value: me.code },
          { label: f.type, value: <EnumTag value={me.type} map={typeMap} /> },
          { label: f.name, value: me.name },
          { label: f.nameKana, value: me.nameKana },
          { label: f.nameRomaji, value: me.nameRomaji ?? '-' },
          { label: f.gender, value: genderLabel(me.gender) },
          { label: f.birthDate, value: me.birthDate ?? '-' },
        ]}
      />
      <Section
        title={t('employee.sections.affiliation')}
        items={[
          { label: f.dept, value: me.deptName ?? '-' },
          { label: f.position, value: me.positionName ?? '-' },
          { label: f.company, value: partnerLabel({ code: me.partnerCode, name: me.partnerName }) },
          { label: f.status, value: <EnumTag value={me.status} map={statusMap} /> },
          { label: f.hireDate, value: me.hireDate },
          { label: f.retireDate, value: me.retireDate ?? '-' },
        ]}
      />
      <Section
        title={t('employee.sections.contact')}
        testId="my-contact"
        extra={
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            <PencilIcon />
            {t('common.edit')}
          </Button>
        }
        items={[
          { label: f.email, value: me.email ?? '-' },
          { label: f.phone, value: me.phone ?? '-' },
          { label: f.postalCode, value: me.postalCode ?? '-' },
          { label: f.address, value: me.address ?? '-', span: 2 },
          { label: f.nearestStation, value: me.nearestStation ?? '-' },
        ]}
      />
      {/* 振込口座は正社員・契約社員だけ（BP・個人事業主への支払は取引先の口座へ） */}
      {isInternal(me.type) && <MyBankAccount me={me} />}
      <MyLeave me={me} />
      <ProfileChangeDialog me={me} open={requesting} onOpenChange={setRequesting} />

      <ModalForm
        title={t('me.editContact')}
        description={t('me.editContactDescription')}
        open={editing}
        onOpenChange={setEditing}
        schema={myContactSchema}
        defaultValues={{
          phone: me.phone ?? '',
          postalCode: me.postalCode ?? '',
          address: me.address ?? '',
          nearestStation: me.nearestStation ?? '',
          version: me.version,
        }}
        fields={[
          { name: 'phone', label: f.phone, placeholder: '090-1234-5678' },
          { name: 'postalCode', label: f.postalCode, placeholder: '123-4567' },
          { name: 'address', label: f.address },
          { name: 'nearestStation', label: f.nearestStation },
        ]}
        onSubmit={(data) => update.mutateAsync(data)}
      />
    </div>
  )
}

/**
 * 变更申请的按钮：有进行中（承认中・已退回）的申请时，改为打开该申请（同一种类只能有一个）
 */
function RequestButton({
  kind,
  label,
  onRequest,
}: {
  kind: ChangeRequestKind
  label?: string
  onRequest: () => void
}) {
  const { t } = useTranslation()
  const active = useActiveChangeRequest(kind)
  if (active) {
    return (
      <Button variant="outline" size="sm" asChild>
        <Link to="/approvals/$id" params={{ id: active.id }}>
          <FileClockIcon />
          {t(active.status === 'returned' ? 'me.returned' : 'me.pending')}
        </Link>
      </Button>
    )
  }
  return (
    <Button variant="outline" size="sm" onClick={onRequest}>
      <FilePenIcon />
      {label ?? t('me.requestChange')}
    </Button>
  )
}

/** 振込口座（只读）。变更需要申请 */
function MyBankAccount({ me }: { me: MyEmployee }) {
  const { t } = useTranslation()
  const { data: account, isPending } = useMyBankAccount()
  const [requesting, setRequesting] = useState(false)
  const f = (k: string) => t(`bankAccount.fields.${k as 'bank'}`)
  const typeLabel = (v: string) =>
    BANK_ACCOUNT_TYPES.includes(v as BankAccount['accountType'])
      ? t(`bankAccount.types.${v as BankAccount['accountType']}`)
      : v

  if (isPending) return <Skeleton className="h-40" />
  return (
    <>
      <Section
        title={t('bankAccount.title')}
        description={t('me.bankAccountDescription')}
        testId="my-bank-account"
        extra={
          <RequestButton
            kind="bankAccount"
            label={account ? undefined : t('me.requestRegister')}
            onRequest={() => setRequesting(true)}
          />
        }
        items={
          account
            ? [
                { label: f('bank'), value: `${account.bankCode} ${account.bankName}` },
                { label: f('branch'), value: `${account.branchCode} ${account.branchName}` },
                { label: f('accountType'), value: typeLabel(account.accountType) },
                { label: f('accountNumber'), value: account.accountNumber },
                { label: f('accountHolder'), value: account.accountHolder, span: 2 },
              ]
            : [{ label: t('bankAccount.title'), value: t('bankAccount.notRegistered') }]
        }
      />
      <BankAccountChangeDialog
        me={me}
        account={account ?? null}
        open={requesting}
        onOpenChange={setRequesting}
      />
    </>
  )
}

/** 30.0 → 30、2.5 → 2.5 */
const days = (d: string) => String(Number(d))

/** 年休（正社員・契約社員のみ）：残日数・申請中・次回付与・直近の失効。明細は年休画面へ */
function MyLeave({ me }: { me: MyEmployee }) {
  const { t } = useTranslation()
  const { data: leave, isPending } = useLeave(me.id)
  const f = (k: 'remaining' | 'pending' | 'used' | 'nextGrant') => t(`leave.fields.${k}`)

  if (isPending) return <Skeleton className="h-40" />
  if (!leave?.eligible) return null
  const b = leave.balance
  // 失効が近い付与（残りがあるもの）。古い付与から消化されるので、最も早く失効するもの
  const expiring = leave.grants
    .filter((g) => !g.expired && Number(g.remainingDays) > 0)
    .sort((a, c) => a.expireDate.localeCompare(c.expireDate))[0]
  const daysValue = (d: string) => t('leave.daysValue', { days: days(d) })

  return (
    <Section
      title={t('me.leaveTitle')}
      description={t('me.leaveDescription')}
      testId="my-leave"
      extra={
        <Button variant="outline" size="sm" asChild>
          <Link to="/leaves/$employeeId" params={{ employeeId: me.id }}>
            <CalendarDaysIcon />
            {t('me.leaveDetail')}
          </Link>
        </Button>
      }
      items={[
        {
          label: f('remaining'),
          value: (
            <span className="text-lg font-semibold tabular-nums">{daysValue(b.remaining)}</span>
          ),
        },
        { label: f('pending'), value: daysValue(b.pending) },
        { label: f('used'), value: daysValue(b.used) },
        {
          label: f('nextGrant'),
          value: leave.nextGrantDate
            ? t('leave.nextGrantText', {
                date: leave.nextGrantDate,
                days: days(leave.nextGrantDays ?? '0'),
              })
            : '-',
        },
        {
          label: t('me.leaveExpiring'),
          value: expiring
            ? t('me.leaveExpiringText', {
                date: expiring.expireDate,
                days: days(expiring.remainingDays),
              })
            : '-',
          span: 2,
        },
      ]}
    />
  )
}

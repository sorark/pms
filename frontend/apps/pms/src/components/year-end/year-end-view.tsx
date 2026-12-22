import { Link } from '@tanstack/react-router'
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ExternalLinkIcon,
  FileTextIcon,
  PencilIcon,
  SendIcon,
  Undo2Icon,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'
import { formatDateTime } from '@sorark/raku/core'
import {
  Amount,
  DataTable,
  Descriptions,
  EnumTag,
  ModalForm,
  SectionTitle,
  UpdatedInfo,
  type DataTableColumnDef,
  type DescriptionItem,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent } from '@sorark/raku/ui/card'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { FileList } from '@/components/file-list'
import { openWithholdingSlip, useYearEnd, useYearEndActions } from '@/services/year-end'
import {
  INSURANCE_FIELDS,
  PREV_AMOUNT_FIELDS,
  yearEndReopenSchema,
  type YearEnd,
  type YearEndDependent,
} from '@/types/year-end'
import { useYearEndLabels } from './use-year-end-labels'
import { YearEndForm } from './year-end-form'
import { PriorPayments } from './prior-payments'
import { YearEndResultCard } from './year-end-result'

/**
 * 年末調整の申告（社員 × 年）の表示と入力・提出。employeeId を省略すると自分の申告、
 * 指定すると人事の画面（入力・提出できるかは后台の editable、差し戻しは reopenable）
 */
export function YearEndView({
  year,
  employeeId,
  onYearChange,
  notFound,
}: {
  year: number
  employeeId?: string
  onYearChange: (year: number) => void
  /** 申告を読めなかったとき（社員が紐付いていない・対象外）の表示 */
  notFound?: (error: unknown) => React.ReactNode
}) {
  const { t } = useTranslation()
  const { data, isPending, error } = useYearEnd(year, employeeId)
  const [editing, setEditing] = useState(false)

  const nav = (
    <div className="flex items-center gap-1">
      <Button
        variant="outline"
        size="icon"
        aria-label={t('yearEnd.prevYear')}
        disabled={editing}
        onClick={() => onYearChange(year - 1)}
      >
        <ChevronLeftIcon />
      </Button>
      <span className="min-w-20 text-center font-semibold tabular-nums" data-testid="year-end-year">
        {t('yearEnd.yearLabel', { year })}
      </span>
      <Button
        variant="outline"
        size="icon"
        aria-label={t('yearEnd.nextYear')}
        disabled={editing}
        onClick={() => onYearChange(year + 1)}
      >
        <ChevronRightIcon />
      </Button>
    </div>
  )

  if (isPending) return <Skeleton className="h-96" />
  if (!data) return <>{notFound ? notFound(error) : null}</>
  return (
    <div className="space-y-4">
      <Header
        data={data}
        nav={nav}
        editing={editing}
        proxy={!!employeeId}
        onEdit={() => setEditing(true)}
      />
      {editing ? (
        <YearEndForm
          key={`${data.employeeId}-${data.year}-${data.version}`}
          data={data}
          onDone={() => setEditing(false)}
        />
      ) : (
        <>
          <YearEndResultCard data={data} />
          {/* 人事の社員別画面：導入前の給与支払実績 */}
          {employeeId && <PriorPayments employeeId={data.employeeId} year={year} />}
          <YearEndSummary data={data} />
        </>
      )}
    </div>
  )
}

function Header({
  data,
  nav,
  editing,
  proxy,
  onEdit,
}: {
  data: YearEnd
  nav: React.ReactNode
  editing: boolean
  proxy: boolean
  onEdit: () => void
}) {
  const { t } = useTranslation()
  const { stateMap } = useYearEndLabels()
  const notice =
    data.status === 'pending'
      ? t('yearEnd.pendingNotice')
      : data.status === 'returned'
        ? t('yearEnd.returnedNotice')
        : data.status === 'confirmed'
          ? t('yearEnd.confirmedNotice', {
              by: [data.confirmedByName, data.confirmedAt && formatDateTime(data.confirmedAt)]
                .filter(Boolean)
                .join(' '),
            })
          : null
  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          {nav}
          <EnumTag value={data.status} map={stateMap} />
          {!editing && (
            <div className="ml-auto flex flex-wrap gap-2">
              {data.approval && (
                <Button asChild variant="outline">
                  <Link to="/approvals/$id" params={{ id: data.approval.id }}>
                    <ExternalLinkIcon />
                    {t('yearEnd.viewApproval')}
                  </Link>
                </Button>
              )}
              {data.withholdingSlip && (
                <Button
                  variant="outline"
                  onClick={() => void openWithholdingSlip(data.employeeId, data.year)}
                >
                  <FileTextIcon />
                  {t('yearEnd.withholdingSlip')}
                </Button>
              )}
              {data.editable && (
                <Button variant="outline" onClick={onEdit}>
                  <PencilIcon />
                  {t('yearEnd.edit')}
                </Button>
              )}
              {data.editable && data.id && <SubmitButton data={data} />}
              {data.reopenable && <ReopenButton data={data} />}
            </div>
          )}
        </div>
        {notice && (
          <p className="rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm">
            {notice}
          </p>
        )}
        {data.previousCopied && data.editable && (
          <p className="rounded-md border px-3 py-2 text-sm text-muted-foreground">
            {t('yearEnd.previousCopied')}
          </p>
        )}
        {proxy && data.editable && (
          <p className="text-sm text-muted-foreground">
            {t('yearEnd.proxyNotice', { name: data.employeeName })}
          </p>
        )}
        {data.updatedAt && <UpdatedInfo at={data.updatedAt} by={data.updatedByName} />}
      </CardContent>
    </Card>
  )
}

/** 申告の内容（読み取り）。承認画面でも使う */
export function YearEndSummary({ data }: { data: YearEnd }) {
  const { t } = useTranslation()
  const l = useYearEndLabels()
  const f = (k: string) => t(`yearEnd.fields.${k}` as never)
  const yen = (v: string) => <Amount value={v} currency={data.currency} />
  const self: DescriptionItem[] = [
    { label: f('selfDisability'), value: l.disabilityLabel(data.selfDisability) },
    { label: f('widow'), value: l.widowLabel(data.widow) },
    { label: f('workingStudent'), value: l.yesNo(data.workingStudent) },
    { label: f('otherIncome'), value: yen(data.otherIncome) },
  ]
  const insurance: DescriptionItem[] = INSURANCE_FIELDS.map((k) => ({
    label: f(k),
    value: yen(data[k]),
  }))
  const previous: DescriptionItem[] = [
    { label: f('prevCompany'), value: data.prevCompany ?? '-' },
    ...PREV_AMOUNT_FIELDS.map((k) => ({ label: f(k), value: yen(data[k]) })),
  ]
  const columns: DataTableColumnDef<YearEndDependent>[] = [
    {
      accessorKey: 'name',
      header: f('name'),
      meta: { mobile: 'title' },
      cell: ({ row }) => (
        <div>
          <div>{row.original.name}</div>
          {row.original.nameKana && (
            <div className="text-xs text-muted-foreground">{row.original.nameKana}</div>
          )}
        </div>
      ),
    },
    {
      accessorKey: 'relation',
      header: f('relation'),
      cell: ({ row }) => l.relationLabel(row.original.relation),
    },
    { accessorKey: 'birthDate', header: f('birthDate') },
    {
      accessorKey: 'income',
      header: f('income'),
      meta: { align: 'right' },
      cell: ({ row }) => yen(row.original.income),
    },
    {
      accessorKey: 'livingTogether',
      header: f('livingTogether'),
      cell: ({ row }) => l.yesNo(row.original.livingTogether),
    },
    {
      accessorKey: 'disability',
      header: f('disability'),
      cell: ({ row }) => l.disabilityLabel(row.original.disability),
    },
    {
      accessorKey: 'nonResident',
      header: f('nonResident'),
      cell: ({ row }) => l.yesNo(row.original.nonResident),
    },
    { accessorKey: 'note', header: f('dependentNote'), cell: ({ row }) => row.original.note ?? '' },
  ]
  return (
    <Card data-testid="year-end-summary">
      <CardContent className="space-y-6">
        <section className="space-y-3">
          <SectionTitle>{t('yearEnd.sections.self')}</SectionTitle>
          <Descriptions items={self} columns={4} />
        </section>
        <section className="space-y-3">
          <SectionTitle>{t('yearEnd.sections.dependents')}</SectionTitle>
          <DataTable
            columns={columns}
            data={data.dependents}
            emptyText={t('yearEnd.noDependents')}
            paginate={false}
            columnToggle={false}
          />
        </section>
        <section className="space-y-3">
          <SectionTitle>{t('yearEnd.sections.insurance')}</SectionTitle>
          <Descriptions items={insurance} columns={4} />
        </section>
        <section className="space-y-3">
          <SectionTitle>{t('yearEnd.sections.previous')}</SectionTitle>
          <Descriptions items={previous} columns={4} />
        </section>
        <section className="space-y-3">
          <SectionTitle>{t('yearEnd.sections.housing')}</SectionTitle>
          <Descriptions
            items={[{ label: f('housingLoanCredit'), value: yen(data.housingLoanCredit) }]}
            columns={4}
          />
        </section>
        <section className="space-y-3">
          <SectionTitle>{t('yearEnd.sections.other')}</SectionTitle>
          <Descriptions
            items={[
              { label: f('files'), value: <FileList files={data.files} /> },
              { label: f('note'), value: data.note ?? '-' },
            ]}
            columns={1}
          />
        </section>
      </CardContent>
    </Card>
  )
}

/** 提出（未提出）・再提出（差し戻し）：確認してから申請する */
function SubmitButton({ data }: { data: YearEnd }) {
  const { t } = useTranslation()
  const { submit, resubmit } = useYearEndActions()
  const returned = data.status === 'returned' && data.approval
  const label = returned ? t('yearEnd.resubmit') : t('yearEnd.submit')
  return (
    <ModalForm
      title={returned ? t('yearEnd.resubmit') : t('yearEnd.submitTitle')}
      description={t('yearEnd.submitDescription', { year: data.year })}
      trigger={
        <Button>
          <SendIcon />
          {label}
        </Button>
      }
      schema={z.object({})}
      fields={[]}
      defaultValues={{}}
      submitText={label}
      onSubmit={async () => {
        if (returned && data.approval)
          await resubmit.mutateAsync({
            approvalId: data.approval.id,
            version: data.approval.version,
          })
        else await submit.mutateAsync(data)
        toast.success(t('yearEnd.submitted'))
      }}
    />
  )
}

/** 確定した申告を差し戻す（人事、理由は本人に通知） */
function ReopenButton({ data }: { data: YearEnd }) {
  const { t } = useTranslation()
  const { reopen } = useYearEndActions()
  return (
    <ModalForm
      title={t('yearEnd.reopenTitle')}
      description={t('yearEnd.reopenDescription')}
      trigger={
        <Button variant="outline">
          <Undo2Icon />
          {t('yearEnd.reopen')}
        </Button>
      }
      schema={yearEndReopenSchema}
      fields={[{ name: 'reason', label: t('yearEnd.reopenReason'), type: 'textarea' }]}
      defaultValues={{ version: data.version, reason: '' }}
      submitText={t('yearEnd.reopen')}
      onSubmit={async (values) => {
        await reopen.mutateAsync({ id: data.id!, data: values })
        toast.success(t('yearEnd.reopened'))
      }}
    />
  )
}

import { HistoryIcon, PencilIcon, PlusIcon, StarIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAccess } from '@sorark/raku/core'
import {
  Access,
  ConfirmButton,
  DataTable,
  ModalForm,
  SectionTitle,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { SYSTEM_PERMISSIONS, type ChangeLabels } from '@sorark/raku/system'
import { Badge } from '@sorark/raku/ui/badge'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@sorark/raku/ui/card'
import { HistoryDialog } from '@/components/history-dialog'
import { useContacts, useContactWrites } from '@/services/partners'
import { toKatakana } from '@/types/employee'
import {
  contactFormSchema,
  type ContactFormInput,
  type Partner,
  type PartnerContact,
} from '@/types/partner'

const FIELD_KEYS = [
  'name',
  'nameKana',
  'department',
  'title',
  'email',
  'phone',
  'mobile',
  'primary',
  'note',
] as const

const EMPTY: PartnerContact[] = []

/** 先方担当者の一覧と追加・編集・削除（主担当は一人） */
export function ContactsCard({ partner }: { partner: Partner }) {
  const { t } = useTranslation()
  const can = useAccess()
  const { data, isFetching } = useContacts(partner.id)
  const { save, remove } = useContactWrites(partner.id)
  // undefined：閉じている、null：追加、それ以外：編集
  const [editing, setEditing] = useState<PartnerContact | null>()
  const [history, setHistory] = useState<PartnerContact | null>(null)
  const f = Object.fromEntries(
    FIELD_KEYS.map((k) => [k, t(`partner.contacts.fields.${k}`)]),
  ) as Record<(typeof FIELD_KEYS)[number], string>

  const columns: DataTableColumnDef<PartnerContact>[] = [
    {
      accessorKey: 'name',
      meta: { title: f.name, mobile: 'title' },
      header: f.name,
      cell: ({ row }) => (
        <div>
          <span className="font-medium">{row.original.name}</span>
          {row.original.primary && (
            <Badge variant="secondary" className="ml-2">
              <StarIcon aria-hidden />
              {t('partner.contacts.primary')}
            </Badge>
          )}
          {row.original.nameKana && (
            <span className="block text-xs text-muted-foreground">{row.original.nameKana}</span>
          )}
        </div>
      ),
    },
    {
      id: 'department',
      meta: { title: f.department },
      header: f.department,
      cell: ({ row }) =>
        [row.original.department, row.original.title].filter(Boolean).join(' / ') || '-',
    },
    {
      accessorKey: 'email',
      meta: { title: f.email },
      header: f.email,
      cell: ({ row }) =>
        row.original.email ? (
          <a href={`mailto:${row.original.email}`} className="text-primary hover:underline">
            {row.original.email}
          </a>
        ) : (
          '-'
        ),
    },
    {
      id: 'phone',
      meta: { title: f.phone },
      header: f.phone,
      cell: ({ row }) =>
        [row.original.phone, row.original.mobile].filter(Boolean).join(' / ') || '-',
    },
    {
      id: 'actions',
      header: t('common.actions'),
      enableHiding: false,
      meta: { width: 120, mobile: 'actions' },
      cell: ({ row }) => (
        <div className="flex gap-1">
          <Access permission={SYSTEM_PERMISSIONS.auditView}>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('system.audit.history')}
              onClick={() => setHistory(row.original)}
            >
              <HistoryIcon />
            </Button>
          </Access>
          <Access permission="partner:edit">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('common.edit')}
              onClick={() => setEditing(row.original)}
            >
              <PencilIcon />
            </Button>
            <ConfirmButton
              variant="ghost"
              size="icon-sm"
              aria-label={t('common.delete')}
              danger
              title={t('partner.contacts.deleteConfirm', { name: row.original.name })}
              onConfirm={() => remove.mutateAsync(row.original)}
            >
              <Trash2Icon className="text-destructive" />
            </ConfirmButton>
          </Access>
        </div>
      ),
    },
  ]
  // 履歴も編集もできない人には操作列を出さない
  const visible =
    can('partner:edit') || can(SYSTEM_PERMISSIONS.auditView)
      ? columns
      : columns.filter((c) => c.id !== 'actions')

  const historyLabels: ChangeLabels = { fields: f }
  const c = editing ?? undefined
  const defaults: ContactFormInput = {
    name: c?.name ?? '',
    nameKana: c?.nameKana ?? '',
    department: c?.department ?? '',
    title: c?.title ?? '',
    email: c?.email ?? '',
    phone: c?.phone ?? '',
    mobile: c?.mobile ?? '',
    // 最初の担当者は主担当
    primary: c ? c.primary : (data ?? EMPTY).length === 0,
    note: c?.note ?? '',
    version: c?.version ?? null,
  }

  return (
    <Card className="gap-4" data-testid="partner-contacts">
      <CardHeader className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1.5">
          <SectionTitle as="h2" className="text-base">
            {t('partner.contacts.title')}
          </SectionTitle>
          <CardDescription>{t('partner.contacts.description')}</CardDescription>
        </div>
        <Access permission="partner:edit">
          <Button size="sm" variant="outline" onClick={() => setEditing(null)}>
            <PlusIcon />
            {t('partner.contacts.create')}
          </Button>
        </Access>
      </CardHeader>
      <CardContent>
        <DataTable
          columns={visible}
          data={data ?? EMPTY}
          loading={isFetching}
          emptyText={t('partner.contacts.empty')}
        />
      </CardContent>

      <ModalForm
        title={t(editing ? 'partner.contacts.edit' : 'partner.contacts.create')}
        description={partner.name}
        open={editing !== undefined}
        onOpenChange={(open) => !open && setEditing(undefined)}
        schema={contactFormSchema}
        columns={2}
        widthClassName="sm:max-w-2xl"
        aiFill={{ context: t('partner.contacts.title') }}
        fields={[
          { name: 'name', label: f.name, placeholder: '山田 太郎' },
          {
            name: 'nameKana',
            label: f.nameKana,
            placeholder: 'ヤマダ タロウ',
            normalize: toKatakana,
          },
          { name: 'department', label: f.department },
          { name: 'title', label: f.title },
          { name: 'email', label: f.email, placeholder: 'name@example.com', span: 2 },
          { name: 'phone', label: f.phone, placeholder: '03-1234-5678' },
          { name: 'mobile', label: f.mobile, placeholder: '090-1234-5678' },
          { name: 'primary', label: f.primary, type: 'switch', span: 2 },
          { name: 'note', label: f.note, type: 'textarea', span: 2 },
        ]}
        defaultValues={defaults}
        onSubmit={(values) => save.mutateAsync({ id: editing?.id, data: values })}
      />
      <HistoryDialog
        entityType="partnerContact"
        target={history ? { id: history.id, name: history.name } : null}
        labels={historyLabels}
        onClose={() => setHistory(null)}
      />
    </Card>
  )
}

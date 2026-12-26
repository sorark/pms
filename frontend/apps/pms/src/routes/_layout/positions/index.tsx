import { createFileRoute } from '@tanstack/react-router'
import { HistoryIcon, PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { requirePermission } from '@sorark/raku/core'
import {
  Access,
  ConfirmButton,
  DataTable,
  ModalForm,
  PageContainer,
  UpdatedInfo,
  type DataTableColumnDef,
} from '@sorark/raku/pro'
import { SYSTEM_PERMISSIONS } from '@sorark/raku/system'
import { Button } from '@sorark/raku/ui/button'
import { HistoryDialog } from '@/components/history-dialog'
import { usePositionWrites, usePositions } from '@/services/organization'
import { positionFormSchema, type Position } from '@/types/position'

/** 役職一览登录即可查看，维护需要 position:edit */
export const Route = createFileRoute('/_layout/positions/')({
  beforeLoad: requirePermission('position:edit'),
  component: PositionsPage,
})

function PositionsPage() {
  const { t } = useTranslation()
  const { data: positions = [], isFetching } = usePositions()
  const { create, update, remove } = usePositionWrites()
  /** null = 关闭；'new' = 新建 */
  const [editing, setEditing] = useState<Position | 'new' | null>(null)
  const [historyOf, setHistoryOf] = useState<Position | null>(null)

  const f = (key: 'code' | 'name' | 'sort') => t(`position.fields.${key}`)
  const editingPosition = editing && editing !== 'new' ? editing : undefined

  const columns: DataTableColumnDef<Position>[] = [
    { accessorKey: 'name', meta: { title: f('name'), mobile: 'title' }, header: f('name') },
    { accessorKey: 'code', meta: { title: f('code') }, header: f('code') },
    {
      accessorKey: 'sort',
      meta: { title: f('sort'), width: 80, align: 'right' },
      header: f('sort'),
    },
    {
      accessorKey: 'updatedAt',
      meta: { title: t('common.lastUpdated'), mobile: 'hidden' },
      header: t('common.lastUpdated'),
      cell: ({ row }) => (
        <UpdatedInfo at={row.original.updatedAt} by={row.original.updatedByName} />
      ),
    },
    {
      id: 'actions',
      header: t('common.actions'),
      enableHiding: false,
      meta: {
        width: 140,
        mobile: 'actions',
        permission: [SYSTEM_PERMISSIONS.auditView, 'position:edit'],
      },
      cell: ({ row }) => (
        <div className="flex gap-1">
          <Access permission={SYSTEM_PERMISSIONS.auditView}>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('system.audit.history')}
              onClick={() => setHistoryOf(row.original)}
            >
              <HistoryIcon />
            </Button>
          </Access>
          <Access permission="position:edit">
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
              title={t('position.deleteConfirm', { name: row.original.name })}
              onConfirm={() => remove.mutateAsync(row.original)}
            >
              <Trash2Icon className="text-destructive" />
            </ConfirmButton>
          </Access>
        </div>
      ),
    },
  ]

  return (
    <PageContainer
      title={t('position.title')}
      description={t('position.description')}
      extra={
        <Access permission="position:edit">
          <Button onClick={() => setEditing('new')}>
            <PlusIcon />
            {t('position.create')}
          </Button>
        </Access>
      }
    >
      <DataTable columns={columns} data={positions} loading={isFetching} />

      <ModalForm
        title={editingPosition ? t('position.edit') : t('position.create')}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        schema={positionFormSchema}
        fields={[
          { name: 'code', label: f('code'), placeholder: 'P10' },
          { name: 'name', label: f('name') },
          { name: 'sort', label: f('sort'), type: 'number' },
        ]}
        defaultValues={
          editingPosition
            ? {
                code: editingPosition.code,
                name: editingPosition.name,
                sort: editingPosition.sort,
                version: editingPosition.version,
              }
            : { code: '', name: '', sort: (positions.at(-1)?.sort ?? 0) + 10 }
        }
        onSubmit={(values) =>
          editingPosition
            ? update.mutateAsync({ id: editingPosition.id, data: values })
            : create.mutateAsync(values)
        }
      />

      <HistoryDialog
        entityType="position"
        target={historyOf}
        labels={{ fields: { code: f('code'), name: f('name'), sort: f('sort') } }}
        onClose={() => setHistoryOf(null)}
      />
    </PageContainer>
  )
}

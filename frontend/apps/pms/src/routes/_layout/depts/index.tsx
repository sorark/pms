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
import { SYSTEM_PERMISSIONS, type ChangeLabels } from '@sorark/raku/system'
import { Button } from '@sorark/raku/ui/button'
import { HistoryDialog } from '@/components/history-dialog'
import { useDeptWrites, useDepts } from '@/services/organization'
import { deptFormSchema, deptOptions, flattenDeptTree, type Dept } from '@/types/dept'

/** 部署一览登录即可查看，维护需要 dept:edit */
export const Route = createFileRoute('/_layout/depts/')({
  beforeLoad: requirePermission('dept:edit'),
  component: DeptsPage,
})

type Row = Dept & { depth: number }
type Editing = { parentId?: string } | Dept

/** 自己和自己的下级不能作为上级 */
function selfAndDescendants(depts: Dept[], id: string) {
  const ids = new Set([id])
  let changed = true
  while (changed) {
    changed = false
    for (const d of depts) {
      if (d.parentId && ids.has(d.parentId) && !ids.has(d.id)) {
        ids.add(d.id)
        changed = true
      }
    }
  }
  return ids
}

function DeptsPage() {
  const { t } = useTranslation()
  const { data: depts = [], isFetching } = useDepts()
  const { create, update, remove } = useDeptWrites()
  const [editing, setEditing] = useState<Editing | null>(null)
  const [historyOf, setHistoryOf] = useState<Dept | null>(null)

  const rows = flattenDeptTree(depts)
  const f = (key: 'code' | 'name' | 'parent' | 'sort') => t(`dept.fields.${key}`)
  const editingDept = editing && 'id' in editing ? editing : undefined

  const columns: DataTableColumnDef<Row>[] = [
    {
      accessorKey: 'name',
      meta: { title: f('name'), mobile: 'title' },
      header: f('name'),
      cell: ({ row }) => (
        <span style={{ paddingLeft: `${row.original.depth * 1.5}rem` }}>{row.original.name}</span>
      ),
    },
    { accessorKey: 'code', meta: { title: f('code') }, header: f('code') },
    {
      accessorKey: 'sort',
      meta: { title: f('sort'), width: 80, align: 'right', mobile: 'hidden' },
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
        width: 180,
        mobile: 'actions',
        permission: [SYSTEM_PERMISSIONS.auditView, 'dept:edit'],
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
          <Access permission="dept:edit">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('dept.createChild')}
              title={t('dept.createChild')}
              onClick={() => setEditing({ parentId: row.original.id })}
            >
              <PlusIcon />
            </Button>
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
              title={t('dept.deleteConfirm', { name: row.original.name })}
              onConfirm={() => remove.mutateAsync(row.original)}
            >
              <Trash2Icon className="text-destructive" />
            </ConfirmButton>
          </Access>
        </div>
      ),
    },
  ]

  const deptName = new Map(depts.map((d) => [d.id, d.name]))
  const historyLabels: ChangeLabels = {
    fields: { code: f('code'), name: f('name'), parentId: f('parent'), sort: f('sort') },
    value: (field, value) =>
      field === 'parentId' && typeof value === 'string' ? deptName.get(value) : undefined,
  }

  const excluded = editingDept ? selfAndDescendants(depts, editingDept.id) : new Set<string>()

  return (
    <PageContainer
      title={t('dept.title')}
      description={t('dept.description')}
      extra={
        <Access permission="dept:edit">
          <Button onClick={() => setEditing({})}>
            <PlusIcon />
            {t('dept.create')}
          </Button>
        </Access>
      }
    >
      <DataTable columns={columns} data={rows} loading={isFetching} />

      {editing && (
        <ModalForm
          title={editingDept ? t('dept.edit') : t('dept.create')}
          open
          onOpenChange={(o) => !o && setEditing(null)}
          schema={deptFormSchema}
          fields={[
            {
              name: 'parentId',
              label: f('parent'),
              type: 'combobox',
              emptyLabel: t('dept.root'),
              options: deptOptions(depts.filter((d) => !excluded.has(d.id))),
            },
            { name: 'code', label: f('code'), placeholder: 'DEV1' },
            { name: 'name', label: f('name') },
            { name: 'sort', label: f('sort'), type: 'number' },
          ]}
          defaultValues={
            editingDept
              ? {
                  parentId: editingDept.parentId ?? '',
                  code: editingDept.code,
                  name: editingDept.name,
                  sort: editingDept.sort,
                  version: editingDept.version,
                }
              : { parentId: editing.parentId ?? '', code: '', name: '', sort: 0 }
          }
          onSubmit={(values) =>
            editingDept
              ? update.mutateAsync({ id: editingDept.id, data: values })
              : create.mutateAsync(values)
          }
        />
      )}

      <HistoryDialog
        entityType="dept"
        target={historyOf}
        labels={historyLabels}
        onClose={() => setHistoryOf(null)}
      />
    </PageContainer>
  )
}

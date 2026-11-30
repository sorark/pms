import { format } from 'date-fns'
import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Access } from '../../pro/access'
import { ConfirmButton } from '../../pro/confirm-button'
import { DataTable, type DataTableColumnDef } from '../../pro/data-table'
import { ModalForm } from '../../pro/modal-form'
import { PageContainer } from '../../pro/page-container'
import { Button } from '../../ui/button'
import { useCreateDept, useDepts, useRemoveDept, useUpdateDept } from '../api'
import { SYSTEM_PERMISSIONS } from '../permissions'
import { NONE, deptSchema, flattenDeptTree, type Dept } from '../types'

type Row = Dept & { depth: number }
type Editing = { mode: 'create'; parentId?: string } | { mode: 'edit'; dept: Dept }

/** 部门管理页面（路由 /system/depts，权限 system:dept:view） */
export function DeptsPage() {
  const { t } = useTranslation()
  const { data: depts = [], isFetching } = useDepts()
  const create = useCreateDept()
  const update = useUpdateDept()
  const remove = useRemoveDept()
  const [editing, setEditing] = useState<Editing | null>(null)

  const rows = flattenDeptTree(depts)
  const f = (key: 'name' | 'parent' | 'sort') => t(`system.dept.fields.${key}`)

  /** 编辑时不能选择自己和自己的下级作为上级 */
  const parentOptions = (selfId?: string) => {
    const excluded = new Set<string>()
    if (selfId) {
      excluded.add(selfId)
      let changed = true
      while (changed) {
        changed = false
        for (const d of depts) {
          if (d.parentId && excluded.has(d.parentId) && !excluded.has(d.id)) {
            excluded.add(d.id)
            changed = true
          }
        }
      }
    }
    return [
      { value: NONE, label: t('system.dept.root') },
      ...rows
        .filter((d) => !excluded.has(d.id))
        .map((d) => ({ value: d.id, label: `${'　'.repeat(d.depth)}${d.name}` })),
    ]
  }

  const columns: DataTableColumnDef<Row>[] = [
    {
      accessorKey: 'name',
      meta: { title: f('name') },
      header: f('name'),
      cell: ({ row }) => (
        <span style={{ paddingLeft: `${row.original.depth * 1.5}rem` }}>{row.original.name}</span>
      ),
    },
    { accessorKey: 'sort', meta: { title: f('sort'), width: 80 }, header: f('sort') },
    {
      accessorKey: 'createdAt',
      meta: { title: t('system.user.fields.createdAt') },
      header: t('system.user.fields.createdAt'),
      cell: ({ row }) => format(new Date(row.original.createdAt), 'yyyy-MM-dd HH:mm:ss'),
    },
    {
      id: 'actions',
      header: t('common.actions'),
      enableHiding: false,
      meta: { width: 140, permission: SYSTEM_PERMISSIONS.deptEdit },
      cell: ({ row }) => (
        <Access
          permission={SYSTEM_PERMISSIONS.deptEdit}
          fallback={<span className="text-muted-foreground">-</span>}
        >
          <div className="flex gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('system.dept.createChild')}
              onClick={() => setEditing({ mode: 'create', parentId: row.original.id })}
            >
              <PlusIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('common.edit')}
              onClick={() => setEditing({ mode: 'edit', dept: row.original })}
            >
              <PencilIcon />
            </Button>
            <ConfirmButton
              variant="ghost"
              size="icon-sm"
              aria-label={t('common.delete')}
              danger
              title={t('system.dept.deleteConfirm', { name: row.original.name })}
              description={t('common.irreversible')}
              onConfirm={() => remove.mutateAsync(row.original)}
            >
              <Trash2Icon className="text-destructive" />
            </ConfirmButton>
          </div>
        </Access>
      ),
    },
  ]

  const editingDept = editing?.mode === 'edit' ? editing.dept : undefined

  return (
    <PageContainer
      title={t('system.dept.title')}
      description={t('system.dept.description')}
      extra={
        <Access permission={SYSTEM_PERMISSIONS.deptEdit}>
          <Button onClick={() => setEditing({ mode: 'create' })}>
            <PlusIcon />
            {t('system.dept.create')}
          </Button>
        </Access>
      }
    >
      <DataTable columns={columns} data={rows} loading={isFetching} />

      {editing && (
        <ModalForm
          title={editingDept ? t('system.dept.edit') : t('system.dept.create')}
          open
          onOpenChange={(o) => !o && setEditing(null)}
          schema={deptSchema}
          fields={[
            {
              name: 'parentId',
              label: f('parent'),
              type: 'select',
              options: parentOptions(editingDept?.id),
            },
            { name: 'name', label: f('name') },
            { name: 'sort', label: f('sort'), type: 'number' },
          ]}
          defaultValues={
            editingDept
              ? {
                  parentId: editingDept.parentId ?? NONE,
                  name: editingDept.name,
                  sort: editingDept.sort,
                  version: editingDept.version,
                }
              : {
                  parentId: editing.mode === 'create' ? (editing.parentId ?? NONE) : NONE,
                  name: '',
                  sort: 0,
                }
          }
          onSubmit={(values) =>
            editingDept
              ? update.mutateAsync({ id: editingDept.id, data: values })
              : create.mutateAsync(values)
          }
        />
      )}
    </PageContainer>
  )
}

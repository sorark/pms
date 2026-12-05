import { HistoryIcon, PencilIcon, PlusIcon, Trash2Icon, UsersIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Access, ConfirmButton, ModalForm } from '@sorark/raku/pro'
import { SYSTEM_PERMISSIONS, type ChangeLabels, type Role } from '@sorark/raku/system'
import { Button } from '@sorark/raku/ui/button'
import { Checkbox } from '@sorark/raku/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@sorark/raku/ui/dialog'
import { Label } from '@sorark/raku/ui/label'
import { HistoryDialog } from '@/components/history-dialog'
import { useEmployeeLabels } from '@/components/employee/use-employee-labels'
import { useRoleRuleWrites, useRuleMembers, useRulePreview } from '@/services/role-rules'
import { deptOptions } from '@/types/dept'
import { EMPLOYEE_TYPES, type EmployeeType } from '@/types/employee'
import {
  roleRuleFormSchema,
  type RoleRule,
  type RoleRuleFormInput,
  type RuleMember,
} from '@/types/role-rule'

type Field = 'dept' | 'includeChildren' | 'position' | 'positionAndAbove' | 'employeeTypes' | 'note'

export function MemberCountButton({ rule, onClick }: { rule: RoleRule; onClick: () => void }) {
  const { t } = useTranslation()
  return (
    <Button
      variant="link"
      size="sm"
      className="ml-1 h-auto p-0"
      aria-label={t('roleRule.membersOf', { label: rule.conditionLabel })}
      onClick={onClick}
    >
      {t('roleRule.people', { count: rule.memberCount })}
    </Button>
  )
}

/** 角色的自动分配条件：一览、添加、编辑、删除、修改历史 */
export function RoleRulesDialog({
  role,
  rules,
  onClose,
  onMembers,
}: {
  role: Role | null
  rules: RoleRule[]
  onClose: () => void
  onMembers: (rule: RoleRule) => void
}) {
  const { t } = useTranslation()
  const { depts, positionOptions, positionName } = useEmployeeLabels()
  const { create, update, remove } = useRoleRuleWrites()
  const [editing, setEditing] = useState<RoleRule | 'new' | null>(null)
  const [historyOf, setHistoryOf] = useState<RoleRule | null>(null)

  const f = (key: Field) => t(`roleRule.fields.${key}`)
  const editingRule = editing && editing !== 'new' ? editing : undefined
  const deptName = new Map(depts.map((d) => [d.id, d.name]))

  const historyLabels: ChangeLabels = {
    fields: {
      deptId: f('dept'),
      includeChildren: f('includeChildren'),
      positionId: f('position'),
      positionAndAbove: f('positionAndAbove'),
      employeeTypes: f('employeeTypes'),
      note: f('note'),
    },
    value: (field, value) => {
      if (field === 'deptId') return deptName.get(value)
      if (field === 'positionId') return positionName(value)
      if (field === 'employeeTypes' && (EMPLOYEE_TYPES as readonly string[]).includes(value))
        return t(`employee.types.${value as EmployeeType}`)
      return undefined
    },
  }

  const defaultValues: RoleRuleFormInput = editingRule
    ? {
        deptId: editingRule.deptId ?? '',
        includeChildren: editingRule.includeChildren,
        positionId: editingRule.positionId ?? '',
        positionAndAbove: editingRule.positionAndAbove,
        employeeTypes: editingRule.employeeTypes,
        roleId: editingRule.roleId,
        note: editingRule.note ?? '',
        version: editingRule.version,
      }
    : {
        deptId: '',
        includeChildren: true,
        positionId: '',
        positionAndAbove: true,
        employeeTypes: [],
        roleId: role?.id ?? '',
        note: '',
      }

  return (
    <>
      <Dialog open={role !== null} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t('roleRule.dialogTitle', { role: role?.name ?? '' })}</DialogTitle>
            <DialogDescription>{t('roleRule.dialogDescription')}</DialogDescription>
          </DialogHeader>
          {rules.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {t('roleRule.noRules')}
            </p>
          ) : (
            <ul className="divide-y rounded-md border text-sm">
              {rules.map((r) => (
                <li key={r.id} className="flex items-start gap-2 p-3" data-testid="role-rule">
                  <div className="min-w-0 flex-1">
                    <div>
                      <span className="font-medium">{r.conditionLabel}</span>
                      <MemberCountButton rule={r} onClick={() => onMembers(r)} />
                    </div>
                    {r.note && <div className="text-muted-foreground">{r.note}</div>}
                  </div>
                  <Access permission={SYSTEM_PERMISSIONS.auditView}>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t('system.audit.history')}
                      onClick={() => setHistoryOf(r)}
                    >
                      <HistoryIcon />
                    </Button>
                  </Access>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('common.edit')}
                    onClick={() => setEditing(r)}
                  >
                    <PencilIcon />
                  </Button>
                  <ConfirmButton
                    variant="ghost"
                    size="icon-sm"
                    aria-label={t('common.delete')}
                    danger
                    title={t('roleRule.deleteConfirm', { label: r.conditionLabel })}
                    description={t('roleRule.deleteHint')}
                    onConfirm={() => remove.mutateAsync(r)}
                  >
                    <Trash2Icon className="text-destructive" />
                  </ConfirmButton>
                </li>
              ))}
            </ul>
          )}
          <div>
            <Button variant="outline" onClick={() => setEditing('new')}>
              <PlusIcon />
              {t('roleRule.create')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <ModalForm
        title={editingRule ? t('roleRule.edit') : t('roleRule.create')}
        description={role?.name}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        widthClassName="sm:max-w-xl"
        schema={roleRuleFormSchema}
        fields={[
          {
            name: 'deptId',
            label: f('dept'),
            type: 'combobox',
            emptyLabel: t('roleRule.any'),
            options: deptOptions(depts),
          },
          {
            name: 'includeChildren',
            label: f('includeChildren'),
            type: 'switch',
            hidden: (v) => !v.deptId,
          },
          {
            name: 'positionId',
            label: f('position'),
            type: 'select',
            emptyLabel: t('roleRule.any'),
            options: positionOptions,
          },
          {
            name: 'positionAndAbove',
            label: f('positionAndAbove'),
            type: 'switch',
            description: t('roleRule.positionAndAboveHint'),
            hidden: (v) => !v.positionId,
          },
          {
            name: 'employeeTypes',
            label: f('employeeTypes'),
            // 入力中の条件に合う対象者（保存前の試算）
            description: (v) => <PreviewMembers values={v} />,
            preview: (value) =>
              (value as EmployeeType[]).length
                ? (value as EmployeeType[]).map((k) => t(`employee.types.${k}`)).join(' / ')
                : t('roleRule.any'),
            render: (field) => (
              <TypeCheckboxes
                value={field.value as EmployeeType[]}
                onChange={field.onChange}
                labels={(k) => t(`employee.types.${k}`)}
              />
            ),
          },
          { name: 'note', label: f('note'), type: 'textarea' },
        ]}
        defaultValues={defaultValues}
        onSubmit={(values) =>
          editingRule
            ? update.mutateAsync({ id: editingRule.id, data: values })
            : create.mutateAsync(values)
        }
      />

      <HistoryDialog
        entityType="roleRule"
        target={historyOf && { id: historyOf.id, name: historyOf.conditionLabel }}
        labels={historyLabels}
        onClose={() => setHistoryOf(null)}
      />
    </>
  )
}

function TypeCheckboxes({
  value,
  onChange,
  labels,
}: {
  value: EmployeeType[]
  onChange: (v: EmployeeType[]) => void
  labels: (k: EmployeeType) => string
}) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-2 py-1.5">
      {EMPLOYEE_TYPES.map((k) => (
        <Label key={k} className="flex items-center gap-2 font-normal">
          <Checkbox
            checked={value.includes(k)}
            onCheckedChange={(checked) =>
              onChange(
                checked
                  ? EMPLOYEE_TYPES.filter((x) => x === k || value.includes(x))
                  : value.filter((x) => x !== k),
              )
            }
          />
          {labels(k)}
        </Label>
      ))}
    </div>
  )
}

/** 入力中の条件に合う対象者（保存前の試算）。FormDescription（<p>）の中に表示するので行内要素だけ */
function PreviewMembers({ values: v }: { values: RoleRuleFormInput }) {
  const { t } = useTranslation()
  const types = v.employeeTypes ?? []
  const empty = !v.deptId && !v.positionId && types.length === 0
  const { data, isFetching } = useRulePreview(
    empty
      ? null
      : {
          deptId: v.deptId || null,
          includeChildren: !!v.includeChildren,
          positionId: v.positionId || null,
          positionAndAbove: !!v.positionAndAbove,
          employeeTypes: types,
        },
  )
  if (empty) return <span data-testid="rule-preview">{t('roleRule.previewEmpty')}</span>
  return (
    <span data-testid="rule-preview" aria-live="polite">
      <span className="font-medium text-foreground">
        {t('roleRule.previewCount', { count: data?.length ?? 0 })}
      </span>
      {isFetching && <span className="ml-1">…</span>}
      {data && data.length > 0 && (
        <span className="mt-1 line-clamp-3 block">{data.map((m) => m.name).join('、')}</span>
      )}
    </span>
  )
}

export function MembersDialog({ rule, onClose }: { rule: RoleRule | null; onClose: () => void }) {
  const { t } = useTranslation()
  const { data = [], isPending } = useRuleMembers(rule?.id)
  return (
    <Dialog open={rule !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('roleRule.members')}</DialogTitle>
          <DialogDescription>
            {rule && `${rule.conditionLabel} → ${rule.roleName}`}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[60vh] overflow-y-auto">
          {!isPending && data.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {t('roleRule.noMembers')}
            </p>
          ) : (
            <MemberList members={data} />
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function MemberList({ members }: { members: RuleMember[] }) {
  return (
    <ul className="divide-y text-sm">
      {members.map((m) => (
        <li key={m.employeeId} className="flex items-center gap-3 py-2">
          <UsersIcon className="size-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <div className="font-medium">
              {m.name}
              <span className="ml-2 font-normal text-muted-foreground">{m.code}</span>
            </div>
            <div className="truncate text-muted-foreground">
              {[m.deptName, m.positionName].filter(Boolean).join(' / ')}
            </div>
          </div>
          <span className="text-muted-foreground">{m.username}</span>
        </li>
      ))}
    </ul>
  )
}

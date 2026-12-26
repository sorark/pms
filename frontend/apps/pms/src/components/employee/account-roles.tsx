import { useEffect, useId } from 'react'
import { useFormContext, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import type { Role } from '@sorark/raku/system'
import { Checkbox } from '@sorark/raku/ui/checkbox'
import { Label } from '@sorark/raku/ui/label'
import { useMatchedRoles, type MatchTarget } from '@/services/role-rules'

/**
 * 登录用户的角色选择（社員登録・アカウント作成）。权限规则按部署・役職・社員種別自动分配的角色显示为「勾选・不可改」，
 * 不作为手动角色保存（否则异动后权限不会跟着变）；其余角色可手动追加。
 */
export function AccountRoles({
  roles,
  value,
  onChange,
  target,
}: {
  roles: Role[]
  value: string[]
  onChange: (value: string[]) => void
  target: MatchTarget
}) {
  const { t } = useTranslation()
  const id = useId()
  const { data: matched = [] } = useMatchedRoles(target)
  const auto = new Map(matched.map((m) => [m.roleId, m.source]))
  // 已经自动分配的角色不再作为手动角色保存
  const redundant = value.filter((v) => auto.has(v))
  useEffect(() => {
    if (redundant.length) onChange(value.filter((v) => !auto.has(v)))
  })
  const toggle = (v: string, checked: boolean) =>
    onChange(checked ? [...value, v] : value.filter((x) => x !== v))
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {roles.map((r) => {
          const source = auto.get(r.id)
          return (
            <div key={r.id} className="flex items-center gap-2" title={source}>
              <Checkbox
                id={`${id}-${r.id}`}
                checked={!!source || value.includes(r.id)}
                disabled={!!source}
                onCheckedChange={(c) => toggle(r.id, c === true)}
              />
              <Label htmlFor={`${id}-${r.id}`} className="font-normal">
                {r.name}
                {source && (
                  <span className="text-xs text-muted-foreground">
                    {t('employee.account.autoRole')}
                  </span>
                )}
              </Label>
            </div>
          )
        })}
      </div>
      {matched.length > 0 && (
        <p className="text-xs text-muted-foreground">{t('employee.account.autoRolesHint')}</p>
      )}
    </div>
  )
}

/** 社員フォーム内：入力中の部署・役職・社員種別から自動付与のロールを表示する */
export function EmployeeFormAccountRoles({
  roles,
  field,
}: {
  roles: Role[]
  field: { value: unknown; onChange: (...event: unknown[]) => void }
}) {
  const { control } = useFormContext()
  const [deptId, positionId, employeeType] = useWatch({
    control,
    name: ['deptId', 'positionId', 'type'],
  }) as [string | null | undefined, string | null | undefined, MatchTarget['employeeType']]
  return (
    <AccountRoles
      roles={roles}
      value={(field.value as string[]) ?? []}
      onChange={(v) => field.onChange(v)}
      target={{ deptId, positionId, employeeType }}
    />
  )
}

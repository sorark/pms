import { useEffect } from 'react'
import { useFormContext, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { CheckboxList, type Role } from '@sorark/raku/system'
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
  const { data: matched = [] } = useMatchedRoles(target)
  const auto = new Set(matched.map((m) => m.roleId))
  // 已经自动分配的角色不再作为手动角色保存
  const redundant = value.filter((v) => auto.has(v))
  useEffect(() => {
    if (redundant.length) onChange(value.filter((v) => !auto.has(v)))
  })
  return (
    <div className="space-y-2">
      <CheckboxList
        options={roles.map((r) => ({ value: r.id, label: r.name }))}
        value={value}
        onChange={onChange}
        locked={matched.map((m) => ({ value: m.roleId, title: m.source }))}
        lockedSuffix={t('employee.account.autoRole')}
      />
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

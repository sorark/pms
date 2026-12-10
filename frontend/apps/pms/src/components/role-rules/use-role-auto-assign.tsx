import { WandSparklesIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { DataTableColumnDef } from '@sorark/raku/pro'
import type { Role } from '@sorark/raku/system'
import { Button } from '@sorark/raku/ui/button'
import { useRoleRules } from '@/services/role-rules'
import type { RoleRule } from '@/types/role-rule'
import { MemberCountButton, MembersDialog, RoleRulesDialog } from './role-rule-dialogs'

/**
 * 角色管理画面中的「自动分配」（权限规则）：框架 RolesPage 的扩展点用。
 * 一个角色可以有多个条件，符合任意一个的在职社員（已关联登录用户）自动获得该角色。
 */
export function useRoleAutoAssign() {
  const { t } = useTranslation()
  const { data: rules = [] } = useRoleRules()
  const [settingsOf, setSettingsOf] = useState<Role | null>(null)
  const [membersOf, setMembersOf] = useState<RoleRule | null>(null)
  const rulesOf = (role: Role) => rules.filter((r) => r.roleId === role.id)

  const column: DataTableColumnDef<Role> = {
    id: 'autoAssign',
    header: t('roleRule.autoAssign'),
    meta: { title: t('roleRule.autoAssign') },
    cell: ({ row }) => {
      if (row.original.builtIn) return <span className="text-muted-foreground">-</span>
      const list = rulesOf(row.original)
      if (list.length === 0)
        return <span className="text-muted-foreground">{t('roleRule.manualOnly')}</span>
      return (
        <ul className="max-w-64 min-w-40 space-y-0.5 whitespace-normal" data-testid="auto-assign">
          {list.map((r) => (
            <li key={r.id}>
              {r.conditionLabel}
              <MemberCountButton rule={r} onClick={() => setMembersOf(r)} />
            </li>
          ))}
        </ul>
      )
    },
  }

  const rowActions = (role: Role) =>
    role.builtIn ? null : (
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t('roleRule.settingsOf', { role: role.name })}
        title={t('roleRule.settings')}
        onClick={() => setSettingsOf(role)}
      >
        <WandSparklesIcon />
      </Button>
    )

  const dialogs = (
    <>
      <RoleRulesDialog
        role={settingsOf}
        rules={settingsOf ? rulesOf(settingsOf) : []}
        onClose={() => setSettingsOf(null)}
        onMembers={setMembersOf}
      />
      <MembersDialog rule={membersOf} onClose={() => setMembersOf(null)} />
    </>
  )

  return { extraColumns: [column], rowActions, dialogs }
}

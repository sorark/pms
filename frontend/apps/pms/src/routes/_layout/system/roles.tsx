import { createFileRoute } from '@tanstack/react-router'
import { requirePermission } from '@sorark/raku/core'
import { RolesPage, SYSTEM_PERMISSIONS } from '@sorark/raku/system'
import { useRoleAutoAssign } from '@/components/role-rules/use-role-auto-assign'

/** 框架的角色管理 + 本系统的「自动分配」（权限规则：部署 × 役職 × 社員種別） */
export const Route = createFileRoute('/_layout/system/roles')({
  beforeLoad: requirePermission(SYSTEM_PERMISSIONS.roleView),
  component: PmsRolesPage,
})

function PmsRolesPage() {
  const autoAssign = useRoleAutoAssign()
  return (
    <>
      <RolesPage extraColumns={autoAssign.extraColumns} rowActions={autoAssign.rowActions} />
      {autoAssign.dialogs}
    </>
  )
}

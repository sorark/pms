import { createFileRoute } from '@tanstack/react-router'
import { requirePermission } from '@sorark/raku/core'
import { RolesPage, SYSTEM_PERMISSIONS } from '@sorark/raku/system'

export const Route = createFileRoute('/_layout/system/roles')({
  beforeLoad: requirePermission(SYSTEM_PERMISSIONS.roleView),
  component: RolesPage,
})

import { createFileRoute } from '@tanstack/react-router'
import { requirePermission } from '@sorark/raku/core'
import { DeptsPage, SYSTEM_PERMISSIONS } from '@sorark/raku/system'

export const Route = createFileRoute('/_layout/system/depts')({
  beforeLoad: requirePermission(SYSTEM_PERMISSIONS.deptView),
  component: DeptsPage,
})

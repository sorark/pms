import { createFileRoute } from '@tanstack/react-router'
import { requirePermission } from '@sorark/raku/core'
import { SYSTEM_PERMISSIONS, UsersPage, userSearchSchema } from '@sorark/raku/system'

export const Route = createFileRoute('/_layout/system/users')({
  validateSearch: (search: Record<string, unknown>) => userSearchSchema.parse(search),
  beforeLoad: requirePermission(SYSTEM_PERMISSIONS.userView),
  component: UsersPage,
})

import { createFileRoute } from '@tanstack/react-router'
import { requirePermission } from '@sorark/raku/core'
import { AuditLogsPage, SYSTEM_PERMISSIONS, auditLogSearchSchema } from '@sorark/raku/system'

export const Route = createFileRoute('/_layout/system/audit-logs')({
  validateSearch: (search: Record<string, unknown>) => auditLogSearchSchema.parse(search),
  beforeLoad: requirePermission(SYSTEM_PERMISSIONS.auditView),
  component: AuditLogsPage,
})

import { createFileRoute } from '@tanstack/react-router'
import { HistoryIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { requirePermission } from '@sorark/raku/core'
import { Access } from '@sorark/raku/pro'
import { ChangeHistory, RolesPage, SYSTEM_PERMISSIONS, type Role } from '@sorark/raku/system'
import { Button } from '@sorark/raku/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@sorark/raku/ui/dialog'

export const Route = createFileRoute('/_layout/system/roles')({
  beforeLoad: requirePermission(SYSTEM_PERMISSIONS.roleView),
  component: SampleRolesPage,
})

/** 框架的角色管理 + 扩展点 rowActions 的示例：每行追加「修改历史」 */
function SampleRolesPage() {
  const { t } = useTranslation()
  const [historyOf, setHistoryOf] = useState<Role | null>(null)
  return (
    <>
      <RolesPage
        rowActions={(role) => (
          <Access permission={SYSTEM_PERMISSIONS.auditView}>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('system.audit.history')}
              onClick={() => setHistoryOf(role)}
            >
              <HistoryIcon />
            </Button>
          </Access>
        )}
      />
      <Dialog open={historyOf !== null} onOpenChange={(o) => !o && setHistoryOf(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('system.audit.history')}</DialogTitle>
            <DialogDescription>{historyOf?.name}</DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] overflow-y-auto">
            <ChangeHistory
              entityType="role"
              entityId={historyOf?.id}
              labels={{
                fields: {
                  name: t('system.role.fields.name'),
                  description: t('system.role.fields.description'),
                  permissions: t('system.role.fields.permissions'),
                },
              }}
            />
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

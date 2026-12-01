import { useTranslation } from 'react-i18next'
import { ChangeHistory, type ChangeLabels } from '@sorark/raku/system'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@sorark/raku/ui/dialog'

/** 单条数据的修改历史（对话框）。target 为空时关闭 */
export function HistoryDialog({
  entityType,
  target,
  labels,
  onClose,
}: {
  entityType: string
  target: { id: string; name: string } | null
  labels: ChangeLabels
  onClose: () => void
}) {
  const { t } = useTranslation()
  return (
    <Dialog open={target !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('system.audit.history')}</DialogTitle>
          <DialogDescription>{target?.name}</DialogDescription>
        </DialogHeader>
        <div className="max-h-[60vh] overflow-y-auto">
          <ChangeHistory entityType={entityType} entityId={target?.id} labels={labels} />
        </div>
      </DialogContent>
    </Dialog>
  )
}

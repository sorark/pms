import { DownloadIcon, ExternalLinkIcon, UploadIcon } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '@sorark/raku/ui/button'
import { Checkbox } from '@sorark/raku/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@sorark/raku/ui/dialog'
import { useHolidayImport } from '@/services/calendar'
import { CAO_HOLIDAY_CSV_URL, type HolidayImportResult } from '@/types/calendar'

/**
 * 祝日の取り込み：内閣府の CSV をサーバーがダウンロード（通常）、サーバーから接続できないときは
 * ダウンロードした CSV をアップロード。今年以降、登録済み・削除済みの日付は登録しない
 */
export function HolidayImportDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation()
  const { fromCao, fromFile } = useHolidayImport()
  const [yearEnd, setYearEnd] = useState(true)
  const fileRef = useRef<HTMLInputElement>(null)
  const yearEndId = useId()
  const busy = fromCao.isPending || fromFile.isPending

  const done = (r: HolidayImportResult) => {
    toast.success(t('calendar.importDone', { added: r.added, last: r.lastDate }))
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('calendar.importTitle')}</DialogTitle>
          <DialogDescription>{t('calendar.importDescription')}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 text-sm">
          <label htmlFor={yearEndId} className="flex items-center gap-2">
            <Checkbox
              id={yearEndId}
              checked={yearEnd}
              onCheckedChange={(v) => setYearEnd(v === true)}
            />
            {t('calendar.importYearEnd')}
          </label>
          <div className="space-y-2 rounded-md border bg-muted/40 p-3 text-muted-foreground">
            <p>{t('calendar.importFileHint')}</p>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="link" size="sm" className="h-auto px-0">
                <a href={CAO_HOLIDAY_CSV_URL} target="_blank" rel="noreferrer">
                  <ExternalLinkIcon />
                  {t('calendar.importCsvLink')}
                </a>
              </Button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              data-testid="holiday-csv"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) fromFile.mutate({ file, yearEnd }, { onSuccess: done })
              }}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
            >
              <UploadIcon />
              {t('calendar.importUpload')}
            </Button>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('common.cancel')}
          </Button>
          <Button disabled={busy} onClick={() => fromCao.mutate(yearEnd, { onSuccess: done })}>
            <DownloadIcon />
            {t('calendar.importFromCao')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

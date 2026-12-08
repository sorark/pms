import { useState } from 'react'
import { FileTextIcon, Loader2Icon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@sorark/raku/ui/button'
import { openInvoicePdf } from '@/services/invoices'
import type { Invoice } from '@/types/invoice'

/** 請求書 PDF を新しいタブで開く（下書きは透かし入りのプレビュー） */
export function InvoicePdfButton({
  invoice,
  size,
}: {
  invoice: Pick<Invoice, 'id' | 'number'>
  size?: 'sm'
}) {
  const { t } = useTranslation()
  const [loading, setLoading] = useState(false)
  return (
    <Button
      variant="outline"
      size={size}
      disabled={loading}
      onClick={() => {
        setLoading(true)
        // 失败时请求层已提示错误
        openInvoicePdf(invoice.id, `${invoice.number ?? invoice.id}.pdf`)
          .catch(() => undefined)
          .finally(() => setLoading(false))
      }}
    >
      {loading ? <Loader2Icon className="animate-spin" /> : <FileTextIcon />}
      {t('invoice.pdfButton')}
    </Button>
  )
}

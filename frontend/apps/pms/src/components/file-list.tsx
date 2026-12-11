import { DownloadIcon, FileIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { filesApi, formatFileSize, type FileInfo } from '@sorark/raku/core'
import { Button } from '@sorark/raku/ui/button'

/** 詳細画面の添付ファイル一覧（名前・サイズ・ダウンロード）。空は「-」 */
export function FileList({ files }: { files: FileInfo[] }) {
  const { t } = useTranslation()
  if (files.length === 0) return '-'
  return (
    <ul className="space-y-1">
      {files.map((file) => (
        <li key={file.id} className="flex items-center gap-2 text-sm">
          <FileIcon className="size-4 text-muted-foreground" />
          <span className="truncate">{file.name}</span>
          <span className="text-xs text-muted-foreground">{formatFileSize(file.size)}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={t('upload.download', { name: file.name })}
            onClick={() => filesApi.download(file.id, file.name)}
          >
            <DownloadIcon />
          </Button>
        </li>
      ))}
    </ul>
  )
}

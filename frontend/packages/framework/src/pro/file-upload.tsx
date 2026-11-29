import { DownloadIcon, FileIcon, LoaderCircleIcon, XIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { filesApi, formatFileSize, uploadFile, type FileInfo } from '../core/files'
import { Button } from '../ui/button'
import { cn } from '../lib/utils'
import { DropZone } from './upload'

interface FileUploadProps {
  /** 已上传的文件；业务数据通常只保存 id 列表 */
  value?: FileInfo[]
  onChange?: (files: FileInfo[]) => void
  /** 如 ".pdf,.xlsx"；后台另有扩展名白名单（raku.system.file.allowed-extensions） */
  accept?: string
  multiple?: boolean
  /** 单个文件大小上限（MB），应与后台 raku.system.file.max-size 一致 */
  maxSize?: number
  maxCount?: number
  disabled?: boolean
  className?: string
}

interface Pending {
  key: string
  name: string
  size: number
  percent: number
}

/**
 * 选择后立即上传到 /api/files，显示进度；已上传的文件可下载、移除。
 * 移除只是从当前值中去掉，不会删除服务器上的文件。
 */
export function FileUpload({
  value = [],
  onChange,
  accept,
  multiple = true,
  maxSize = 20,
  maxCount = 10,
  disabled,
  className,
}: FileUploadProps) {
  const { t } = useTranslation()
  const [pending, setPending] = useState<Pending[]>([])

  const add = (list: FileList | null) => {
    if (!list) return
    const room = maxCount - value.length - pending.length
    const files = Array.from(list)
      .filter((f) => {
        if (f.size > maxSize * 1024 ** 2) {
          toast.error(t('upload.tooLarge', { name: f.name, size: maxSize }))
          return false
        }
        return true
      })
      .slice(0, multiple ? Math.max(room, 0) : 1)

    let current = multiple ? value : []
    for (const file of files) {
      const key = `${file.name}-${Date.now()}-${Math.random()}`
      setPending((p) => [...p, { key, name: file.name, size: file.size, percent: 0 }])
      uploadFile(file, {
        onProgress: (percent) =>
          setPending((p) => p.map((x) => (x.key === key ? { ...x, percent } : x))),
      })
        .then((info) => {
          current = [...current, info]
          onChange?.(current)
        })
        .catch(() => undefined) // 错误已提示
        .finally(() => setPending((p) => p.filter((x) => x.key !== key)))
    }
  }

  const busy = pending.length > 0

  return (
    <div className={cn('space-y-2', className)}>
      <DropZone
        accept={accept}
        multiple={multiple}
        maxSize={maxSize}
        disabled={disabled || (!multiple && busy) || value.length + pending.length >= maxCount}
        onFiles={add}
      />
      {(value.length > 0 || busy) && (
        <ul className="space-y-1">
          {value.map((f) => (
            <li
              key={f.id}
              className="flex items-center gap-2 rounded bg-muted/50 px-2 py-1 text-sm"
            >
              <FileIcon className="size-4 text-muted-foreground" />
              <span className="flex-1 truncate">{f.name}</span>
              <span className="text-xs text-muted-foreground">{formatFileSize(f.size)}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={t('upload.download', { name: f.name })}
                onClick={() => filesApi.download(f.id, f.name)}
              >
                <DownloadIcon />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={t('upload.remove', { name: f.name })}
                disabled={disabled}
                onClick={() => onChange?.(value.filter((x) => x.id !== f.id))}
              >
                <XIcon />
              </Button>
            </li>
          ))}
          {pending.map((p) => (
            <li key={p.key} className="space-y-1 rounded bg-muted/50 px-2 py-1 text-sm">
              <div className="flex items-center gap-2">
                <LoaderCircleIcon className="size-4 animate-spin text-muted-foreground" />
                <span className="flex-1 truncate">{p.name}</span>
                <span className="text-xs text-muted-foreground">
                  {t('upload.uploading', { percent: p.percent })}
                </span>
              </div>
              <div
                className="h-1 overflow-hidden rounded bg-muted"
                role="progressbar"
                aria-label={p.name}
                aria-valuenow={p.percent}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full bg-primary transition-all"
                  style={{ width: `${p.percent}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

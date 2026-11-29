import { FileIcon, UploadIcon, XIcon } from 'lucide-react'
import { useRef, useState, type DragEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Button } from '../ui/button'
import { cn } from '../lib/utils'

interface UploadProps {
  value?: File[]
  onChange?: (files: File[]) => void
  accept?: string
  multiple?: boolean
  /** 单文件大小上限（MB） */
  maxSize?: number
  maxCount?: number
  disabled?: boolean
  className?: string
}

const formatSize = (b: number) =>
  b < 1024
    ? `${b} B`
    : b < 1024 ** 2
      ? `${(b / 1024).toFixed(1)} KB`
      : `${(b / 1024 ** 2).toFixed(1)} MB`

/** 拖拽/点击上传，只负责选择文件；实际上传在提交时由业务处理 */
export function Upload({
  value = [],
  onChange,
  accept,
  multiple = true,
  maxSize = 10,
  maxCount = 10,
  disabled,
  className,
}: UploadProps) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const add = (list: FileList | null) => {
    if (!list) return
    const files = Array.from(list).filter((f) => {
      if (f.size > maxSize * 1024 ** 2) {
        toast.error(t('upload.tooLarge', { name: f.name, size: maxSize }))
        return false
      }
      return true
    })
    const next = (multiple ? [...value, ...files] : files.slice(0, 1)).slice(0, maxCount)
    onChange?.(next)
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    if (!disabled) add(e.dataTransfer.files)
  }

  return (
    <div className={cn('space-y-2', className)}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          'flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed p-6 text-sm text-muted-foreground transition-colors hover:border-primary disabled:opacity-50',
          dragging && 'border-primary bg-primary/5',
        )}
      >
        <UploadIcon className="size-6" />
        <span>{t('upload.hint')}</span>
        <span className="text-xs">{t('upload.limit', { size: maxSize })}</span>
      </button>
      <input
        ref={inputRef}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          add(e.target.files)
          e.target.value = ''
        }}
      />
      {value.length > 0 && (
        <ul className="space-y-1">
          {value.map((f, i) => (
            <li
              key={`${f.name}-${i}`}
              className="flex items-center gap-2 rounded bg-muted/50 px-2 py-1 text-sm"
            >
              <FileIcon className="size-4 text-muted-foreground" />
              <span className="flex-1 truncate">{f.name}</span>
              <span className="text-xs text-muted-foreground">{formatSize(f.size)}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={t('upload.remove', { name: f.name })}
                disabled={disabled}
                onClick={() => onChange?.(value.filter((_, j) => j !== i))}
              >
                <XIcon />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

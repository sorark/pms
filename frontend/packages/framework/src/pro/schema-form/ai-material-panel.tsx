import { PaperclipIcon, SparklesIcon, XIcon } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '../../ui/button'
import { Textarea } from '../../ui/textarea'
import { textareaMinHeight } from '../../lib/utils'

/** AI 可以读取的附件：图片、PDF、Excel（.xlsx，后台转为文字） */
export const AI_ACCEPT =
  'image/png,image/jpeg,image/gif,image/webp,application/pdf,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

interface Props {
  id?: string
  /** 面板的标题 */
  title: string
  /** 文字框的提示 */
  placeholder: string
  /** 读取按钮的文字 */
  readText: string
  loading: boolean
  onRead: (text: string, file?: File) => void
  onCancel: () => void
}

/** 交给 AI 读取的材料：粘贴文字和 / 或附加一个文件（「AI 填入」「AI 读取明细」共用） */
export function AiMaterialPanel({
  id,
  title,
  placeholder,
  readText,
  loading,
  onRead,
  onCancel,
}: Props) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const [file, setFile] = useState<File>()
  const fileRef = useRef<HTMLInputElement>(null)
  return (
    <div
      id={id}
      data-slot="ai-fill"
      role="group"
      aria-label={title}
      className="space-y-2 rounded-md border border-primary/30 bg-primary/5 p-3"
    >
      <p className="flex items-center gap-1.5 text-sm font-medium">
        <SparklesIcon className="size-4 text-primary" aria-hidden />
        {title}
      </p>
      <Textarea
        aria-label={placeholder}
        placeholder={placeholder}
        value={text}
        onChange={(e) => setText(e.target.value)}
        style={{ minHeight: textareaMinHeight(5) }}
        autoFocus
        disabled={loading}
        className="bg-background"
      />
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept={AI_ACCEPT}
          hidden
          data-testid="ai-file"
          onChange={(e) => {
            setFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        {file ? (
          <span className="inline-flex max-w-full items-center gap-1 rounded-md border bg-background px-2 py-1 text-sm">
            <PaperclipIcon className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{file.name}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-5"
              aria-label={t('ai.removeFile')}
              onClick={() => setFile(undefined)}
              disabled={loading}
            >
              <XIcon aria-hidden />
            </Button>
          </span>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => fileRef.current?.click()}
            disabled={loading}
          >
            <PaperclipIcon aria-hidden />
            {t('ai.attach')}
          </Button>
        )}
        <div className="ml-auto flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={loading}>
            {t('common.cancel')}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => onRead(text.trim(), file)}
            loading={loading}
            disabled={!text.trim() && !file}
          >
            {readText}
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{t('ai.privacy')}</p>
    </div>
  )
}

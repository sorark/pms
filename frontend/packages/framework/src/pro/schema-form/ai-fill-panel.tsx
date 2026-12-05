import { PaperclipIcon, SparklesIcon, XIcon } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FieldPath, FieldValues, PathValue, UseFormReturn } from 'react-hook-form'
import { toast } from 'sonner'
import { aiApi, useAiSettings } from '../../core/ai'
import { Button } from '../../ui/button'
import { Textarea } from '../../ui/textarea'
import { aiFieldsOf } from './ai-fields'
import type { FieldConfig } from './types'

const ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,application/pdf'

interface Props<T extends FieldValues> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  form: UseFormReturn<T, any, any>
  fields: FieldConfig<T>[]
  values: T
  /** 表单的说明（如「客户信息」），帮助 AI 理解内容 */
  context?: string
}

/**
 * 「AI 填入」：粘贴文字（或附加图片、PDF），由 AI 读取后填入表单。
 * 只填入表单，不保存；填入后由用户确认再提交（提交时仍按 schema 校验）。
 */
export function AiFillPanel<T extends FieldValues>(props: Props<T>) {
  // 后台未启用 AI 或没有权限时不显示
  return useAiSettings().formFill ? <AiFill {...props} /> : null
}

function AiFill<T extends FieldValues>({ form, fields, values, context }: Props<T>) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [file, setFile] = useState<File>()
  const [loading, setLoading] = useState(false)
  const [filled, setFilled] = useState<string[]>()
  const fileRef = useRef<HTMLInputElement>(null)
  const panelId = useId()

  const close = () => {
    setOpen(false)
    setText('')
    setFile(undefined)
  }

  const read = async () => {
    const aiFields = aiFieldsOf(fields, values)
    setLoading(true)
    try {
      const { values: result } = await aiApi.formFill(
        { fields: aiFields, text: text.trim() || undefined, context },
        file,
      )
      const names = aiFields.map((f) => f.name).filter((name) => name in result)
      if (!names.length) {
        toast.info(t('ai.nothing'))
        return
      }
      for (const name of names) {
        const path = name as FieldPath<T>
        form.setValue(path, result[name] as PathValue<T, FieldPath<T>>, {
          shouldDirty: true,
          shouldTouch: true,
        })
      }
      // 填入的值立即校验（如邮箱格式），有问题当场显示
      void form.trigger(names as FieldPath<T>[])
      setFilled(names.map((n) => aiFields.find((f) => f.name === n)?.label ?? n))
      close()
    } catch {
      // 错误已由请求层提示；保持面板打开，方便修改后重试
    } finally {
      setLoading(false)
    }
  }

  if (!open)
    return (
      <div data-slot="ai-fill" className="space-y-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-expanded={false}
          aria-controls={panelId}
          onClick={() => {
            setFilled(undefined)
            setOpen(true)
          }}
        >
          <SparklesIcon aria-hidden />
          {t('ai.fill')}
        </Button>
        {filled && (
          <p role="status" className="text-sm text-muted-foreground">
            {t('ai.filled', { count: filled.length, fields: filled.join(t('ai.separator')) })}
          </p>
        )}
      </div>
    )

  return (
    <div
      id={panelId}
      data-slot="ai-fill"
      role="group"
      aria-label={t('ai.fill')}
      className="space-y-2 rounded-md border border-primary/30 bg-primary/5 p-3"
    >
      <p className="flex items-center gap-1.5 text-sm font-medium">
        <SparklesIcon className="size-4 text-primary" aria-hidden />
        {t('ai.fillTitle')}
      </p>
      <Textarea
        aria-label={t('ai.placeholder')}
        placeholder={t('ai.placeholder')}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={5}
        autoFocus
        disabled={loading}
        className="bg-background"
      />
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept={ACCEPT}
          hidden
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
          <Button type="button" variant="outline" size="sm" onClick={close} disabled={loading}>
            {t('common.cancel')}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => void read()}
            loading={loading}
            disabled={!text.trim() && !file}
          >
            {t('ai.read')}
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{t('ai.privacy')}</p>
    </div>
  )
}

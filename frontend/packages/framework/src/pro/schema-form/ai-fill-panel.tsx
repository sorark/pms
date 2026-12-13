import { SparklesIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FieldPath, FieldValues, PathValue, UseFormReturn } from 'react-hook-form'
import { toast } from 'sonner'
import { aiApi, useAiSettings } from '../../core/ai'
import { Button } from '../../ui/button'
import { aiFieldsOf } from './ai-fields'
import { AiMaterialPanel } from './ai-material-panel'
import type { FieldConfig } from './types'

interface Props<T extends FieldValues> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  form: UseFormReturn<T, any, any>
  fields: FieldConfig<T>[]
  values: T
  /** 表单的说明（如「客户信息」），帮助 AI 理解内容 */
  context?: string
}

/**
 * 「AI 填入」：粘贴文字（或附加图片、PDF、Excel），由 AI 读取后填入表单。
 * 只填入表单，不保存；填入后由用户确认再提交（提交时仍按 schema 校验）。
 */
export function AiFillPanel<T extends FieldValues>(props: Props<T>) {
  // 后台未启用 AI 或没有权限时不显示
  return useAiSettings().formFill ? <AiFill {...props} /> : null
}

function AiFill<T extends FieldValues>({ form, fields, values, context }: Props<T>) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [filled, setFilled] = useState<string[]>()
  const panelId = useId()

  const read = async (text: string, file?: File) => {
    const aiFields = aiFieldsOf(fields, values)
    setLoading(true)
    try {
      const { values: result } = await aiApi.formFill(
        { fields: aiFields, text: text || undefined, context },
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
      setOpen(false)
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
    <AiMaterialPanel
      id={panelId}
      title={t('ai.fillTitle')}
      placeholder={t('ai.placeholder')}
      readText={t('ai.read')}
      loading={loading}
      onRead={(text, file) => void read(text, file)}
      onCancel={() => setOpen(false)}
    />
  )
}

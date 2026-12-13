import { SparklesIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FieldValues, UseFormReturn } from 'react-hook-form'
import { toast } from 'sonner'
import { aiApi, useAiSettings } from '../../core/ai'
import { Button } from '../../ui/button'
import { listAiFields } from './ai-fields'
import { AiMaterialPanel } from './ai-material-panel'
import type { FieldConfig, ListAiRows } from './types'

interface Props {
  form: UseFormReturn<FieldValues, unknown, unknown>
  config: FieldConfig & { aiRows: ListAiRows }
  /** 现在的行数（默认的追加不超过 maxItems） */
  count: number
  append: (rows: FieldValues[]) => void
}

/** list 类型的「AI 读取」：后台未启用 AI 或没有权限时不显示 */
export function ListAiRowsButton(props: Props) {
  return useAiSettings().formFill ? <ListAiRowsPanel {...props} /> : null
}

function ListAiRowsPanel({ form, config, count, append }: Props) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState<number>()
  const panelId = useId()
  const { aiRows, itemFields = [], maxItems = Infinity, name } = config

  const read = async (text: string, file?: File) => {
    const fields = aiRows.fields ?? listAiFields(itemFields)
    setLoading(true)
    try {
      const { rows } = await aiApi.fillRows(
        { fields, text: text || undefined, context: aiRows.context },
        file,
      )
      if (!rows.length) {
        toast.info(t('ai.nothing'))
        return
      }
      let n: number
      if (aiRows.apply) {
        n = (await aiRows.apply(rows, { form, file })) ?? rows.length
      } else {
        const added = rows
          .slice(0, Math.max(maxItems - count, 0))
          .map((r) => ({ ...config.newItem?.(), ...r }))
        append(added)
        n = added.length
      }
      // 读取的值立即校验，有问题当场显示
      void form.trigger(name)
      setDone(n)
      setOpen(false)
    } catch {
      // 错误已由请求层提示；保持面板打开，方便修改后重试
    } finally {
      setLoading(false)
    }
  }

  if (open)
    return (
      <AiMaterialPanel
        id={panelId}
        title={t('ai.rowsTitle')}
        placeholder={t('ai.rowsPlaceholder')}
        readText={t('ai.rowsRead')}
        loading={loading}
        onRead={(text, file) => void read(text, file)}
        onCancel={() => setOpen(false)}
      />
    )
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-expanded={false}
        aria-controls={panelId}
        onClick={() => {
          setDone(undefined)
          setOpen(true)
        }}
      >
        <SparklesIcon aria-hidden />
        {t('ai.rows')}
      </Button>
      {done !== undefined && (
        <p role="status" className="text-sm text-muted-foreground">
          {t('ai.rowsDone', { count: done })}
        </p>
      )}
    </div>
  )
}

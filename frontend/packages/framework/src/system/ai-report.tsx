import { FileTextIcon } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useAiSettings } from '../core/ai'
import { Button } from '../ui/button'
import { useSubmitJob } from './jobs'
import { aiReportApi } from './ai-report-api'

type Props = Omit<ComponentProps<typeof Button>, 'onClick' | 'children'> & {
  /** 报告种类（与后台 AiReport.type 一致） */
  report: string
  /** 报告的参数（与后台 AiReport.paramsType 对应） */
  params?: Record<string, unknown>
  /** 按钮文字，默认「AI 报告」 */
  children?: ReactNode
}

/**
 * 「AI 报告」按钮：提交报告草稿的后台任务。后台未启用 AI 或没有 AI 权限时不显示
 * （报告本身的权限由后台检查）。
 */
export function AiReportButton(props: Props) {
  return useAiSettings().report ? <AiReport {...props} /> : null
}

function AiReport({ report, params, children, variant = 'outline', ...rest }: Props) {
  const { t } = useTranslation()
  const submit = useSubmitJob(() => aiReportApi.submit(report, params))
  return (
    <Button
      variant={variant}
      loading={submit.isPending}
      onClick={() => submit.mutate()}
      title={t('ai.report.hint')}
      {...rest}
    >
      <FileTextIcon />
      {children ?? t('ai.report.button')}
    </Button>
  )
}

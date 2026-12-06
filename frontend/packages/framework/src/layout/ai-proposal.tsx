import { useQueryClient } from '@tanstack/react-query'
import { ArrowRightIcon, CheckIcon, Loader2Icon, PencilLineIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { aiApi, type AiChatProposal } from '../core/ai'
import { cn } from '../lib/utils'
import { Button } from '../ui/button'

type Status = 'pending' | 'running' | 'done' | 'cancelled' | 'failed'

/**
 * AI 提出的修改：显示变更内容，用户按「确认执行」后才执行。执行后刷新画面上的数据。
 * 提案后数据被他人修改等错误显示在卡片中（不重试，需要时重新提问）。
 */
export function AiProposalCard({ proposal }: { proposal: AiChatProposal }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<Status>('pending')
  const [message, setMessage] = useState<string>()

  const confirm = async () => {
    setStatus('running')
    try {
      const result = await aiApi.executeAction(proposal)
      setStatus('done')
      setMessage(result.message)
      toast.success(result.message)
      void queryClient.invalidateQueries()
    } catch (e) {
      setStatus('failed')
      setMessage(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <section
      aria-label={t('ai.proposal.title')}
      data-status={status}
      className="space-y-2 rounded-lg border bg-card p-3 text-sm"
    >
      <div className="flex items-center gap-1.5 text-xs font-medium text-primary">
        <PencilLineIcon className="size-3.5" />
        {t('ai.proposal.title')}
      </div>
      <p className="font-medium break-words">{proposal.title}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {proposal.changes.map((c, i) => (
          <div key={i} className="contents">
            <dt className="text-muted-foreground">{c.label}</dt>
            <dd className="flex flex-wrap items-center gap-1.5 break-words">
              {c.before != null && (
                <>
                  <span className="text-muted-foreground line-through">{c.before}</span>
                  <ArrowRightIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="sr-only">{t('ai.proposal.to')}</span>
                </>
              )}
              <span className="font-medium whitespace-pre-wrap">{c.after}</span>
            </dd>
          </div>
        ))}
      </dl>
      {status === 'pending' || status === 'running' ? (
        <div className="flex gap-2 pt-1">
          <Button size="sm" onClick={confirm} disabled={status === 'running'}>
            {status === 'running' ? <Loader2Icon className="animate-spin" /> : <CheckIcon />}
            {t('ai.proposal.confirm')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setStatus('cancelled')}
            disabled={status === 'running'}
          >
            {t('common.cancel')}
          </Button>
        </div>
      ) : (
        <p
          role={status === 'failed' ? 'alert' : 'status'}
          className={cn(
            'text-xs',
            status === 'failed' ? 'text-destructive' : 'text-muted-foreground',
          )}
        >
          {status === 'cancelled' ? t('ai.proposal.cancelled') : message}
        </p>
      )}
    </section>
  )
}

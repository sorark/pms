import { useRouter } from '@tanstack/react-router'
import { useMutation } from '@tanstack/react-query'
import { Loader2Icon, SendIcon, SparklesIcon, SquarePenIcon } from 'lucide-react'
import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { useTranslation } from 'react-i18next'
import {
  aiApi,
  useAiSettings,
  type AiChatChart,
  type AiChatQuery,
  type AiChatMessage,
  type AiChatProposal,
  type AiChatScreen,
} from '../core/ai'
import { useAccess } from '../core/hooks/use-access'
import { cn } from '../lib/utils'
import { Button } from '../ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '../ui/sheet'
import { Textarea } from '../ui/textarea'
import { AiChart } from './ai-chart'
import { parseAiContent } from './ai-content'
import { AiProposalCard } from './ai-proposal'
import { filterMenu, useLayoutConfig, useMenuTitle, type MenuItem } from './menu'

/** 当前用户可以打开的画面（菜单中有权限的项目），分组的项目为「分组 / 项目」 */
function useScreens(): AiChatScreen[] {
  const { menu } = useLayoutConfig()
  const can = useAccess()
  const title = useMenuTitle()
  const out: AiChatScreen[] = []
  const walk = (items: MenuItem[], prefix: string) => {
    for (const item of items) {
      const name = prefix + title(item.title)
      if (item.to) out.push({ title: name, path: item.to })
      if (item.children) walk(item.children, `${name} / `)
    }
  }
  walk(filterMenu(menu, can), '')
  return out
}

/** 顶栏的 AI 助手：后台启用了对话（raku-ai）且有权限时显示 */
export function AiAssistant() {
  return useAiSettings().chat ? <AiAssistantPanel /> : null
}

function AiAssistantPanel() {
  const { t } = useTranslation()
  const router = useRouter()
  const screens = useScreens()
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<AiChatMessage[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  // 回答（消息的位置）→ 该回答中的修改提案
  const [proposals, setProposals] = useState<Record<number, AiChatProposal[]>>({})
  // 回答（消息的位置）→ 该回答中的图表
  const [charts, setCharts] = useState<Record<number, Record<string, AiChatChart>>>({})
  // 回答（消息的位置）→ 回答时执行的查询
  const [queries, setQueries] = useState<Record<number, AiChatQuery[]>>({})
  const [input, setInput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const bottom = useRef<HTMLDivElement>(null)

  const chat = useMutation({
    mutationFn: (history: AiChatMessage[]) => aiApi.chat({ messages: history, screens }),
  })

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [messages.length, chat.isPending])

  const send = (question: string) => {
    const q = question.trim()
    if (!q || chat.isPending) return
    const history: AiChatMessage[] = [...messages, { role: 'user', content: q }]
    setMessages(history)
    setInput('')
    setError(null)
    chat.mutate(history, {
      onSuccess: (res) => {
        setNames((prev) => ({ ...prev, ...res.names }))
        setMessages([...history, { role: 'assistant', content: res.content }])
        if (res.proposals?.length)
          setProposals((prev) => ({ ...prev, [history.length]: res.proposals }))
        if (res.charts && Object.keys(res.charts).length)
          setCharts((prev) => ({ ...prev, [history.length]: res.charts }))
        if (res.queries?.length) setQueries((prev) => ({ ...prev, [history.length]: res.queries }))
      },
      onError: (e) => {
        // 失败的问题放回输入框，可以修改后重新发送
        setMessages(messages)
        setInput(q)
        setError(e.message)
      },
    })
  }

  const reset = () => {
    setMessages([])
    setNames({})
    setProposals({})
    setCharts({})
    setQueries({})
    setError(null)
    chat.reset()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter 发送，Shift+Enter 换行；输入法转换中的 Enter 不发送
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send(input)
    }
  }

  const openLink = (e: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
    e.preventDefault()
    setOpen(false)
    void router.navigate({ href })
  }

  const examples = [t('ai.chat.example1'), t('ai.chat.example2'), t('ai.chat.example3')]

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label={t('ai.chat.title')}
        title={t('ai.chat.title')}
        onClick={() => setOpen(true)}
      >
        <SparklesIcon />
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-md">
          <SheetHeader className="border-b pr-12">
            <div className="flex items-center gap-2">
              <SheetTitle className="flex items-center gap-2">
                <SparklesIcon className="size-4 text-primary" />
                {t('ai.chat.title')}
              </SheetTitle>
              {messages.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="ml-auto h-7"
                  onClick={reset}
                  disabled={chat.isPending}
                >
                  <SquarePenIcon />
                  {t('ai.chat.newChat')}
                </Button>
              )}
            </div>
            <SheetDescription className="text-xs">{t('ai.chat.description')}</SheetDescription>
          </SheetHeader>

          <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
            {messages.length === 0 && (
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">{t('ai.chat.empty')}</p>
                {examples.map((q) => (
                  <Button
                    key={q}
                    variant="outline"
                    size="sm"
                    className="h-auto w-full justify-start py-2 text-left whitespace-normal"
                    onClick={() => send(q)}
                  >
                    {q}
                  </Button>
                ))}
              </div>
            )}
            {messages.map((m, i) => (
              <Fragment key={i}>
                <div
                  data-role={m.role}
                  className={cn(
                    'max-w-[90%] rounded-lg px-3 py-2 text-sm break-words whitespace-pre-wrap',
                    m.role === 'user' ? 'ml-auto bg-primary text-primary-foreground' : 'bg-muted',
                  )}
                >
                  {m.role === 'user'
                    ? m.content
                    : parseAiContent(m.content, names, t('ai.chat.unknownName')).map((p, j) =>
                        p.type === 'chart' ? (
                          charts[i]?.[p.id] ? (
                            <div key={j} className="my-1 whitespace-normal">
                              <AiChart chart={charts[i][p.id]} />
                            </div>
                          ) : null
                        ) : p.type === 'link' ? (
                          <a
                            key={j}
                            href={p.href}
                            onClick={(e) => openLink(e, p.href)}
                            className="text-primary underline underline-offset-2"
                          >
                            {p.text}
                          </a>
                        ) : (
                          <Fragment key={j}>{p.text}</Fragment>
                        ),
                      )}
                </div>
                {queries[i] && <AiQueries queries={queries[i]} />}
                {proposals[i]?.map((p, j) => (
                  <AiProposalCard key={j} proposal={p} />
                ))}
              </Fragment>
            ))}
            {chat.isPending && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2Icon className="size-4 animate-spin" />
                {t('ai.chat.thinking')}
              </p>
            )}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <div ref={bottom} />
          </div>

          <form
            className="flex items-end gap-2 border-t p-3"
            onSubmit={(e) => {
              e.preventDefault()
              send(input)
            }}
          >
            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={t('ai.chat.placeholder')}
              aria-label={t('ai.chat.placeholder')}
              maxLength={4000}
              rows={2}
              className="max-h-40 min-h-10 resize-none"
            />
            <Button
              type="submit"
              size="icon"
              aria-label={t('ai.chat.send')}
              disabled={!input.trim() || chat.isPending}
            >
              <SendIcon />
            </Button>
          </form>
        </SheetContent>
      </Sheet>
    </>
  )
}

/** 回答时执行的查询（折叠显示）：用户可以确认数字是怎样查出来的 */
function AiQueries({ queries }: { queries: AiChatQuery[] }) {
  const { t } = useTranslation()
  return (
    <details className="max-w-[90%] text-xs text-muted-foreground" data-testid="ai-queries">
      <summary className="cursor-pointer select-none">
        {t('ai.chat.queries', { count: queries.length })}
      </summary>
      <div className="mt-1 space-y-2">
        {queries.map((q, i) => (
          <div key={i}>
            <p className="font-medium">{q.title}</p>
            <pre className="mt-0.5 overflow-x-auto rounded-md bg-muted p-2 font-mono whitespace-pre-wrap">
              {q.query}
            </pre>
          </div>
        ))}
      </div>
    </details>
  )
}

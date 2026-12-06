import type { AiChatRequest } from '@sorark/raku/core'
import {
  checkVersion,
  langOf,
  mockError,
  screenGuideChat,
  type MockChatAnswer,
} from '@sorark/raku/mocks'
import en from '@/i18n/locales/en'
import ja from '@/i18n/locales/ja'
import zhCN from '@/i18n/locales/zh-CN'
import { MESSAGES } from '@/mocks/messages'
import { CUSTOMER_LEVELS, CUSTOMER_STATUSES } from '@/types/customer'
import { db, system } from './db'

type Lang = 'zh-CN' | 'ja' | 'en'
const LOCALES = { 'zh-CN': zhCN, ja, en }

const TEXT = {
  'zh-CN': {
    title: (name: string) => `修改客户「${name}」`,
    proposed: '已生成修改提案。请确认内容后点「确认执行」。',
    updated: (name: string) => `已更新客户「${name}」`,
  },
  ja: {
    title: (name: string) => `顧客「${name}」の変更`,
    proposed: '変更の提案を作成しました。内容を確認して「確認して実行」を押してください。',
    updated: (name: string) => `顧客「${name}」を更新しました`,
  },
  en: {
    title: (name: string) => `Edit customer "${name}"`,
    proposed: 'I prepared a proposed change. Please check it and press "Confirm and apply".',
    updated: (name: string) => `Updated customer "${name}"`,
  },
}

/**
 * mock 模式下的 AI 对话（演示用，不是真正的 AI）：问题中有客户名称和等级 / 状态的名称时（如「把王芳2改为已停止」）
 * 生成 update_customer 的提案（与后台 sample 的 UpdateCustomerAction 对应），否则按画面名称回答。
 */
export function sampleChat(request: AiChatRequest, lang: Lang): MockChatAnswer {
  const q = request.messages.at(-1)?.content ?? ''
  const L = LOCALES[lang].customer
  const customer = [...db.customers]
    .sort((a, b) => b.name.length - a.name.length)
    .find((c) => q.includes(c.name))
  const level = CUSTOMER_LEVELS.find((l) => q.includes(L.levels[l]))
  const status = CUSTOMER_STATUSES.find((s) => q.includes(L.statuses[s]))
  if (!customer || (!level && !status)) return screenGuideChat(request, lang)

  const next = { level: level ?? customer.level, status: status ?? customer.status }
  const changes = []
  if (next.level !== customer.level)
    changes.push({
      label: L.fields.level,
      before: L.levels[customer.level],
      after: L.levels[next.level],
    })
  if (next.status !== customer.status)
    changes.push({
      label: L.fields.status,
      before: L.statuses[customer.status],
      after: L.statuses[next.status],
    })
  if (!changes.length) return screenGuideChat(request, lang)
  return {
    content: TEXT[lang].proposed,
    proposals: [
      {
        action: 'update_customer',
        title: TEXT[lang].title(customer.name),
        changes,
        params: { id: customer.id, ...next, version: customer.version },
      },
    ],
  }
}

/** 用户确认后执行（与后台 /api/ai/actions/update_customer 对应） */
export const aiActions = {
  update_customer: (params: Record<string, unknown>, request: Request) => {
    const denied = system.authorize(request, 'customer:edit')
    if (denied) return denied
    const idx = db.customers.findIndex((c) => c.id === params.id)
    if (idx < 0) return mockError(request, MESSAGES.customerNotFound, 404)
    const before = db.customers[idx]
    const conflict = checkVersion(request, before, { version: params.version as number })
    if (conflict) return conflict
    db.customers[idx] = {
      ...before,
      level: params.level as typeof before.level,
      status: params.status as typeof before.status,
      version: before.version + 1,
      ...system.touched(request),
    }
    return TEXT[langOf(request)].updated(before.name)
  },
}

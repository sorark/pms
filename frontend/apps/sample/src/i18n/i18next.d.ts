import 'i18next'
import type { frameworkMessagesZhCN } from '@raku/framework/i18n'
import type appZhCN from './locales/zh-CN'

// t() 的 key 补全与类型检查：框架文案 + 本系统文案
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation'
    resources: { translation: typeof frameworkMessagesZhCN & typeof appZhCN }
    returnNull: false
  }
}

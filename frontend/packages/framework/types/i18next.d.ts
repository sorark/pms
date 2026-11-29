// 仅用于框架自身的类型检查：框架代码只能使用框架文案的 key。
// 业务系统有自己的声明（框架文案 & 业务文案），不会包含本文件。
import 'i18next'
import type zhCN from '../src/i18n/locales/zh-CN'

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation'
    resources: { translation: typeof zhCN }
    returnNull: false
  }
}

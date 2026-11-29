import { initI18n } from '@raku/framework/i18n'
import en from './locales/en'
import ja from './locales/ja'
import zhCN from './locales/zh-CN'

/** 初始化多语言：框架文案 + 本系统文案 */
const i18n = initI18n({ 'zh-CN': zhCN, ja, en })

export default i18n

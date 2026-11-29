import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { z } from 'zod'
import { en as zodEn, ja as zodJa, zhCN as zodZhCN } from 'zod/locales'
import { useAppStore } from '../core/stores/app'
import { detectLanguage, type Language } from './config'
import en from './locales/en'
import ja from './locales/ja'
import zhCN from './locales/zh-CN'

const frameworkMessages: Record<Language, object> = { 'zh-CN': zhCN, ja, en }

/** zod 内置校验信息（未自定义 message 时）随语言切换 */
const zodLocales: Record<Language, () => Parameters<typeof z.config>[0]> = {
  'zh-CN': zodZhCN,
  ja: zodJa,
  en: zodEn,
}

function applyLanguage(lng: Language) {
  z.config(zodLocales[lng]())
  if (typeof document !== 'undefined') document.documentElement.lang = lng
}

/**
 * 初始化多语言：框架文案 + 业务系统文案合并为一套（顶层 key 不能重名）。
 * 首次访问按浏览器语言；之后使用用户在界面上选择的语言（持久化在 app store）。
 * 在入口文件（main.tsx）渲染前调用一次。
 */
export function initI18n(
  appMessages: Record<Language, object>,
  options: { language?: Language } = {},
) {
  const resources = Object.fromEntries(
    (Object.keys(frameworkMessages) as Language[]).map((lng) => [
      lng,
      { translation: { ...frameworkMessages[lng], ...appMessages[lng] } },
    ]),
  )
  const initial = options.language ?? useAppStore.getState().language ?? detectLanguage()

  void i18n.use(initReactI18next).init({
    resources,
    lng: initial,
    fallbackLng: 'en',
    interpolation: { escapeValue: false }, // React 已处理 XSS
    returnNull: false,
  })
  applyLanguage(initial)
  i18n.on('languageChanged', (lng) => applyLanguage(lng as Language))

  // store 是唯一数据源：切换语言只需 useAppStore.getState().setLanguage(...)
  useAppStore.subscribe((s, prev) => {
    if (s.language && s.language !== prev.language) void i18n.changeLanguage(s.language)
  })
  return i18n
}

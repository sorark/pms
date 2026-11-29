// 框架自身的测试：只加载框架文案，断言基于中文
import '../src/testing'
import { initI18n } from '../src/i18n/setup'

initI18n({ 'zh-CN': {}, ja: {}, en: {} }, { language: 'zh-CN' })

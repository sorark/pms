import i18n from 'i18next'
import { useAppStore } from '../core/stores/app'
import { diffMessages } from '../testing'
import { detectLanguage } from './config'
import en from './locales/en'
import ja from './locales/ja'
import zhCN from './locales/zh-CN'

describe('框架 i18n', () => {
  afterEach(() => i18n.changeLanguage('zh-CN'))

  it('按浏览器语言匹配，未知语言回退英文', () => {
    expect(detectLanguage(['zh-TW'])).toBe('zh-CN')
    expect(detectLanguage(['ja-JP', 'en'])).toBe('ja')
    expect(detectLanguage(['fr-FR', 'en-GB'])).toBe('en')
    expect(detectLanguage(['ko-KR'])).toBe('en')
  })

  it('框架各语言词条结构与插值变量一致', () => {
    expect(diffMessages(zhCN, ja)).toEqual([])
    expect(diffMessages(zhCN, en)).toEqual([])
  })

  it('通过 app store 切换语言并同步 <html lang>', async () => {
    useAppStore.getState().setLanguage('ja')
    await vi.waitFor(() => expect(i18n.language).toBe('ja'))
    expect(document.documentElement.lang).toBe('ja')
    expect(i18n.t('table.empty')).toBe('データがありません')
  })
})

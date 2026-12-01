import { frameworkMessagesZhCN } from '@sorark/raku/i18n'
import { setUnauthorizedHandler } from '@sorark/raku/core'
import { diffMessages } from '@sorark/raku/testing'
import i18n from '@/i18n'
import en from '@/i18n/locales/en'
import ja from '@/i18n/locales/ja'
import zhCN from '@/i18n/locales/zh-CN'
import { employeesApi } from '@/services/employees'

describe('PMS i18n', () => {
  afterEach(() => i18n.changeLanguage('zh-CN'))

  it('本系统各语言词条结构与插值变量一致', () => {
    expect(diffMessages(zhCN, ja)).toEqual([])
    expect(diffMessages(zhCN, en)).toEqual([])
  })

  it('顶层 key 不与框架文案重名（否则会覆盖框架文案）', () => {
    const overlap = Object.keys(zhCN).filter((k) => k in frameworkMessagesZhCN)
    expect(overlap).toEqual([])
  })

  it('框架文案与本系统文案合并可用', async () => {
    expect(i18n.t('table.empty')).toBe('暂无数据')
    expect(i18n.t('employee.title')).toBe('社员管理')
    await i18n.changeLanguage('ja')
    expect(i18n.t('employee.fields.nameKana')).toBe('氏名カナ')
  })

  it('接口错误信息按 Accept-Language 返回对应语言', async () => {
    setUnauthorizedHandler(() => {})
    await i18n.changeLanguage('ja')
    await expect(employeesApi.list({ page: 1 })).rejects.toMatchObject({
      message: 'セッションの有効期限が切れました。再度ログインしてください',
    })
  })
})

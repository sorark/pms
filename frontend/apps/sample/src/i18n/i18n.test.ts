import { frameworkMessagesZhCN } from '@sorark/raku/i18n'
import { setUnauthorizedHandler } from '@sorark/raku/core'
import { diffMessages } from '@sorark/raku/testing'
import i18n from '@/i18n'
import en from '@/i18n/locales/en'
import ja from '@/i18n/locales/ja'
import zhCN from '@/i18n/locales/zh-CN'
import { customersApi } from '@/services/customers'
import { customerFormSchema } from '@/types/customer'

describe('示例系统 i18n', () => {
  afterEach(() => i18n.changeLanguage('zh-CN'))

  it('本系统各语言词条结构与插值变量一致', () => {
    expect(diffMessages(zhCN, ja)).toEqual([])
    expect(diffMessages(zhCN, en)).toEqual([])
  })

  it('顶层 key 不与框架文案重名（否则会覆盖框架文案）', () => {
    const overlap = Object.keys(zhCN).filter((k) => k in frameworkMessagesZhCN)
    expect(overlap).toEqual([])
  })

  it('框架文案与本系统文案合并可用', () => {
    expect(i18n.t('table.empty')).toBe('暂无数据')
    expect(i18n.t('customer.title')).toBe('客户管理')
    expect(i18n.t('system.user.title')).toBe('用户管理')
  })

  it('切换语言后，zod 校验信息随之变化（含内置信息）', async () => {
    const input = { name: 'a', email: 'bad', level: undefined, status: 'active', currency: 'JPY' }
    const messages = () =>
      customerFormSchema.safeParse(input).error!.issues.map((i) => [i.path[0], i.message])

    expect(messages()).toEqual([
      ['name', '至少 2 个字符'],
      ['email', '邮箱格式不正确'],
      ['level', '请选择等级'],
    ])
    await i18n.changeLanguage('ja')
    expect(messages()).toEqual([
      ['name', '2 文字以上で入力してください'],
      ['email', 'メールアドレスの形式が正しくありません'],
      ['level', 'ランクを選択してください'],
    ])
    await i18n.changeLanguage('en')
    expect(messages()[2]).toEqual(['level', 'Please select Level'])
  })

  it('接口错误信息按 Accept-Language 返回对应语言', async () => {
    setUnauthorizedHandler(() => {})
    await i18n.changeLanguage('ja')
    await expect(customersApi.list({ page: 1 })).rejects.toMatchObject({
      message: 'セッションの有効期限が切れました。再度ログインしてください',
    })
  })
})

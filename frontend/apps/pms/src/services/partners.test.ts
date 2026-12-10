import { useAuthStore } from '@sorark/raku/core'
import { http } from '@sorark/raku/core'
import { notificationsApi } from '@sorark/raku/system'
import { partnerBankAccountApi } from '@/services/bank-account'
import { employeesApi } from '@/services/employees'
import { contactsApi, partnersApi, type PartnerOption } from '@/services/partners'
import { bankAccountFormSchema } from '@/types/bank-account'
import {
  contactFormSchema,
  isCorporateNumber,
  partnerFormSchema,
  type PartnerFormInput,
} from '@/types/partner'

/** mock 的 token 为 mock-token-<用户 ID>，权限由 mock 按角色（权限规则）计算 */
function loginAs(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    roles: [],
    permissions: [],
  })
}

const input = (patch: Partial<PartnerFormInput> = {}): PartnerFormInput => ({
  name: '株式会社テスト商事',
  nameKana: 'てすとしょうじ',
  customer: true,
  supplier: false,
  status: 'active',
  ...patch,
})

describe('取引先フォーム', () => {
  it('カナ・登録番号・郵便番号を変換、空は null', () => {
    const v = partnerFormSchema.parse(
      input({ invoiceNumber: 't4010001234567', postalCode: '1000001', shortName: '' }),
    )
    expect(v).toMatchObject({
      nameKana: 'テストショウジ',
      invoiceNumber: 'T4010001234567',
      postalCode: '100-0001',
      shortName: null,
    })
  })

  it('法人番号のチェックデジット', () => {
    expect(isCorporateNumber('4010001234567')).toBe(true)
    expect(isCorporateNumber('5010001234567')).toBe(false)
    const r = partnerFormSchema.safeParse(input({ corporateNumber: '5010001234567' }))
    expect(r.error?.issues[0]).toMatchObject({
      path: ['corporateNumber'],
      message: '请输入正确的 13 位法人番号',
    })
  })

  it('区分なしは表单上方、支払条件の一部だけは未入力の項目に', () => {
    const none = partnerFormSchema.safeParse(input({ customer: false }))
    expect(none.error?.issues).toMatchObject([
      { path: [], message: '请至少选择顾客、协力会社中的一项' },
    ])
    const terms = partnerFormSchema.safeParse(input({ closingDay: '31', paymentDay: '31' }))
    expect(terms.error?.issues).toMatchObject([
      { path: ['paymentMonth'], message: '締日、支付月、支付日请一起填写' },
    ])
    expect(
      partnerFormSchema.parse(input({ closingDay: '20', paymentMonth: '1', paymentDay: '10' })),
    ).toMatchObject({ closingDay: 20, paymentMonth: 1, paymentDay: 10 })
  })
})

describe('取引先 API（mock）', () => {
  it('一般社員は参照のみ', async () => {
    loginAs('member')
    const { list, total } = await partnersApi.list({ type: 'supplier' })
    expect(total).toBe(3)
    expect(list.map((p) => p.code)).toEqual(['T002', 'T003', 'T005'])
    await expect(partnersApi.create(partnerFormSchema.parse(input()))).rejects.toMatchObject({
      status: 403,
    })
  })

  it('キーワードは自社担当（氏名）でも探せる（与后台相同；AI 筛选里担当者只能通过关键字指定）', async () => {
    loginAs('member')
    const { list } = await partnersApi.list({ keyword: '鈴木' })
    expect(list.length).toBeGreaterThan(0)
    expect(list.every((p) => p.owner?.name === '鈴木 一郎')).toBe(true)
    expect(list.map((p) => p.code)).toContain('T001')
  })

  it('事業部長が登録するとコードを自動採番、法人番号の重複は 409', async () => {
    loginAs('bucho')
    const created = await partnersApi.create(partnerFormSchema.parse(input()))
    expect(created.code).toBe('T006')
    await expect(
      partnersApi.create(partnerFormSchema.parse(input({ corporateNumber: '4010001234567' }))),
    ).rejects.toMatchObject({ status: 409, fieldErrors: { corporateNumber: '该法人番号已登记' } })
    await partnersApi.remove(created.id, created.version)
    await expect(partnersApi.detail(created.id)).rejects.toMatchObject({ status: 404 })
  })

  it('担当者：主担当は一人', async () => {
    loginAs('keiri')
    await contactsApi.create('pt-1', contactFormSchema.parse({ name: '青木 学', primary: true }))
    const list = await contactsApi.list('pt-1')
    expect(list.map((c) => c.name)).toEqual(['青木 学', '桜井 一郎', '森 由紀'])
    expect(list.filter((c) => c.primary)).toHaveLength(1)
  })
})

describe('第 2 阶段：振込口座・所属会社（mock）', () => {
  const account = (patch = {}) =>
    bankAccountFormSchema.parse({
      bankCode: '0009',
      bankName: '',
      branchCode: '220',
      branchName: '',
      accountType: 'checking',
      accountNumber: '12',
      accountHolder: 'ﾕ)ｼｽﾃﾑﾜｰｸｽ',
      version: null,
      ...patch,
    })

  it('口座は partner:bank のみ、協力会社だけ登録でき、他の口座担当に通知', async () => {
    loginAs('bucho') // 取引先の編集はできるが口座は見られない
    await expect(partnerBankAccountApi.get('pt-2')).rejects.toMatchObject({ status: 403 })

    loginAs('keiri')
    expect(await partnerBankAccountApi.get('pt-2')).toMatchObject({ accountType: 'checking' })
    expect(await partnerBankAccountApi.get('pt-5')).toBeNull()
    await expect(partnerBankAccountApi.save('pt-1', account())).rejects.toMatchObject({
      status: 400,
      message: '只能选择协力会社',
    })
    const saved = await partnerBankAccountApi.save('pt-5', account())
    expect(saved).toMatchObject({
      bankName: '三井住友銀行',
      branchName: '神田駅前',
      accountNumber: '0000012',
    })
    // 経理担当以外に partner:bank を持つ人がいないので超級管理員に通知される
    loginAs('admin')
    const { list } = await notificationsApi.list({})
    expect(list[0]).toMatchObject({ link: '/partners/pt-5' })
    expect(list[0].title).toContain('有限会社システムワークス')
  })

  it('所属会社：協力会社から選び、所属社員のいる取引先は削除できない', async () => {
    loginAs('member')
    const suppliers = await http.get<PartnerOption[]>('/partners/options', { type: 'supplier' })
    expect(suppliers.map((p) => p.code)).toEqual(['T005', 'T002', 'T003'])

    loginAs('hr')
    const { list } = await employeesApi.list({ partnerId: 'pt-2', sort: 'code.asc' })
    expect(list.map((e) => e.code)).toEqual(['B0001', 'B0002'])
    expect(list[0].partnerName).toBe('株式会社テックパートナーズ')

    loginAs('bucho')
    const tech = await partnersApi.detail('pt-2')
    await expect(partnersApi.remove(tech.id, tech.version)).rejects.toMatchObject({
      status: 409,
    })
  })
})

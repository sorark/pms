import { useAuthStore } from '@sorark/raku/core'
import { notificationsApi } from '@sorark/raku/system'
import { bankAccountApi } from '@/services/bank-account'
import { changeRequestApi } from '@/services/change-requests'
import {
  bankAccountFormSchema,
  toAccountHolder,
  type BankAccountFormInput,
} from '@/types/bank-account'

/** mock 的 token 为 mock-token-<用户 ID>，权限由 mock 按角色计算 */
function loginAs(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    roles: [],
    permissions: [],
  })
}

const input = (patch: Partial<BankAccountFormInput> = {}): BankAccountFormInput => ({
  bankCode: '0001',
  bankName: 'みずほ銀行',
  branchCode: '001',
  branchName: '東京営業部',
  accountType: 'ordinary',
  accountNumber: '123',
  accountHolder: 'すずき　ｲﾁﾛｳ',
  version: null,
  ...patch,
})

describe('振込口座フォーム', () => {
  it('口座名義：平仮名・半角カナ・小文字・全角空白を変換', () => {
    expect(toAccountHolder('やまだ　ﾀﾛｳ')).toBe('ヤマダ タロウ')
    expect(toAccountHolder('ｶ)ｿﾗｰｸ abc')).toBe('カ)ソラーク ABC')
    expect(bankAccountFormSchema.parse(input()).accountHolder).toBe('スズキ イチロウ')
  })

  it('コード・口座番号・名義の形式チェック', () => {
    const r = bankAccountFormSchema.safeParse(
      input({ bankCode: '12', branchCode: '1', accountNumber: '12345678', accountHolder: '鈴木' }),
    )
    expect(r.error?.issues.map((i) => [i.path[0], i.message])).toEqual([
      ['bankCode', '请输入 4 位数字'],
      ['branchCode', '请输入 3 位数字'],
      ['accountNumber', '请输入 7 位以内的数字'],
      ['accountHolder', '请用片假名、大写英文字母、数字、空格及 ( ) . , / - 输入'],
    ])
  })

  it('全角数字は半角に', () => {
    const v = bankAccountFormSchema.parse(input({ bankCode: '０００５', accountNumber: '１２３' }))
    expect(v.bankCode).toBe('0005')
    expect(v.accountNumber).toBe('123')
  })
})

describe('振込口座 API（mock）', () => {
  it('閲覧者は参照できない', async () => {
    loginAs('viewer')
    await expect(bankAccountApi.get('e-E0001')).rejects.toMatchObject({ status: 403 })
  })

  it('BP・個人事業主には登録できない（取引先の口座に支払う）', async () => {
    loginAs('keiri')
    await expect(
      bankAccountApi.save('e-B0001', bankAccountFormSchema.parse(input())),
    ).rejects.toMatchObject({ status: 400 })
    loginAs('bp')
    await expect(
      changeRequestApi.submit('bankAccount', {
        ...bankAccountFormSchema.parse(input()),
        reason: null,
      }),
    ).rejects.toMatchObject({ status: 400 })
  })

  it('未登録は null、登録すると 7 桁になり、version なしの二重登録は 409', async () => {
    loginAs('keiri')
    expect(await bankAccountApi.get('e-E0007')).toBeNull()
    const saved = await bankAccountApi.save('e-E0007', bankAccountFormSchema.parse(input()))
    expect(saved.accountNumber).toBe('0000123')
    expect((await bankAccountApi.get('e-E0007'))?.accountHolder).toBe('スズキ イチロウ')
    await expect(
      bankAccountApi.save('e-E0007', bankAccountFormSchema.parse(input())),
    ).rejects.toMatchObject({ status: 409 })
    await bankAccountApi.remove('e-E0007', saved.version)
    expect(await bankAccountApi.get('e-E0007')).toBeNull()
  })

  it('金融機関・支店はマスタにあるもののみ、名称はマスタのもの', async () => {
    loginAs('keiri')
    await expect(
      bankAccountApi.save('e-E0008', bankAccountFormSchema.parse(input({ bankCode: '0002' }))),
    ).rejects.toMatchObject({ status: 400, fieldErrors: { bankCode: '该金融机构代码不存在' } })
    await expect(
      bankAccountApi.save('e-E0008', bankAccountFormSchema.parse(input({ branchCode: '999' }))),
    ).rejects.toMatchObject({ status: 400, fieldErrors: { branchCode: '所选金融机构没有该支店' } })
    const saved = await bankAccountApi.save(
      'e-E0008',
      bankAccountFormSchema.parse(input({ bankName: 'ミズホ', branchName: 'x' })),
    )
    expect(saved).toMatchObject({ bankName: 'みずほ銀行', branchName: '東京営業部' })
  })

  it('変更すると本人（紐付いたログインユーザー）に通知', async () => {
    loginAs('keiri')
    const current = (await bankAccountApi.get('e-E0005'))!
    await bankAccountApi.save(
      'e-E0005',
      bankAccountFormSchema.parse(input({ version: current.version })),
    )
    loginAs('viewer')
    const { list } = await notificationsApi.list({})
    expect(list[0].title).toBe('加藤 由美 修改了你的振込口座。如有疑问请联系管理员。')
  })
})

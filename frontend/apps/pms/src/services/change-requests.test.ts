import { useAuthStore } from '@sorark/raku/core'
import { approvalsApi } from '@sorark/raku/system'
import { changeRequestApi } from '@/services/change-requests'
import { meApi } from '@/services/me'
import { bankAccountChangeSchema } from '@/types/bank-account'
import { profileChangeSchema } from '@/types/employee'

function loginAs(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    roles: [],
    permissions: [],
  })
}

const profile = profileChangeSchema.parse({
  name: '鈴木 健太',
  nameKana: 'すずき　けんた',
  nameRomaji: 'Kenta Suzuki',
  gender: 'male',
  birthDate: '1990-04-01',
  reason: '結婚による改姓',
})

describe('社員情報変更申請（mock）', () => {
  it('氏名等：申請 → 人事担当が承認すると反映。同じ社員の申請は進行中 1 件だけ', async () => {
    expect(profile.nameKana).toBe('スズキ ケンタ')
    loginAs('viewer')
    const request = await changeRequestApi.submit('profile', profile)
    expect(request).toMatchObject({ type: 'employee.profile', summary: 'E0005 田中 健太' })
    await expect(changeRequestApi.submit('profile', profile)).rejects.toMatchObject({
      status: 409,
    })

    loginAs('hr')
    const detail = await approvalsApi.detail(request.id)
    expect(detail.canApprove).toBe(true)
    expect(detail.snapshot).toMatchObject({ name: '田中 健太' })
    await approvalsApi.act(request.id, 'approve', { version: detail.request.version })

    loginAs('viewer')
    expect(await meApi.employee()).toMatchObject({ name: '鈴木 健太', birthDate: '1990-04-01' })
    // 反映後は同じ内容で申請できない
    await expect(changeRequestApi.submit('profile', profile)).rejects.toMatchObject({
      status: 400,
    })
  })

  it('振込口座：差し戻し → 再申請 → 承認で反映（口座番号は 7 桁）', async () => {
    loginAs('viewer')
    const data = bankAccountChangeSchema.parse({
      bankCode: '0005',
      bankName: '三菱ＵＦＪ銀行',
      branchCode: '135',
      branchName: '渋谷',
      accountType: 'ordinary',
      accountNumber: '765',
      accountHolder: 'たなか　ｹﾝﾀ',
    })
    const request = await changeRequestApi.submit('bankAccount', data)

    loginAs('keiri')
    let detail = await approvalsApi.detail(request.id)
    expect(detail.payload).toMatchObject({
      accountNumber: '0000765',
      accountHolder: 'タナカ ケンタ',
    })
    await approvalsApi.act(request.id, 'return', {
      version: detail.request.version,
      comment: '支店を確認してください',
    })

    loginAs('viewer')
    detail = await approvalsApi.detail(request.id)
    // 支店名はマスタの名称になる
    await changeRequestApi.resubmit('bankAccount', request.id, detail.request.version, {
      ...data,
      branchCode: '001',
      branchName: 'x',
    })

    loginAs('keiri')
    detail = await approvalsApi.detail(request.id)
    await approvalsApi.act(request.id, 'approve', { version: detail.request.version })

    loginAs('viewer')
    expect(await meApi.bankAccount()).toMatchObject({
      accountNumber: '0000765',
      branchCode: '001',
      branchName: '本店',
    })
  })
})

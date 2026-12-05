import { useAuthStore } from '@sorark/raku/core'
import { notificationsApi } from '@sorark/raku/system'
import { meApi } from '@/services/me'
import { myContactSchema } from '@/types/employee'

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

describe('マイページ（mock）', () => {
  it('没有社員权限也能看本人的信息与口座；没有关联社員时为 404', async () => {
    loginAs('viewer')
    const me = await meApi.employee()
    expect(me).toMatchObject({ code: 'E0005', name: '田中 健太' })
    expect(me.deptName).toBeTruthy()
    expect((await meApi.bankAccount())?.employeeId).toBe(me.id)

    loginAs('admin')
    await expect(meApi.employee()).rejects.toMatchObject({ status: 404 })
  })

  it('邮编 1234567 提交为 123-4567，空项为 null', () => {
    expect(
      myContactSchema.parse({
        phone: '',
        postalCode: '１２３４５６７',
        address: ' ',
        nearestStation: '',
        version: 0,
      }),
    ).toEqual({
      phone: null,
      postalCode: '123-4567',
      address: null,
      nearestStation: null,
      version: 0,
    })
  })

  it('修改联系方式：通知有社員编辑权限的人；版本不一致为 409', async () => {
    loginAs('viewer')
    const me = await meApi.employee()
    const saved = await meApi.updateContact(
      myContactSchema.parse({
        phone: '090-9999-0000',
        postalCode: '1000001',
        address: '東京都千代田区千代田1-1',
        nearestStation: '東京',
        version: me.version,
      }),
    )
    expect(saved).toMatchObject({ postalCode: '100-0001', version: me.version + 1 })
    await expect(
      meApi.updateContact(myContactSchema.parse({ version: me.version })),
    ).rejects.toMatchObject({ status: 409 })

    loginAs('hr')
    const { list } = await notificationsApi.list({})
    expect(list[0]).toMatchObject({
      title: '田中 健太 修改了联系方式',
      link: `/employees/${me.id}`,
    })
  })
})

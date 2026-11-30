import { useAuthStore } from '@sorark/raku/core'
import { systemApi } from '@sorark/raku/system'

describe('用户选项 mock（与后台一致）', () => {
  it('删除后仍能按 ID 回显，但不能再被搜索', async () => {
    useAuthStore.getState().setAuth('mock-token-u-admin', {
      id: 'u-admin',
      username: 'admin',
      name: '管理员',
      roles: ['admin'],
      permissions: ['*'],
    })
    const created = await systemApi.users.create({
      username: 'leaver',
      password: 'leaver-pass',
      name: '离职者',
      email: null,
      phone: null,
      deptId: null,
      roleIds: [],
      status: 'active',
    })
    await systemApi.users.remove(created.id, created.version)

    const resolved = await systemApi.users.options({ ids: [created.id] })
    expect(resolved).toEqual([{ id: created.id, username: 'leaver', name: '离职者' }])
    expect(await systemApi.users.options({ keyword: 'leaver' })).toEqual([])
  })
})

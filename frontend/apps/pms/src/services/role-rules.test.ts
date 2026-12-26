import { authApi, useAuthStore } from '@sorark/raku/core'
import { systemApi } from '@sorark/raku/system'
import { deptsApi, positionsApi } from '@/services/organization'
import { roleRulesApi } from '@/services/role-rules'
import { roleRuleFormSchema } from '@/types/role-rule'

/** mock 的 token 为 mock-token-<用户 ID>，权限由 mock 按角色（手动 ∪ 规则）计算 */
function loginAs(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    roles: [],
    permissions: [],
  })
}

const form = (patch: Record<string, unknown>) =>
  roleRuleFormSchema.parse({
    deptId: '',
    includeChildren: true,
    positionId: '',
    positionAndAbove: true,
    employeeTypes: [],
    roleId: 'r-viewer',
    note: '',
    ...patch,
  })

describe('権限ルール（mock）', () => {
  it('演示规则：人事部 → 人事管理、財務経理部 → 口座管理，用户画面显示来源', async () => {
    loginAs('hr')
    const hr = await authApi.me()
    expect(hr.permissions).toContain('employee:edit')
    expect(hr.permissions).not.toContain('employee:bank')
    loginAs('keiri')
    expect((await authApi.me()).permissions).toContain('employee:bank')

    loginAs('admin')
    const { list } = await systemApi.users.list({ keyword: 'hr' })
    expect(list[0].roleIds).toEqual([])
    expect(list[0].autoRoles.map((a) => a.source)).toEqual([
      '権限ルール：正社員／契約社員',
      '権限ルール：部長以上',
      '権限ルール：部長以上',
      '権限ルール：人事部（下位部署を含む）',
    ])
  })

  it('部署・役職・社員種別で自動付与されるロール（社員登録画面の表示用）', async () => {
    loginAs('admin')
    const hrDept = (await deptsApi.list()).find((d) => d.code === 'HR')!
    const bucho = (await positionsApi.list()).find((p) => p.code === 'P50')!
    const roles = await roleRulesApi.matchedRoles({
      deptId: hrDept.id,
      positionId: bucho.id,
      employeeType: 'regular',
    })
    expect(roles.map((r) => r.roleName)).toEqual(['基本利用', '申請承認', '経営分析', '人事管理'])
    expect(await roleRulesApi.matchedRoles({ employeeType: 'partner' })).toEqual([])
    loginAs('member')
    await expect(roleRulesApi.matchedRoles({})).rejects.toMatchObject({ status: 403 })
  })

  it('一览：条件文章与对象人数；没有 system:role:view 时 403', async () => {
    loginAs('sysops')
    const rules = await roleRulesApi.list()
    expect(rules).toHaveLength(16)
    expect(rules[0]).toMatchObject({
      roleName: '基本利用',
      conditionLabel: '正式员工／合同员工',
      memberCount: 6,
    })
    expect(rules[1]).toMatchObject({ conditionLabel: '部長及以上', memberCount: 2 })
    expect((await roleRulesApi.members(rules[3].id)).map((m) => m.username)).toEqual(['hr'])

    loginAs('hr')
    await expect(roleRulesApi.list()).rejects.toMatchObject({ status: 403 })
  })

  it('试算、新建、使用中的部门不能删除、乐观锁、删除', async () => {
    loginAs('sysops')
    const preview = await roleRulesApi.preview({
      deptId: 'd-SS',
      includeChildren: true,
      positionId: 'p-P60',
      positionAndAbove: true,
    })
    expect(preview.map((m) => m.code)).toEqual(['E0003'])

    // 条件なし：前端表单校验（表单上方的错误）与后台都拒绝
    const empty = {
      deptId: null,
      includeChildren: true,
      positionId: null,
      positionAndAbove: true,
      employeeTypes: [],
      roleId: 'r-viewer',
      note: null,
    }
    const parsed = roleRuleFormSchema.safeParse({ ...empty, note: '' })
    expect(parsed.error?.issues[0]).toMatchObject({ path: [] })
    await expect(roleRulesApi.create(empty)).rejects.toMatchObject({ status: 400 })

    const created = await roleRulesApi.create(
      form({ deptId: 'd-SS', positionId: 'p-P60', note: ' 管理職 ' }),
    )
    expect(created).toMatchObject({ memberCount: 1, note: '管理職' })
    loginAs('bucho')
    expect((await authApi.me()).permissions).toContain('employee:view')

    loginAs('admin')
    await expect(deptsApi.remove('d-SS', 0)).rejects.toMatchObject({ status: 409 })

    loginAs('sysops')
    const updated = await roleRulesApi.update(
      created.id,
      form({ positionId: 'p-P60', positionAndAbove: false, version: 0 }),
    )
    expect(updated).toMatchObject({ deptId: null, version: 1, memberCount: 1 })
    await expect(
      roleRulesApi.update(created.id, form({ positionId: 'p-P60', version: 0 })),
    ).rejects.toMatchObject({ status: 409 })
    await roleRulesApi.remove(created.id, 1)
    expect(await roleRulesApi.list()).toHaveLength(16)
  })
})

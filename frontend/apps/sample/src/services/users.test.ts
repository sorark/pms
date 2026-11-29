import { setUnauthorizedHandler, type ApiError } from '@raku/framework/core'
import { useAuthStore } from '@raku/framework/core'
import { usersApi } from '@/services/users'

describe('usersApi（MSW）', () => {
  it('未登录返回 401：清空登录态并触发跳转', async () => {
    const onUnauthorized = vi.fn()
    setUnauthorizedHandler(onUnauthorized)
    await expect(usersApi.list({ page: 1, pageSize: 10 })).rejects.toMatchObject({
      status: 401,
    } satisfies Partial<ApiError>)
    expect(useAuthStore.getState().token).toBeNull()
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
  })

  it('登录后可分页、筛选、新增', async () => {
    useAuthStore.getState().setAuth('mock-token-admin', {
      id: 'u-admin',
      username: 'admin',
      name: '管理员',
      roles: ['admin'],
      permissions: ['*'],
    })
    const page2 = await usersApi.list({ page: 2, pageSize: 10 })
    expect(page2.total).toBe(57)
    expect(page2.list).toHaveLength(10)

    const admins = await usersApi.list({ page: 1, pageSize: 100, role: 'admin' })
    expect(admins.list.every((u) => u.role === 'admin')).toBe(true)

    const created = await usersApi.create({
      name: '新用户',
      email: 'new@example.com',
      role: 'viewer',
      status: 'active',
    })
    expect(created.id).toBeTruthy()
    const after = await usersApi.list({ page: 1, pageSize: 10, keyword: '新用户' })
    expect(after.list[0].email).toBe('new@example.com')
  })
})

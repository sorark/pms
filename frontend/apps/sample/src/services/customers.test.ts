import { setUnauthorizedHandler, type ApiError } from '@sorark/raku/core'
import { useAuthStore } from '@sorark/raku/core'
import { customersApi } from '@/services/customers'

describe('customersApi（MSW）', () => {
  it('未登录返回 401：清空登录态并触发跳转', async () => {
    const onUnauthorized = vi.fn()
    setUnauthorizedHandler(onUnauthorized)
    await expect(customersApi.list({ page: 1, pageSize: 10 })).rejects.toMatchObject({
      status: 401,
    } satisfies Partial<ApiError>)
    expect(useAuthStore.getState().token).toBeNull()
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
  })

  it('登录后可分页、筛选、新增', async () => {
    useAuthStore.getState().setAuth('mock-token-u-admin', {
      id: 'u-admin',
      username: 'admin',
      name: '管理员',
      roles: ['admin'],
      permissions: ['*'],
    })
    const page2 = await customersApi.list({ page: 2, pageSize: 10 })
    expect(page2.total).toBe(57)
    expect(page2.list).toHaveLength(10)

    const keys = await customersApi.list({ page: 1, pageSize: 100, level: 'key' })
    expect(keys.list.every((c) => c.level === 'key')).toBe(true)

    const created = await customersApi.create({
      name: '新客户',
      email: 'new@example.com',
      level: 'normal',
      status: 'active',
    })
    expect(created.id).toBeTruthy()
    const after = await customersApi.list({ page: 1, pageSize: 10, keyword: '新客户' })
    expect(after.list[0].email).toBe('new@example.com')
  })
})

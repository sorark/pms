import { setUnauthorizedHandler, type ApiError } from '@sorark/raku/core'
import { useAuthStore } from '@sorark/raku/core'
import { customersApi } from '@/services/customers'

describe('customersApi（MSW）', () => {
  it('登录已失效返回 401：清空登录态并触发跳转；未登录时（公开页面）不跳转', async () => {
    const onUnauthorized = vi.fn()
    setUnauthorizedHandler(onUnauthorized)
    useAuthStore.getState().setAuth('mock-token-u-expired', {
      id: 'u-expired',
      username: 'expired',
      name: '已失效',
      roles: [],
      permissions: [],
    })
    await expect(customersApi.list({ page: 1, pageSize: 10 })).rejects.toMatchObject({
      status: 401,
    } satisfies Partial<ApiError>)
    expect(useAuthStore.getState().token).toBeNull()
    expect(onUnauthorized).toHaveBeenCalledTimes(1)

    await expect(customersApi.list({ page: 1, pageSize: 10 })).rejects.toMatchObject({
      status: 401,
    } satisfies Partial<ApiError>)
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
      currency: 'JPY',
    })
    expect(created.id).toBeTruthy()
    const after = await customersApi.list({ page: 1, pageSize: 10, keyword: '新客户' })
    expect(after.list[0].email).toBe('new@example.com')
  })

  it('乐观锁：用旧的 version 保存返回 409，不会覆盖他人的修改', async () => {
    useAuthStore.getState().setAuth('mock-token-u-admin', {
      id: 'u-admin',
      username: 'admin',
      name: '管理员',
      roles: ['admin'],
      permissions: ['*'],
    })
    const c = await customersApi.detail('1')
    const values = {
      name: c.name,
      email: c.email,
      level: c.level,
      status: c.status,
      creditLimit: c.creditLimit,
      currency: c.currency,
    }
    // A 先保存成功，version + 1
    const saved = await customersApi.update('1', { ...values, name: 'A 改的', version: c.version })
    expect(saved.version).toBe(c.version + 1)
    // 更新人、更新时间由 mock 自动填写（与后台一致）
    expect(c.updatedByName).toBeNull()
    expect(saved.updatedByName).toBe('管理员')
    expect(saved.createdAt).toBe(c.createdAt)
    // B 用旧 version 保存：409
    await expect(
      customersApi.update('1', { ...values, name: 'B 改的', version: c.version }),
    ).rejects.toMatchObject({ status: 409, code: 'error.optimisticLock' })
    expect((await customersApi.detail('1')).name).toBe('A 改的')
  })

  it('乐观锁：删除时版本过期返回 409，数据保留', async () => {
    useAuthStore.getState().setAuth('mock-token-u-admin', {
      id: 'u-admin',
      username: 'admin',
      name: '管理员',
      roles: ['admin'],
      permissions: ['*'],
    })
    const c = await customersApi.detail('2')
    const values = {
      name: c.name,
      email: c.email,
      level: c.level,
      status: c.status,
      creditLimit: c.creditLimit,
      currency: c.currency,
    }
    await customersApi.update('2', { ...values, name: '他人改过', version: c.version })
    // 用打开列表时的旧 version 删除：409
    await expect(customersApi.remove('2', c.version)).rejects.toMatchObject({
      status: 409,
      code: 'error.optimisticLock',
    })
    expect((await customersApi.detail('2')).name).toBe('他人改过')
    await customersApi.remove('2', c.version + 1)
    await expect(customersApi.detail('2')).rejects.toMatchObject({ status: 404 })
  })

  it('金额：只启用 JPY，省略币种取默认；外币和带小数返回 400', async () => {
    useAuthStore.getState().setAuth('mock-token-u-admin', {
      id: 'u-admin',
      username: 'admin',
      name: '管理员',
      roles: ['admin'],
      permissions: ['*'],
    })
    const base = { name: '金额客户', level: 'key', status: 'active' } as const
    const jpy = await customersApi.create({
      ...base,
      email: 'jpy@example.com',
      creditLimit: '1000000.00',
    })
    expect(jpy).toMatchObject({ creditLimit: '1000000', currency: 'JPY' })
    await expect(
      customersApi.create({ ...base, email: 'usd@example.com', creditLimit: '1', currency: 'USD' }),
    ).rejects.toMatchObject({ status: 400, code: 'error.currencyNotAllowed' })
    await expect(
      customersApi.create({ ...base, email: 'dec@example.com', creditLimit: '100.5' }),
    ).rejects.toMatchObject({ status: 400, code: 'error.amountScale' })
  })
})

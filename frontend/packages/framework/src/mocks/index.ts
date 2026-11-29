/**
 * 框架接口的 MSW 模拟（登录、系统管理）。业务系统在自己的 mocks/handlers.ts 中：
 *
 * const system = createSystemMocks({ permissionGroups, roles, users, depts })
 * export const handlers = [...system.handlers, ...本系统接口]
 *
 * 本系统接口里用 system.authorize(request, 'xxx:edit') 校验登录与权限。
 */
import { delay, http, HttpResponse } from 'msw'
import type { CurrentUser } from '../core/types/auth'
import type { Dept, PermissionGroup, Role, SysUser } from '../system/types'

type Lang = 'zh-CN' | 'ja' | 'en'
type Localized = Record<Lang, string>

export interface MockPermissionGroup {
  code: string
  label: Localized
  permissions: { code: string; label: Localized }[]
}

export interface SystemMockOptions {
  /** 业务系统的权限码（框架的 system:* 权限自动包含） */
  permissionGroups?: MockPermissionGroup[]
  /** 除内置超级管理员 admin 外的角色 */
  roles?: { code: string; name: string; description?: string; permissions: string[] }[]
  /** 部门（parent 填上级部门名称） */
  depts?: { name: string; parent?: string }[]
  /** 账号（admin 已内置，密码 admin123） */
  users?: { username: string; password: string; name: string; roles: string[]; dept?: string }[]
  /** 接口前缀，默认匹配任意域名下的 /api（MSW 路径写法：星号加 /api） */
  apiBase?: string
}

const view: Localized = { 'zh-CN': '查看', ja: '閲覧', en: 'View' }
const edit: Localized = { 'zh-CN': '编辑', ja: '編集', en: 'Edit' }
const group = (code: string, label: Localized): MockPermissionGroup => ({
  code,
  label,
  permissions: [
    { code: `${code}:view`, label: view },
    { code: `${code}:edit`, label: edit },
  ],
})
const SYSTEM_GROUPS = [
  group('system:user', { 'zh-CN': '用户管理', ja: 'ユーザー管理', en: 'Users' }),
  group('system:role', { 'zh-CN': '角色管理', ja: 'ロール管理', en: 'Roles' }),
  group('system:dept', { 'zh-CN': '部门管理', ja: '部署管理', en: 'Departments' }),
]

const MESSAGES = {
  sessionExpired: {
    'zh-CN': '登录已过期，请重新登录',
    ja: 'セッションの有効期限が切れました。再度ログインしてください',
    en: 'Your session has expired. Please sign in again',
  },
  forbidden: { 'zh-CN': '无权限', ja: '権限がありません', en: 'Permission denied' },
  badCredentials: {
    'zh-CN': '用户名或密码错误',
    ja: 'ユーザー名またはパスワードが正しくありません',
    en: 'Incorrect username or password',
  },
  accountDisabled: {
    'zh-CN': '该账号已被禁用',
    ja: 'このアカウントは無効化されています',
    en: 'This account has been disabled',
  },
  oldPasswordIncorrect: {
    'zh-CN': '当前密码不正确',
    ja: '現在のパスワードが正しくありません',
    en: 'Current password is incorrect',
  },
  notFound: { 'zh-CN': '数据不存在', ja: 'データが存在しません', en: 'Not found' },
  usernameExists: {
    'zh-CN': '用户名已存在',
    ja: 'このユーザー名は既に使用されています',
    en: 'Username already exists',
  },
  roleCodeExists: {
    'zh-CN': '角色编码已存在',
    ja: 'このロールコードは既に使用されています',
    en: 'Role code already exists',
  },
  roleBuiltIn: {
    'zh-CN': '内置角色不能删除',
    ja: '組み込みロールは削除できません',
    en: 'Built-in roles cannot be deleted',
  },
  deptHasChildren: {
    'zh-CN': '请先删除下级部门',
    ja: '先に下位部署を削除してください',
    en: 'Delete the sub-departments first',
  },
  deptHasUsers: {
    'zh-CN': '该部门下还有用户',
    ja: 'この部署にはまだユーザーが所属しています',
    en: 'This department still has users',
  },
  cannotDeleteSelf: {
    'zh-CN': '不能删除自己的账号',
    ja: '自分のアカウントは削除できません',
    en: 'You cannot delete your own account',
  },
} satisfies Record<string, Localized>
export type MockMessageKey = keyof typeof MESSAGES

export function langOf(request: Request): Lang {
  const lang = request.headers.get('Accept-Language') ?? ''
  return lang.startsWith('zh') ? 'zh-CN' : lang.startsWith('ja') ? 'ja' : 'en'
}

/** 本地化的错误响应 */
export function mockError(request: Request, message: Localized | MockMessageKey, status: number) {
  const text = typeof message === 'string' ? MESSAGES[message] : message
  return HttpResponse.json({ message: text[langOf(request)] }, { status })
}

interface State {
  users: (SysUser & { password: string })[]
  roles: Role[]
  depts: Dept[]
}

const now = () => new Date().toISOString()
let seq = 0
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${++seq}`

export function createSystemMocks(options: SystemMockOptions = {}) {
  const API = options.apiBase ?? '*/api'
  const groups = [...SYSTEM_GROUPS, ...(options.permissionGroups ?? [])]
  const state: State = { users: [], roles: [], depts: [] }

  function reset() {
    const base = new Date('2026-01-01').getTime()
    state.depts = []
    for (const [i, d] of (options.depts ?? []).entries()) {
      const parent = state.depts.find((p) => p.name === d.parent)
      state.depts.push({
        id: `d-${i + 1}`,
        parentId: parent?.id ?? null,
        name: d.name,
        sort: i,
        createdAt: now(),
      })
    }
    state.roles = [
      {
        id: 'r-admin',
        code: 'admin',
        name: '超级管理员',
        description: null,
        builtIn: true,
        permissions: ['*'],
        createdAt: now(),
      },
      ...(options.roles ?? []).map((r) => ({
        id: `r-${r.code}`,
        code: r.code,
        name: r.name,
        description: r.description ?? null,
        builtIn: false,
        permissions: r.permissions,
        createdAt: now(),
      })),
    ]
    const accounts = [
      {
        username: 'admin',
        password: 'admin123',
        name: '管理员',
        roles: ['admin'],
        dept: options.depts?.[0]?.name,
      },
      ...(options.users ?? []),
    ]
    state.users = accounts.map((u, i) => ({
      id: `u-${u.username}`,
      username: u.username,
      password: u.password,
      name: u.name,
      email: `${u.username}@example.com`,
      phone: null,
      deptId: state.depts.find((d) => d.name === u.dept)?.id ?? null,
      roleIds: u.roles.map((code) => `r-${code}`),
      status: 'active',
      locked: false,
      lastLoginAt: null,
      createdAt: new Date(base + i * 86_400_000).toISOString(),
    }))
  }
  reset()

  const tokenOf = (userId: string) => `mock-token-${userId}`

  function permissionsOf(user: SysUser): string[] {
    const perms = new Set(
      state.roles.filter((r) => user.roleIds.includes(r.id)).flatMap((r) => r.permissions),
    )
    return perms.has('*') ? ['*'] : [...perms].sort()
  }

  function toCurrentUser(user: SysUser): CurrentUser {
    return {
      id: user.id,
      username: user.username,
      name: user.name,
      avatar: null,
      roles: state.roles.filter((r) => user.roleIds.includes(r.id)).map((r) => r.code),
      permissions: permissionsOf(user),
    }
  }

  function currentUser(request: Request) {
    const token = request.headers.get('Authorization')?.replace('Bearer ', '')
    return state.users.find((u) => u.status === 'active' && tokenOf(u.id) === token)
  }

  /** 校验登录与权限；通过返回 null，否则返回 401/403 响应 */
  function authorize(request: Request, permission?: string): Response | null {
    const user = currentUser(request)
    if (!user) return mockError(request, 'sessionExpired', 401)
    const perms = permissionsOf(user)
    if (permission && !perms.includes('*') && !perms.includes(permission)) {
      return mockError(request, 'forbidden', 403)
    }
    return null
  }

  const publicUser = ({ password: _password, ...u }: State['users'][number]): SysUser => u

  const handlers = [
    http.post(`${API}/auth/login`, async ({ request }) => {
      await delay(300)
      const { username, password } = (await request.json()) as {
        username: string
        password: string
      }
      const user = state.users.find(
        (u) => u.username.toLowerCase() === username.trim().toLowerCase(),
      )
      if (!user || user.password !== password) return mockError(request, 'badCredentials', 400)
      if (user.status !== 'active') return mockError(request, 'accountDisabled', 403)
      user.lastLoginAt = now()
      return HttpResponse.json({ token: tokenOf(user.id), user: toCurrentUser(user) })
    }),
    http.get(`${API}/auth/me`, ({ request }) => {
      const user = currentUser(request)
      return user
        ? HttpResponse.json(toCurrentUser(user))
        : mockError(request, 'sessionExpired', 401)
    }),
    http.post(`${API}/auth/logout`, () => new HttpResponse(null, { status: 204 })),
    http.put(`${API}/auth/password`, async ({ request }) => {
      const user = currentUser(request)
      if (!user) return mockError(request, 'sessionExpired', 401)
      const body = (await request.json()) as { oldPassword: string; newPassword: string }
      if (body.oldPassword !== user.password) return mockError(request, 'oldPasswordIncorrect', 400)
      user.password = body.newPassword
      return new HttpResponse(null, { status: 204 })
    }),

    http.get(`${API}/system/permissions`, ({ request }) => {
      const denied = authorize(request, 'system:role:view')
      if (denied) return denied
      const lang = langOf(request)
      const tree: PermissionGroup[] = groups.map((g) => ({
        code: g.code,
        label: g.label[lang],
        permissions: g.permissions.map((p) => ({ code: p.code, label: p.label[lang] })),
      }))
      return HttpResponse.json(tree)
    }),

    http.get(`${API}/system/users`, async ({ request }) => {
      const denied = authorize(request, 'system:user:view')
      if (denied) return denied
      await delay(200)
      const url = new URL(request.url)
      const page = Number(url.searchParams.get('page') ?? 1)
      const pageSize = Number(url.searchParams.get('pageSize') ?? 10)
      const keyword = url.searchParams.get('keyword')?.toLowerCase()
      const status = url.searchParams.get('status')
      const deptId = url.searchParams.get('deptId')
      const roleId = url.searchParams.get('roleId')
      const sort = url.searchParams.get('sort')
      let list = state.users.filter(
        (u) =>
          (!keyword ||
            [u.username, u.name, u.email ?? ''].some((v) => v.toLowerCase().includes(keyword))) &&
          (!status || u.status === status) &&
          (!deptId || u.deptId === deptId) &&
          (!roleId || u.roleIds.includes(roleId)),
      )
      const [field, dir] = (sort ?? 'createdAt.desc').split('.') as [keyof SysUser, string]
      list = [...list].sort((a, b) => {
        const x = String(a[field] ?? '')
        const y = String(b[field] ?? '')
        return (x > y ? 1 : x < y ? -1 : 0) * (dir === 'desc' ? -1 : 1)
      })
      return HttpResponse.json({
        list: list.slice((page - 1) * pageSize, page * pageSize).map(publicUser),
        total: list.length,
        page,
        pageSize,
      })
    }),
    http.post(`${API}/system/users`, async ({ request }) => {
      const denied = authorize(request, 'system:user:edit')
      if (denied) return denied
      const data = (await request.json()) as Omit<SysUser, 'id' | 'locked' | 'createdAt'> & {
        password: string
      }
      if (state.users.some((u) => u.username.toLowerCase() === data.username.toLowerCase())) {
        return mockError(request, 'usernameExists', 409)
      }
      const user = { ...data, id: newId('u'), locked: false, lastLoginAt: null, createdAt: now() }
      state.users.unshift(user)
      return HttpResponse.json(publicUser(user), { status: 201 })
    }),
    http.put(`${API}/system/users/:id`, async ({ params, request }) => {
      const denied = authorize(request, 'system:user:edit')
      if (denied) return denied
      const user = state.users.find((u) => u.id === params.id)
      if (!user) return mockError(request, 'notFound', 404)
      Object.assign(user, await request.json())
      return HttpResponse.json(publicUser(user))
    }),
    http.put(`${API}/system/users/:id/password`, async ({ params, request }) => {
      const denied = authorize(request, 'system:user:edit')
      if (denied) return denied
      const user = state.users.find((u) => u.id === params.id)
      if (!user) return mockError(request, 'notFound', 404)
      user.password = ((await request.json()) as { password: string }).password
      return new HttpResponse(null, { status: 204 })
    }),
    http.delete(`${API}/system/users/:id`, ({ params, request }) => {
      const denied = authorize(request, 'system:user:edit')
      if (denied) return denied
      if (currentUser(request)?.id === params.id) return mockError(request, 'cannotDeleteSelf', 400)
      state.users = state.users.filter((u) => u.id !== params.id)
      return new HttpResponse(null, { status: 204 })
    }),

    http.get(`${API}/system/roles`, ({ request }) => {
      const user = currentUser(request)
      if (!user) return mockError(request, 'sessionExpired', 401)
      const perms = permissionsOf(user)
      const ok = ['*', 'system:role:view', 'system:user:view'].some((p) => perms.includes(p))
      return ok ? HttpResponse.json(state.roles) : mockError(request, 'forbidden', 403)
    }),
    http.post(`${API}/system/roles`, async ({ request }) => {
      const denied = authorize(request, 'system:role:edit')
      if (denied) return denied
      const data = (await request.json()) as Pick<
        Role,
        'code' | 'name' | 'description' | 'permissions'
      >
      if (state.roles.some((r) => r.code === data.code))
        return mockError(request, 'roleCodeExists', 409)
      const role: Role = { ...data, id: newId('r'), builtIn: false, createdAt: now() }
      state.roles.push(role)
      return HttpResponse.json(role, { status: 201 })
    }),
    http.put(`${API}/system/roles/:id`, async ({ params, request }) => {
      const denied = authorize(request, 'system:role:edit')
      if (denied) return denied
      const role = state.roles.find((r) => r.id === params.id)
      if (!role) return mockError(request, 'notFound', 404)
      const data = (await request.json()) as Pick<Role, 'name' | 'description' | 'permissions'>
      Object.assign(role, role.builtIn ? { ...data, permissions: role.permissions } : data)
      return HttpResponse.json(role)
    }),
    http.delete(`${API}/system/roles/:id`, ({ params, request }) => {
      const denied = authorize(request, 'system:role:edit')
      if (denied) return denied
      if (state.roles.find((r) => r.id === params.id)?.builtIn)
        return mockError(request, 'roleBuiltIn', 400)
      state.roles = state.roles.filter((r) => r.id !== params.id)
      state.users.forEach((u) => (u.roleIds = u.roleIds.filter((id) => id !== params.id)))
      return new HttpResponse(null, { status: 204 })
    }),

    http.get(`${API}/system/depts`, ({ request }) => {
      const denied = authorize(request)
      return denied ?? HttpResponse.json(state.depts)
    }),
    http.post(`${API}/system/depts`, async ({ request }) => {
      const denied = authorize(request, 'system:dept:edit')
      if (denied) return denied
      const dept: Dept = {
        ...((await request.json()) as Omit<Dept, 'id' | 'createdAt'>),
        id: newId('d'),
        createdAt: now(),
      }
      state.depts.push(dept)
      return HttpResponse.json(dept, { status: 201 })
    }),
    http.put(`${API}/system/depts/:id`, async ({ params, request }) => {
      const denied = authorize(request, 'system:dept:edit')
      if (denied) return denied
      const dept = state.depts.find((d) => d.id === params.id)
      if (!dept) return mockError(request, 'notFound', 404)
      Object.assign(dept, await request.json())
      return HttpResponse.json(dept)
    }),
    http.delete(`${API}/system/depts/:id`, ({ params, request }) => {
      const denied = authorize(request, 'system:dept:edit')
      if (denied) return denied
      if (state.depts.some((d) => d.parentId === params.id))
        return mockError(request, 'deptHasChildren', 409)
      if (state.users.some((u) => u.deptId === params.id))
        return mockError(request, 'deptHasUsers', 409)
      state.depts = state.depts.filter((d) => d.id !== params.id)
      return new HttpResponse(null, { status: 204 })
    }),
  ]

  return { handlers, reset, authorize, currentUser, state }
}

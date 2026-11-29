import type { CurrentUser } from '@raku/framework/core'
import { USER_ROLES, USER_STATUSES, type User } from '@/types/user'

const NAMES = ['张伟', '王芳', '李娜', '刘洋', '陈静', '杨磊', '赵敏', '黄磊', '周杰', '吴琳']

function seedUsers(count: number): User[] {
  const base = new Date('2026-01-01').getTime()
  return Array.from({ length: count }, (_, i) => ({
    id: String(i + 1),
    name: `${NAMES[i % NAMES.length]}${i + 1}`,
    email: `user${i + 1}@example.com`,
    role: USER_ROLES[i % USER_ROLES.length],
    status: USER_STATUSES[i % 5 === 0 ? 1 : 0],
    createdAt: new Date(base + i * 86_400_000 * 3).toISOString(),
  }))
}

export const db = {
  users: seedUsers(57),
  nextId: 58,
  reset() {
    this.users = seedUsers(57)
    this.nextId = 58
  },
}

/** mock 账号：admin 拥有全部权限，viewer 只读 */
export const ACCOUNTS: Record<string, { password: string; user: CurrentUser }> = {
  admin: {
    password: 'admin123',
    user: {
      id: 'u-admin',
      username: 'admin',
      name: '管理员',
      roles: ['admin'],
      permissions: ['*'],
    },
  },
  viewer: {
    password: 'viewer123',
    user: {
      id: 'u-viewer',
      username: 'viewer',
      name: '访客',
      roles: ['viewer'],
      permissions: ['user:view'],
    },
  },
}

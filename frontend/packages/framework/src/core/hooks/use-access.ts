import { useAuthStore } from '../stores/auth'

/** 返回权限判断函数（需全部满足），'*' 表示全部权限 */
export function useAccess() {
  const permissions = useAuthStore((s) => s.user?.permissions)
  return (permission?: string | string[]) => {
    if (!permission) return true
    const perms = permissions ?? []
    if (perms.includes('*')) return true
    const required = Array.isArray(permission) ? permission : [permission]
    return required.every((p) => perms.includes(p))
  }
}

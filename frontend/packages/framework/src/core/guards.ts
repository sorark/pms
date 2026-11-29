import { redirect, type ParsedLocation } from '@tanstack/react-router'
import { getAuth, hasPermission } from './stores/auth'

/** 路由守卫：未登录跳转登录页，并带上回跳地址 */
export function requireAuth({ location }: { location: ParsedLocation }) {
  if (!getAuth().token) {
    throw redirect({ to: '/login', search: { redirect: location.href } })
  }
}

/** 路由守卫：无权限跳转 403 */
export function requirePermission(permission: string | string[]) {
  return () => {
    if (!hasPermission(permission)) throw redirect({ to: '/403' })
  }
}

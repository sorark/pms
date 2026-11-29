import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { CurrentUser } from '../types/auth'

interface AuthState {
  token: string | null
  user: CurrentUser | null
  setAuth: (token: string, user: CurrentUser) => void
  logout: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      setAuth: (token, user) => set({ token, user }),
      logout: () => set({ token: null, user: null }),
    }),
    { name: 'raku-auth' },
  ),
)

/** 非 React 环境（路由守卫、请求拦截）读取登录态 */
export const getAuth = () => useAuthStore.getState()

export function hasPermission(permission?: string | string[]) {
  if (!permission) return true
  const perms = getAuth().user?.permissions ?? []
  if (perms.includes('*')) return true
  const required = Array.isArray(permission) ? permission : [permission]
  return required.every((p) => perms.includes(p))
}

import { http } from './request'
import type { CurrentUser, LoginParams, LoginResult } from './types/auth'

export const authApi = {
  login: (data: LoginParams) => http.post<LoginResult>('/auth/login', data, { showError: false }),
  me: () => http.get<CurrentUser>('/auth/me'),
  logout: () => http.post<void>('/auth/logout'),
  changePassword: (data: { oldPassword: string; newPassword: string }) =>
    http.put<void>('/auth/password', data),
}

import { useQuery } from '@tanstack/react-query'
import { http } from '../core/request'

/** 密码规则（后台 raku.system.password-min-length） */
export interface PasswordPolicy {
  minLength: number
}

/** 未取到规则前的默认值，与后台默认一致 */
let minLength = 8

/** 当前密码最短长度（供 zod schema 在校验时读取） */
export const getPasswordMinLength = () => minLength

/** 取后台的密码规则；含密码输入的页面/弹窗中调用一次即可 */
export function usePasswordPolicy() {
  return useQuery({
    queryKey: ['password-policy'],
    queryFn: async () => {
      const policy = await http.get<PasswordPolicy>('/auth/password-policy', undefined, {
        showError: false,
      })
      minLength = policy.minLength
      return policy
    },
    staleTime: Infinity,
  })
}

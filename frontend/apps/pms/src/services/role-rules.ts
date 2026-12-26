import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { http } from '@sorark/raku/core'
import { tr } from '@sorark/raku/i18n'
import type { EmployeeType } from '@/types/employee'
import type {
  MatchedRole,
  RoleRule,
  RoleRuleFormValues,
  RuleConditions,
  RuleMember,
} from '@/types/role-rule'

/** 権限ルール（维护需要 system:role:edit，查看需要 system:role:view） */
export const roleRulesApi = {
  list: () => http.get<RoleRule[]>('/role-rules'),
  members: (id: string) => http.get<RuleMember[]>(`/role-rules/${id}/members`),
  /** 部署・役職・社員種別で自動付与されるロール（ロール一覧と同じ権限：system:role:view か system:user:view） */
  matchedRoles: (target: MatchTarget) =>
    http.get<MatchedRole[]>('/role-rules/matched-roles', {
      deptId: target.deptId || undefined,
      positionId: target.positionId || undefined,
      employeeType: target.employeeType || undefined,
    }),
  preview: (conditions: RuleConditions) =>
    http.post<RuleMember[]>('/role-rules/preview', conditions),
  create: (data: RoleRuleFormValues) => http.post<RoleRule>('/role-rules', data),
  update: (id: string, data: RoleRuleFormValues) => http.put<RoleRule>(`/role-rules/${id}`, data),
  remove: (id: string, version: number) =>
    http.delete<void>(`/role-rules/${id}`, { searchParams: { version } }),
}

export const ROLE_RULE_KEY = ['role-rules'] as const

export interface MatchTarget {
  deptId?: string | null
  positionId?: string | null
  employeeType?: EmployeeType | null
}

/** 社員登録・アカウント作成の画面で、自動付与されるロールを表示する */
export const useMatchedRoles = (target: MatchTarget, enabled = true) =>
  useQuery({
    queryKey: [...ROLE_RULE_KEY, 'matched', target.deptId, target.positionId, target.employeeType],
    queryFn: () => roleRulesApi.matchedRoles(target),
    enabled,
    placeholderData: keepPreviousData,
  })

export const useRoleRules = () => useQuery({ queryKey: ROLE_RULE_KEY, queryFn: roleRulesApi.list })

export const useRuleMembers = (id?: string) =>
  useQuery({
    queryKey: [...ROLE_RULE_KEY, id, 'members'],
    queryFn: () => roleRulesApi.members(id!),
    enabled: !!id,
  })

/** 条件が一つもないときは試算しない（null） */
export const useRulePreview = (conditions: RuleConditions | null) =>
  useQuery({
    queryKey: [...ROLE_RULE_KEY, 'preview', conditions],
    queryFn: () => roleRulesApi.preview(conditions!),
    enabled: !!conditions,
    placeholderData: keepPreviousData,
  })

/** 新建 / 更新 / 删除：成功后提示并刷新一览（角色的有效用户也变化，用户一览一并刷新） */
export function useRoleRuleWrites() {
  const queryClient = useQueryClient()
  const done =
    (message: 'common.createSuccess' | 'common.saveSuccess' | 'common.deleteSuccess') => () => {
      toast.success(tr(message))
      void queryClient.invalidateQueries({ queryKey: ROLE_RULE_KEY })
      void queryClient.invalidateQueries({ queryKey: ['system-users'] })
    }
  return {
    create: useMutation({
      mutationFn: roleRulesApi.create,
      onSuccess: done('common.createSuccess'),
    }),
    update: useMutation({
      mutationFn: ({ id, data }: { id: string; data: RoleRuleFormValues }) =>
        roleRulesApi.update(id, data),
      onSuccess: done('common.saveSuccess'),
    }),
    remove: useMutation({
      mutationFn: ({ id, version }: { id: string; version: number }) =>
        roleRulesApi.remove(id, version),
      onSuccess: done('common.deleteSuccess'),
    }),
  }
}

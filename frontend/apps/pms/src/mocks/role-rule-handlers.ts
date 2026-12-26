import { http, HttpResponse } from 'msw'
import { checkVersion, langOf, mockError, versionParam } from '@sorark/raku/mocks'
import { db, system, today } from '@/mocks/db'
import { MESSAGES } from '@/mocks/messages'
import {
  candidates,
  conditionLabel,
  matches,
  sourceLabel,
  type StoredRule,
} from '@/mocks/rule-match'
import { EMPLOYEE_TYPES, type EmployeeType } from '@/types/employee'
import type {
  MatchedRole,
  RoleRule,
  RoleRuleFormValues,
  RuleConditions,
  RuleMember,
} from '@/types/role-rule'

const API = '*/api'

/** 与后台 RoleRuleRequest.toConditions 相同：未指定部署 / 役職时忽略对应的开关 */
const normalize = (c: RuleConditions) =>
  ({
    deptId: c.deptId || null,
    includeChildren: !!c.deptId && c.includeChildren,
    positionId: c.positionId || null,
    positionAndAbove: !!c.positionId && c.positionAndAbove,
    employeeTypes: c.employeeTypes ?? [],
  }) satisfies RuleConditions

function members(c: RuleConditions): RuleMember[] {
  return candidates(db, today())
    .filter((e) => matches(db, c, e))
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((e) => ({
      employeeId: e.id,
      code: e.code,
      name: e.name,
      deptName: db.depts.find((d) => d.id === e.deptId)?.name ?? null,
      positionName: db.positions.find((p) => p.id === e.positionId)?.name ?? null,
      type: e.type,
      username: e.username ?? null,
    }))
}

function toResponse(request: Request, r: StoredRule): RoleRule {
  return {
    ...r,
    roleName: system.state.roles.find((x) => x.id === r.roleId)?.name ?? '?',
    conditionLabel: conditionLabel(db, r, langOf(request)),
    memberCount: members(r).length,
  }
}

/** 与后台 RoleRuleService.validate 相同 */
function validate(request: Request, data: RoleRuleFormValues) {
  const c = normalize(data)
  if (!c.deptId && !c.positionId && !c.employeeTypes?.length)
    return mockError(request, MESSAGES.roleRuleEmpty, 400)
  if (c.deptId && !db.depts.some((d) => d.id === c.deptId))
    return mockError(request, MESSAGES.deptNotFound, 400, 'deptId')
  if (c.positionId && !db.positions.some((p) => p.id === c.positionId))
    return mockError(request, MESSAGES.positionNotFound, 400, 'positionId')
  const role = system.state.roles.find((r) => r.id === data.roleId)
  if (!role) return mockError(request, 'notFound', 400, 'roleId')
  if (role.builtIn) return mockError(request, MESSAGES.roleRuleBuiltIn, 400, 'roleId')
  return null
}

/** 権限ルール（查看 system:role:view，维护 system:role:edit） */
export const roleRuleHandlers = [
  http.get(`${API}/role-rules`, ({ request }) => {
    const denied = system.authorize(request, 'system:role:view')
    if (denied) return denied
    return HttpResponse.json(db.roleRules.map((r) => toResponse(request, r)))
  }),
  http.get(`${API}/role-rules/:id/members`, ({ params, request }) => {
    const denied = system.authorize(request, 'system:role:view')
    if (denied) return denied
    const rule = db.roleRules.find((r) => r.id === params.id)
    if (!rule) return mockError(request, MESSAGES.roleRuleNotFound, 404)
    return HttpResponse.json(members(rule))
  }),
  // 与后台 RoleRuleService.matchedRoles 相同（ロール一覧と同じ権限）
  http.get(`${API}/role-rules/matched-roles`, ({ request }) => {
    const denied =
      system.authorize(request, 'system:role:view') && system.authorize(request, 'system:user:view')
    if (denied) return denied
    const q = new URL(request.url).searchParams
    const type = q.get('employeeType') || null
    if (type && !EMPLOYEE_TYPES.includes(type as EmployeeType))
      return mockError(request, MESSAGES.badRequest, 400)
    const target = {
      deptId: q.get('deptId') || null,
      positionId: q.get('positionId') || null,
      type: type as EmployeeType | null,
    }
    const result: MatchedRole[] = []
    for (const r of db.roleRules) {
      const role = system.state.roles.find((x) => x.id === r.roleId)
      if (!role || result.some((m) => m.roleId === r.roleId) || !matches(db, r, target)) continue
      result.push({
        roleId: role.id,
        roleName: role.name,
        source: sourceLabel(db, r, langOf(request)),
      })
    }
    return HttpResponse.json(result)
  }),
  http.post(`${API}/role-rules/preview`, async ({ request }) => {
    const denied = system.authorize(request, 'system:role:view')
    if (denied) return denied
    return HttpResponse.json(members(normalize((await request.json()) as RuleConditions)))
  }),
  http.post(`${API}/role-rules`, async ({ request }) => {
    const denied = system.authorize(request, 'system:role:edit')
    if (denied) return denied
    const data = (await request.json()) as RoleRuleFormValues
    const invalid = validate(request, data)
    if (invalid) return invalid
    const rule: StoredRule = {
      ...normalize(data),
      roleId: data.roleId,
      note: data.note ?? null,
      id: `rr-new-${db.nextId++}`,
      version: 0,
      ...system.created(request),
    }
    db.roleRules.push(rule)
    system.audit(request, {
      action: 'roleRule.create',
      targetType: 'roleRule',
      targetId: rule.id,
      after: rule,
    })
    return HttpResponse.json(toResponse(request, rule), { status: 201 })
  }),
  http.put(`${API}/role-rules/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'system:role:edit')
    if (denied) return denied
    const data = (await request.json()) as RoleRuleFormValues
    const idx = db.roleRules.findIndex((r) => r.id === params.id)
    if (idx < 0) return mockError(request, MESSAGES.roleRuleNotFound, 404)
    const before = db.roleRules[idx]
    const conflict = checkVersion(request, before, data)
    if (conflict) return conflict
    const invalid = validate(request, data)
    if (invalid) return invalid
    db.roleRules[idx] = {
      ...before,
      ...normalize(data),
      roleId: data.roleId,
      note: data.note ?? null,
      version: before.version + 1,
      ...system.touched(request),
    }
    system.audit(request, {
      action: 'roleRule.update',
      targetType: 'roleRule',
      targetId: before.id,
      before,
      after: db.roleRules[idx],
    })
    return HttpResponse.json(toResponse(request, db.roleRules[idx]))
  }),
  http.delete(`${API}/role-rules/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'system:role:edit')
    if (denied) return denied
    const before = db.roleRules.find((r) => r.id === params.id)
    if (!before) return mockError(request, MESSAGES.roleRuleNotFound, 404)
    const conflict = checkVersion(request, before, versionParam(request))
    if (conflict) return conflict
    db.roleRules = db.roleRules.filter((r) => r.id !== before.id)
    system.audit(request, {
      action: 'roleRule.delete',
      targetType: 'roleRule',
      targetId: before.id,
      before,
    })
    return new HttpResponse(null, { status: 204 })
  }),
]

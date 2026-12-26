import type { Dept } from '@/types/dept'
import type { Employee, EmployeeType } from '@/types/employee'
import type { Position } from '@/types/position'
import type { RoleRule, RuleConditions } from '@/types/role-rule'

type Lang = 'zh-CN' | 'ja' | 'en'

/** 模拟数据中保存的规则（roleName、conditionLabel、memberCount 在输出时计算） */
export type StoredRule = Omit<RoleRule, 'roleName' | 'conditionLabel' | 'memberCount'>

export interface Org {
  depts: Dept[]
  positions: Position[]
  employees: Employee[]
}

/** 与后台 RuleMatcher 相同：登录用户已关联、在职（入职日 ≦ 今天 ≦ 离职日） */
export function candidates(org: Org, today: string) {
  return org.employees.filter(
    (e) => e.userId && e.hireDate <= today && (!e.retireDate || e.retireDate >= today),
  )
}

const isEmpty = (c: RuleConditions) => !c.deptId && !c.positionId && !c.employeeTypes?.length

function subtree(depts: Dept[], id: string) {
  const ids = new Set([id])
  let changed = true
  while (changed) {
    changed = false
    for (const d of depts)
      if (d.parentId && ids.has(d.parentId) && !ids.has(d.id)) {
        ids.add(d.id)
        changed = true
      }
  }
  return ids
}

export function matches(
  org: Org,
  c: RuleConditions,
  e: Pick<Employee, 'deptId' | 'positionId'> & { type: EmployeeType | null | undefined },
) {
  if (isEmpty(c)) return false
  if (c.deptId) {
    if (!e.deptId) return false
    if (c.includeChildren ? !subtree(org.depts, c.deptId).has(e.deptId) : c.deptId !== e.deptId)
      return false
  }
  if (c.positionId) {
    if (!e.positionId) return false
    if (c.positionAndAbove) {
      const rule = org.positions.find((p) => p.id === c.positionId)
      const own = org.positions.find((p) => p.id === e.positionId)
      if (!rule || !own || own.sort > rule.sort) return false
    } else if (c.positionId !== e.positionId) return false
  }
  return !c.employeeTypes?.length || (!!e.type && c.employeeTypes.includes(e.type))
}

const L = {
  withChildren: {
    'zh-CN': '{0}（含下级部门）',
    ja: '{0}（下位部署を含む）',
    en: '{0} (incl. sub-departments)',
  },
  andAbove: { 'zh-CN': '{0}及以上', ja: '{0}以上', en: '{0} or above' },
  separator: { 'zh-CN': '・', ja: '・', en: ' · ' },
  typeSeparator: { 'zh-CN': '／', ja: '／', en: ' / ' },
  source: { 'zh-CN': '权限规则：{0}', ja: '権限ルール：{0}', en: 'Role rule: {0}' },
  types: {
    regular: { 'zh-CN': '正式员工', ja: '正社員', en: 'Regular' },
    contract: { 'zh-CN': '合同员工', ja: '契約社員', en: 'Contract' },
    freelance: { 'zh-CN': '个人事业主', ja: '個人事業主', en: 'Freelance' },
    partner: { 'zh-CN': 'BP', ja: 'BP', en: 'Partner' },
  } satisfies Record<EmployeeType, Record<Lang, string>>,
}
const fill = (tpl: string, v: string) => tpl.replace('{0}', v)
const ORDER: EmployeeType[] = ['regular', 'contract', 'freelance', 'partner']

/** 与后台 RuleLabels 相同的条件文章 */
export function conditionLabel(org: Org, c: RuleConditions, lang: Lang) {
  const parts: string[] = []
  if (c.deptId) {
    const name = org.depts.find((d) => d.id === c.deptId)?.name ?? '?'
    parts.push(c.includeChildren ? fill(L.withChildren[lang], name) : name)
  }
  if (c.positionId) {
    const name = org.positions.find((p) => p.id === c.positionId)?.name ?? '?'
    parts.push(c.positionAndAbove ? fill(L.andAbove[lang], name) : name)
  }
  if (c.employeeTypes?.length)
    parts.push(
      ORDER.filter((t) => c.employeeTypes!.includes(t))
        .map((t) => L.types[t][lang])
        .join(L.typeSeparator[lang]),
    )
  return parts.join(L.separator[lang])
}

export const sourceLabel = (org: Org, c: RuleConditions, lang: Lang) =>
  fill(L.source[lang], conditionLabel(org, c, lang))

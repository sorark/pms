import { useTranslation } from 'react-i18next'
import type { StatusMap } from '@sorark/raku/pro'
import { useDepts, usePositions } from '@/services/organization'
import {
  EMPLOYEE_STATUSES,
  EMPLOYEE_TYPES,
  type EmployeeStatus,
  type EmployeeType,
  type Gender,
} from '@/types/employee'

const TYPE_COLORS = {
  regular: 'primary',
  contract: 'default',
  freelance: 'warning',
  partner: 'warning',
} as const
const STATUS_COLORS = { active: 'success', retired: 'default' } as const

const FIELD_KEYS = [
  'code',
  'type',
  'name',
  'nameKana',
  'nameRomaji',
  'gender',
  'birthDate',
  'dept',
  'position',
  'company',
  'hireDate',
  'retireDate',
  'status',
  'email',
  'phone',
  'postalCode',
  'address',
  'nearestStation',
  'user',
  'note',
] as const

/** 社員画面共用的显示：字段名、种别 / 在职状态的标签与颜色、部署 / 役職名 */
export function useEmployeeLabels() {
  const { t } = useTranslation()
  const { data: depts = [] } = useDepts()
  const { data: positions = [] } = usePositions()

  const f = Object.fromEntries(FIELD_KEYS.map((k) => [k, t(`employee.fields.${k}`)])) as Record<
    (typeof FIELD_KEYS)[number],
    string
  >
  const typeMap = Object.fromEntries(
    EMPLOYEE_TYPES.map((k) => [k, { label: t(`employee.types.${k}`), color: TYPE_COLORS[k] }]),
  ) as StatusMap<EmployeeType>
  const statusMap = Object.fromEntries(
    EMPLOYEE_STATUSES.map((k) => [
      k,
      { label: t(`employee.statuses.${k}`), color: STATUS_COLORS[k] },
    ]),
  ) as StatusMap<EmployeeStatus>
  const genderLabel = (g?: Gender | null) => (g ? t(`employee.genders.${g}`) : '-')
  const deptNames = new Map(depts.map((d) => [d.id, d.name]))
  const positionNames = new Map(positions.map((p) => [p.id, p.name]))

  return {
    f,
    typeMap,
    statusMap,
    genderLabel,
    depts,
    positions,
    deptName: (id?: string | null) => (id ? deptNames.get(id) : undefined),
    positionName: (id?: string | null) => (id ? positionNames.get(id) : undefined),
    positionOptions: positions.map((p) => ({ value: p.id, code: p.code, label: p.name })),
  }
}

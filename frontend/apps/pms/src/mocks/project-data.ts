import { seeded } from '@sorark/raku/mocks'
import type { Dept } from '@/types/dept'
import type { Employee } from '@/types/employee'
import type { Partner } from '@/types/partner'
import type { Project, ProjectStatus, ProjectType } from '@/types/project'
import { tokyoYear, yearSequence } from './numbering'

/** プロジェクト番号（与后台相同：P{年}-連番。年は開始日の年） */
export const projectNumber = (no: number, date?: string | null) =>
  `P${date?.slice(0, 4) ?? tokyoYear()}-${String(no).padStart(4, '0')}`

/** 演示数据（与后台 DemoDataInitializer.demoOrders 的プロジェクト相同）。orderCount は参照時に数える */
export function seedProjects(depts: Dept[], employees: Employee[], partners: Partner[]): Project[] {
  let no = 1
  const projectSeq = yearSequence()
  const project = (
    name: string,
    type: ProjectType,
    status: ProjectStatus,
    customer: string | null,
    deptCode: string,
    manager: string,
    startDate: string,
    endDate: string | null,
    note: string | null,
  ): Project => {
    const n = no++
    const p = customer ? partners.find((x) => x.name === customer)! : null
    const d = depts.find((x) => x.code === deptCode)!
    const e = employees.find((x) => x.code === manager)!
    return {
      id: `pj-${n}`,
      number: projectNumber(projectSeq(startDate), startDate),
      name,
      type,
      status,
      partnerId: p?.id ?? null,
      partner: p ? { code: p.code, name: p.name } : null,
      deptId: d.id,
      dept: { code: d.code, name: d.name },
      managerId: e.id,
      manager: { code: e.code, name: e.name },
      startDate,
      endDate,
      orderCount: 0,
      note,
      version: 0,
      ...seeded(),
    }
  }
  const sakura = '株式会社さくらシステムズ'
  const toto = '東都物産株式会社'
  const mirai = '株式会社みらいデータ'
  return [
    project(
      'さくらシステムズ 基幹システム',
      'ses',
      'active',
      sakura,
      'SS1',
      'E0003',
      '2026-04-01',
      null,
      '開発支援（準委任）と年間保守',
    ),
    project(
      '東都物産 物流システム改修',
      'development',
      'completed',
      toto,
      'SS2',
      'E0004',
      '2025-10-01',
      '2026-03-31',
      null,
    ),
    project(
      'みらいデータ 分析基盤構築',
      'development',
      'proposal',
      mirai,
      'DS',
      'E0011',
      '2026-07-01',
      '2026-12-31',
      '見積提出済み',
    ),
    project(
      'みらいデータ データ入力支援',
      'ses',
      'active',
      mirai,
      'DS',
      'E0011',
      '2026-06-01',
      null,
      null,
    ),
    project(
      '東都物産 在庫需要予測 AI',
      'development',
      'lost',
      toto,
      'AI',
      'E0009',
      '2026-04-01',
      '2026-06-30',
      '他社に決定',
    ),
    project(
      '東都物産 販売管理システム',
      'ses',
      'active',
      toto,
      'SS1',
      'E0003',
      '2026-10-01',
      null,
      null,
    ),
    project(
      '社内 工数管理システム開発',
      'internal',
      'active',
      null,
      'SS1',
      'E0003',
      '2026-04-01',
      null,
      '本システム（PMS）の開発',
    ),
  ]
}

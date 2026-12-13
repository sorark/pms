import type { FileInfo } from '@sorark/raku/core'
import { seeded } from '@sorark/raku/mocks'
import type { Employee } from '@/types/employee'
import type { Order } from '@/types/order'
import type { Partner } from '@/types/partner'
import type { WorkAssignment, WorkCategory } from '@/types/worktime'

/** 作業表の明細（保存形式。受注番号・品目は応答時に受注から引く） */
export interface StoredWorkEntry {
  date: string
  category: WorkCategory
  orderLineId: string | null
  startTime: string
  endTime: string
  breakMinutes: number
  hours: string
  note: string | null
}

/** 作業表（社員 × 対象月、后台 work_month） */
export interface MockWorkMonth {
  id: string
  employeeId: string
  /** yyyy-MM */
  month: string
  approved: boolean
  entries: StoredWorkEntry[]
  /** 添付（作業報告書など） */
  files: FileInfo[]
  totalHours: string
  version: number
  approvedAt: string | null
  approvedByName: string | null
  updatedAt: string | null
  updatedByName: string | null
}

export const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))
/** 分 → 時間（小数 2 桁、15 分単位なので割り切れる） */
export const hoursOf = (minutes: number) => (minutes / 60).toFixed(2)
export const totalOf = (entries: StoredWorkEntry[]) =>
  hoursOf(entries.reduce((s, e) => s + Math.round(Number(e.hours) * 60), 0))

/** 承認済みの作業時間を引く関数（受注明細、要員を指定するとその人の分）。承認済みの作業がなければ null */
export type ApprovedHoursOf = (
  orderLineId?: string | null,
  employeeId?: string | null,
) => string | null

/**
 * 対象月の承認済み作業時間（与后台 WorkActuals.hours 一致）。値は後台の応答と同じく末尾の 0 を除いた形（168.00 → 168）
 */
export const approvedHoursIn =
  (months: MockWorkMonth[], month: string): ApprovedHoursOf =>
  (orderLineId, employeeId) => {
    if (!orderLineId) return null
    const entries = months
      .filter(
        (m) => m.approved && m.month === month && (!employeeId || m.employeeId === employeeId),
      )
      .flatMap((m) => m.entries.filter((e) => e.orderLineId === orderLineId))
    if (!entries.length) return null
    return String(Number(totalOf(entries)))
  }

/** 受注作業の時間と稼働率（受注作業 ÷ 合計、%、小数 1 位で四捨五入。与后台 WorkTimeService.utilization 一致） */
export function utilizationOf(entries: StoredWorkEntry[]) {
  const minutes = (list: StoredWorkEntry[]) =>
    list.reduce((s, e) => s + Math.round(Number(e.hours) * 60), 0)
  const total = minutes(entries)
  const order = minutes(entries.filter((e) => e.category === 'order'))
  return {
    orderHours: hoursOf(order),
    utilization: total === 0 ? null : (Math.round((order * 1000) / total) / 10).toFixed(1),
  }
}

/** 月末日 yyyy-MM-dd */
export const monthEnd = (month: string) => {
  const [y, m] = month.split('-').map(Number)
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`
}

/**
 * 作業対象に選べる受注明細（与后台 WorkTimeService.assignments 一致）：担当要員が本人で、
 * 受注・完了の受注、明細期間（空は受注期間）がその月にかかるもの
 */
export function assignmentsOf(
  orders: Order[],
  partners: Partner[],
  employeeId: string,
  month: string,
): WorkAssignment[] {
  const first = `${month}-01`
  const last = monthEnd(month)
  return [...orders]
    .filter((o) => o.status === 'ordered' || o.status === 'completed')
    .sort((a, b) => a.number.localeCompare(b.number))
    .flatMap((o) =>
      o.lines
        .filter((l) => l.employeeId === employeeId)
        .map((l) => ({
          orderLineId: l.id,
          orderId: o.id,
          orderNumber: o.number,
          orderTitle: o.title,
          partnerName: partners.find((p) => p.id === o.partnerId)?.name ?? '',
          item: l.item,
          startDate: l.startDate ?? o.startDate,
          endDate: l.endDate ?? o.endDate,
        })),
    )
    .filter((a) => a.startDate <= last && a.endDate >= first)
}

/**
 * 演示数据（与后台 DemoDataInitializer.demoWorkTime 一致，2026-11）：田中（E0005）は平日 9:00〜18:00 を入力して承認済み、
 * 山本（B0001、BP）は前半だけ入力した未提出
 */
export function seedWorkMonths(
  employees: Employee[],
  orders: Order[],
  partners: Partner[],
): MockWorkMonth[] {
  const month = '2026-11'
  return ['E0005', 'B0001'].map((code) => {
    const employeeId = employees.find((e) => e.code === code)!.id
    const line = assignmentsOf(orders, partners, employeeId, month)[0].orderLineId
    const entries: StoredWorkEntry[] = []
    for (let d = 1; d <= 30; d++) {
      const date = `${month}-${String(d).padStart(2, '0')}`
      const dow = new Date(`${date}T00:00:00Z`).getUTCDay()
      if (dow === 0 || dow === 6) continue
      if (code === 'B0001' && d > 15) break
      entries.push({
        date,
        category: 'order',
        orderLineId: line,
        startTime: '09:00',
        endTime: '18:00',
        breakMinutes: 60,
        hours: '8.00',
        note: d === 2 ? '定例会議' : null,
      })
    }
    const approved = code === 'E0005'
    const { updatedAt, updatedByName } = seeded()
    return {
      id: `wm-${code}-${month}`,
      employeeId,
      month,
      approved,
      files: [],
      entries,
      totalHours: totalOf(entries),
      version: approved ? 1 : 0,
      approvedAt: approved ? '2026-12-01T00:00:00Z' : null,
      approvedByName: approved ? '鈴木 一郎' : null,
      updatedAt,
      updatedByName: updatedByName ?? null,
    }
  })
}

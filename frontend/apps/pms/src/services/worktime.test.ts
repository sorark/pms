import { useAuthStore, type ApiError } from '@sorark/raku/core'
import { approvalsApi, notificationsApi } from '@sorark/raku/system'
import { invoicesApi } from '@/services/invoices'
import { purchaseOrdersApi } from '@/services/purchase-orders'
import { supplierBillsApi } from '@/services/supplier-bills'
import { blankEntry, liveTotals, mergeReadRows } from '@/components/worktime/work-month-rows'
import { parseTime, stepTime } from '@/components/worktime/time-parse'
import { worktimeApi } from '@/services/worktime'
import { leaveApi } from '@/services/leave'
import {
  overtimeMinutesOf,
  savedEntryTargets,
  workEntrySchema,
  workMonthFormSchema,
  type WorkEntryInput,
} from '@/types/worktime'

function loginAs(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    roles: [],
    permissions: [],
  })
}

/** 山本（B0001、BP）の担当明細：基幹システム保守・開発支援の PG */
const BP = 'e-B0001'
const BP_LINE = 'ol-2'

const entry = (patch: Partial<WorkEntryInput> = {}): WorkEntryInput => ({
  date: '2026-12-01',
  category: 'order',
  orderLineId: BP_LINE,
  startTime: '09:00',
  endTime: '18:00',
  breakMinutes: 60,
  note: '',
  shift: '0',
  leave: '',
  ...patch,
})
const parse = (patch: Partial<WorkEntryInput>) =>
  workMonthFormSchema.parse({ entries: [entry(patch)] }).entries[0]

async function fails(promise: Promise<unknown>) {
  try {
    await promise
  } catch (e) {
    return e as ApiError
  }
  throw new Error('expected an error')
}

describe('作業時間', () => {
  it('明細の検査：受注明細は区分が受注のとき必須、終了 > 開始、休憩 < 作業時間', () => {
    const errors = (patch: Partial<WorkEntryInput>) =>
      workEntrySchema.safeParse(entry(patch)).error?.issues.map((i) => i.path.join('.')) ?? []
    expect(errors({ orderLineId: null })).toEqual(['orderLineId'])
    // プロジェクト作業・社内開発・提案はプロジェクトが必須、待機・研修は不要
    expect(errors({ category: 'project', orderLineId: null })).toEqual(['projectId'])
    expect(errors({ category: 'proposal', orderLineId: null })).toEqual(['projectId'])
    expect(errors({ category: 'internal', orderLineId: null, projectId: 'pj-7' })).toEqual([])
    expect(errors({ category: 'standby', orderLineId: null })).toEqual([])
    expect(errors({ category: 'training', orderLineId: null })).toEqual([])
    expect(errors({ endTime: '09:00' })).toEqual(['endTime'])
    expect(errors({ breakMinutes: 540 })).toEqual(['breakMinutes'])
    // 受注以外は受注明細を送らない
    expect(parse({ category: 'standby' }).orderLineId).toBeNull()
  })

  it('読み取った行の反映：同じ日の空行・半休だけの行に入れ、作業を入力済みの日はそのまま、対象月以外・時刻なしは使わない', () => {
    const a = (id: string) => ({
      orderLineId: id,
      orderId: 'o',
      orderNumber: 'J',
      orderTitle: 't',
      partnerName: 'p',
      item: 'i',
      startDate: '2026-01-01',
      endDate: '2027-01-01',
    })
    const ctx = (...lines: string[]) => ({
      assignments: lines.map(a),
      projects: [],
      holidays: new Set(['2026-12-29']),
      shifts: [{ start: '09:00', end: '18:00', breaks: [{ start: '12:00', end: '13:00' }] }],
    })
    const rows = [
      { ...blankEntry('2026-12-01', ctx('l1')) },
      {
        ...blankEntry('2026-12-02', ctx('l1')),
        startTime: '09:00',
        endTime: '12:00',
        breakMinutes: '60',
      },
      { ...blankEntry('2026-12-03', ctx('l1')), leave: 'half_paid_leave' as const },
    ]
    const { rows: merged, count } = mergeReadRows(
      rows,
      [
        { date: '2026-12-01', startTime: '9:00', endTime: '18:00' },
        {
          date: '2026-12-02',
          startTime: '13:00',
          endTime: '17:30',
          breakMinutes: 0,
          category: 'training',
        },
        { date: '2026-11-30', startTime: '9:00', endTime: '18:00' },
        { date: '2026-12-03', startTime: '13:00', endTime: '18:00' },
        { date: '2026-12-04', startTime: '' },
      ],
      '2026-12',
      ctx('l1'),
    )
    expect(count).toBe(2)
    expect(
      merged.map((r) => [r.date, r.startTime, r.endTime, r.breakMinutes, r.category, r.leave]),
    ).toEqual([
      ['2026-12-01', '09:00', '18:00', '60', 'order', ''],
      ['2026-12-02', '09:00', '12:00', '60', 'order', ''],
      ['2026-12-03', '13:00', '18:00', '0', 'order', 'half_paid_leave'],
    ])
    // 担当が 1 つなら受注明細を自動で選ぶ、複数なら選んでもらう
    expect(merged[0].orderLineId).toBe('l1')
    expect(blankEntry('2026-12-01', ctx('l1', 'l2')).orderLineId).toBe('')
    // 休日（土日・会社カレンダー）は作業区分・休憩を入れない
    expect(blankEntry('2026-12-05', ctx('l1'))).toMatchObject({ category: '', breakMinutes: '' })
    expect(blankEntry('2026-12-29', ctx('l1'))).toMatchObject({ category: '', orderLineId: '' })
  })

  it('シフト表は 3 行まで、休憩時間帯は 2 枠で空の枠は保存しない；残業は標準作業時間の外から休憩時間帯を除く', () => {
    const shift = (breaks: { start: string; end: string }[], name = '') => ({
      name,
      start: '09:00',
      end: '18:00',
      breaks,
    })
    const parse = (shifts: ReturnType<typeof shift>[]) =>
      workMonthFormSchema.safeParse({ entries: [], shifts })
    const ok = parse([
      shift([
        { start: '12:00', end: '13:00' },
        { start: '', end: '' },
      ]),
      shift([], ' 遅番 '),
    ])
    expect(ok.data?.shifts).toEqual([
      { name: null, start: '09:00', end: '18:00', breaks: [{ start: '12:00', end: '13:00' }] },
      { name: '遅番', start: '09:00', end: '18:00', breaks: [] },
    ])
    expect(
      parse([
        shift([
          { start: '12:00', end: '13:00' },
          { start: '18:00', end: '' },
        ]),
      ]).error?.issues.map((i) => i.path.join('.')),
    ).toEqual(['shifts.0.breaks.1.end'])
    expect(
      parse([
        shift([
          { start: '12:00', end: '13:00' },
          { start: '12:30', end: '13:30' },
        ]),
      ]).error?.issues.map((i) => i.path.join('.')),
    ).toEqual(['shifts.0.breaks.1.start'])
    expect(
      parse([{ ...shift([]), start: '18:00', end: '09:00' }]).error?.issues.map((i) =>
        i.path.join('.'),
      ),
    ).toEqual(['shifts.0.end'])
    expect(parse([shift([]), shift([]), shift([]), shift([])]).success).toBe(false)
    const standard = { start: '09:00', end: '18:00' }
    const lunchAndEvening = [
      { start: '12:00', end: '13:00' },
      { start: '18:00', end: '18:30' },
    ]
    // 9:00〜20:00、休憩 90 分 → 標準外 2 時間 − 18:00〜18:30 = 1.5 時間
    expect(overtimeMinutesOf('09:00', '20:00', 570, standard, lunchAndEvening)).toBe(90)
    expect(overtimeMinutesOf('09:00', '18:00', 480, standard, lunchAndEvening)).toBe(0)
    expect(overtimeMinutesOf('07:00', '09:00', 120, standard, [])).toBe(120)
  })

  it('入力中の合計：勤務日数・休日出勤日数・勤務時間（休日を含む）・残業、休暇と空行は数えない', () => {
    const shifts = [
      { start: '09:00', end: '18:00', breaks: [{ start: '12:00', end: '13:00' }] },
      // 遅番 13:00〜22:00
      { start: '13:00', end: '22:00', breaks: [{ start: '17:00', end: '18:00' }] },
    ]
    const totals = liveTotals(
      [
        entry({ date: '2026-12-01', endTime: '21:00', breakMinutes: 60 }),
        entry({
          date: '2026-12-02',
          leave: 'paid_leave',
          category: '',
          startTime: '',
          endTime: '',
          breakMinutes: '',
        }),
        entry({ date: '2026-12-03', startTime: '', endTime: '' }),
        entry({ date: '2026-12-05', startTime: '10:00', endTime: '14:00', breakMinutes: 0 }),
        // 遅番の日：13:00〜23:00 は 22:00 以降の 1 時間だけ残業
        entry({ date: '2026-12-04', startTime: '13:00', endTime: '23:00', shift: '1' }),
      ],
      shifts,
      new Set(),
    )
    // 12/1：11 時間（残業 3）、12/4：9 時間（残業 1）、12/5（土）：4 時間は休日出勤
    expect(totals).toEqual({ workDays: 2, holidayDays: 1, work: 24 * 60, overtime: 4 * 60 })
  })

  it('空行（時刻・作業内容なし）は検査せず保存しない；保存する行の位置で后台のエラーを対応させる', () => {
    const blank = entry({ date: '2026-12-02', startTime: '', endTime: '', orderLineId: '' })
    expect(workEntrySchema.safeParse(blank).success).toBe(true)
    // 時刻の片方だけ・作業内容だけの行は検査する
    expect(workEntrySchema.safeParse({ ...blank, startTime: '09:00' }).success).toBe(false)
    expect(workEntrySchema.safeParse({ ...blank, note: '会議' }).success).toBe(false)
    const rows = [blank, entry(), blank, entry({ date: '2026-12-03' })]
    const values = workMonthFormSchema.parse({ version: null, entries: rows, files: [] })
    expect(values.entries.map((e) => e.date)).toEqual(['2026-12-01', '2026-12-03'])
    expect(values.files).toEqual([])
    expect(savedEntryTargets(rows)).toEqual([
      { row: 1, leave: false },
      { row: 3, leave: false },
    ])
  })

  it('1 日 1 行：休暇と作業を別の明細にして保存（半休の日は作業も）、時刻は 15 分単位の HH:mm', () => {
    const rows = [
      entry({ date: '2026-12-01', leave: 'paid_leave', category: '', startTime: '', endTime: '' }),
      entry({ date: '2026-12-02', leave: 'half_paid_leave', startTime: '13:00', breakMinutes: 0 }),
      entry({
        date: '2026-12-03',
        leave: 'half_paid_leave',
        startTime: '',
        endTime: '',
        note: '通院',
      }),
      entry({ date: '2026-12-04' }),
    ]
    const values = workMonthFormSchema.parse({ entries: rows })
    expect(values.entries.map((e) => [e.date, e.category, e.note])).toEqual([
      ['2026-12-01', 'paid_leave', null],
      ['2026-12-02', 'half_paid_leave', null],
      ['2026-12-02', 'order', null],
      ['2026-12-03', 'half_paid_leave', '通院'],
      ['2026-12-04', 'order', null],
    ])
    expect(savedEntryTargets(rows)).toEqual([
      { row: 0, leave: true },
      { row: 1, leave: true },
      { row: 1, leave: false },
      { row: 2, leave: true },
      { row: 3, leave: false },
    ])
    expect(
      workEntrySchema.safeParse(entry({ startTime: '09:10' })).error?.issues.map((i) => i.path[0]),
    ).toEqual(['startTime'])
  })

  it('時刻の直接入力：9 → 09:00、930 → 09:30、全角・「時」も可、↑↓ で 15 分ずつ', () => {
    expect(['9', '930', '0930', '9:30', '９：３０', '18時', '1815', ''].map(parseTime)).toEqual([
      '09:00',
      '09:30',
      '09:30',
      '09:30',
      '09:30',
      '18:00',
      '18:15',
      null,
    ])
    expect(parseTime('2400')).toBeNull()
    expect(parseTime('abc')).toBeNull()
    expect(stepTime('09:00', 1)).toBe('09:15')
    expect(stepTime('09:10', -1)).toBe('09:00')
    expect(stepTime('', 1)).toBe('09:00')
    expect(stepTime('23:45', 1)).toBe('23:45')
  })

  it('自分の作業表：承認済みの月は変更できず、合計時間・日数は後台で計算', async () => {
    loginAs('viewer')
    const m = await worktimeApi.mine('2026-11')
    expect(m).toMatchObject({
      employeeCode: 'E0005',
      status: 'approved',
      totalHours: '143.00',
      regularHours: '141.00',
      overtimeHours: '2.00',
      holidayHours: '0.00',
      leaveDays: '1.5',
      days: 18,
      editable: false,
      reopenable: false,
      approvedByName: '鈴木 一郎',
    })
    expect(m.entries[0]).toMatchObject({ orderNumber: expect.any(String), item: 'SE（開発支援）' })
    const error = await fails(
      worktimeApi.save(m.employeeId, '2026-11', { version: m.version, entries: [] }),
    )
    expect(error.status).toBe(409)
  })

  it('入力の検査：対象月外・作業は一日 1 行・担当していない明細は該当行の項目に表示', async () => {
    loginAs('bp')
    const save = (entries: WorkEntryInput[]) =>
      worktimeApi.save(BP, '2026-12', {
        version: null,
        entries: workMonthFormSchema.parse({ entries }).entries,
      })
    expect((await fails(save([entry({ date: '2026-11-30' })]))).fieldErrors).toHaveProperty([
      'entries[0].date',
    ])
    expect(
      (
        await fails(
          save([entry({ endTime: '12:00', breakMinutes: 0 }), entry({ startTime: '13:00' })]),
        )
      ).fieldErrors,
    ).toHaveProperty(['entries[1].date'])
    expect((await fails(save([entry({ orderLineId: 'ol-1' })]))).fieldErrors).toHaveProperty([
      'entries[0].orderLineId',
    ])
    const saved = await save([
      entry(),
      entry({
        date: '2026-12-02',
        category: 'training',
        orderLineId: null,
        startTime: '18:00',
        endTime: '19:30',
        breakMinutes: 0,
      }),
    ])
    expect(saved).toMatchObject({ status: 'open', totalHours: '9.50', days: 2, editable: true })
  })

  it('提出 → 差し戻し → 再提出 → 承認 → 承認者が差し戻すと本人に通知', async () => {
    loginAs('bp')
    const saved = await worktimeApi.save(BP, '2026-12', {
      version: null,
      entries: [parse({})],
    })
    const request = await worktimeApi.submit(BP, '2026-12', saved.version)
    expect(request.summary).toBe('B0001 山本 直樹 2026-12 8h')
    expect((await worktimeApi.mine('2026-12')).status).toBe('pending')
    // 承認中は入力できない
    expect(
      (await fails(worktimeApi.save(BP, '2026-12', { version: saved.version, entries: [] })))
        .status,
    ).toBe(409)

    // 部長：一覧で承認中と分かり、差し戻す
    loginAs('bucho')
    const list = await worktimeApi.list({ month: '2026-12', status: 'pending' })
    expect(list.list.map((r) => r.employeeCode)).toEqual(['B0001'])
    let detail = await approvalsApi.detail(request.id)
    await approvalsApi.act(request.id, 'return', {
      version: detail.request.version,
      comment: '休憩を確認してください',
    })

    // 本人：修正して再提出
    loginAs('bp')
    const returned = await worktimeApi.mine('2026-12')
    expect(returned).toMatchObject({ status: 'returned', editable: true })
    const fixed = await worktimeApi.save(BP, '2026-12', {
      version: returned.version,
      entries: [parse({ breakMinutes: 45 })],
    })
    await worktimeApi.resubmit(returned.approval!.id, returned.approval!.version)

    loginAs('bucho')
    detail = await approvalsApi.detail(request.id)
    await approvalsApi.act(request.id, 'approve', { version: detail.request.version })
    const approved = await worktimeApi.ofEmployee(BP, '2026-12')
    expect(approved).toMatchObject({
      status: 'approved',
      totalHours: '8.25',
      reopenable: true,
      approvedByName: '鈴木 一郎',
    })
    expect(approved.version).toBe(fixed.version + 1)

    const reopened = await worktimeApi.reopen(approved.id!, {
      version: approved.version,
      reason: '日付の誤り',
    })
    expect(reopened).toMatchObject({ status: 'open', reopenable: false })

    loginAs('bp')
    const { list: notices } = await notificationsApi.list({})
    expect(notices[0]).toMatchObject({
      type: 'worktime.reopened',
      link: '/worktime?month=2026-12',
    })
  })

  it('権限：一覧は worktime:view、他人の作業表の入力は worktime:edit（代理入力）', async () => {
    loginAs('member')
    expect((await fails(worktimeApi.list({ month: '2026-11' }))).status).toBe(403)
    expect((await fails(worktimeApi.ofEmployee(BP, '2026-11'))).status).toBe(403)

    // 経理：閲覧のみ
    loginAs('keiri')
    const list = await worktimeApi.list({ month: '2026-11', keyword: 'B0001' })
    expect(list.list[0]).toMatchObject({ status: 'open', totalHours: '72.00', days: 9 })
    const m = await worktimeApi.ofEmployee(BP, '2026-11')
    expect(m.editable).toBe(false)
    expect(
      (await fails(worktimeApi.save(BP, '2026-11', { version: m.version, entries: [] }))).status,
    ).toBe(403)
  })

  /** 本人が 12 月の 2 日分（8 時間 × 2）を入力して提出し、部長が承認する */
  async function approveDecember(username: string, employeeId: string, line: string) {
    loginAs(username)
    const entries = ['2026-12-01', '2026-12-02'].map((date) => parse({ date, orderLineId: line }))
    const saved = await worktimeApi.save(employeeId, '2026-12', { version: null, entries })
    const request = await worktimeApi.submit(employeeId, '2026-12', saved.version)
    loginAs('bucho')
    const detail = await approvalsApi.detail(request.id)
    await approvalsApi.act(request.id, 'approve', { version: detail.request.version })
  }

  it('作業実績：承認済みの時間を請求書・仕入の稼働時間に入れ、明細に承認済み時間を返す', async () => {
    // 11 月の請求書（作業時間より前に作った下書き）：SE は承認済み 168h、PG（山本）は未承認
    loginAs('keiri')
    const november = (await invoicesApi.list({ month: '2026-11' })).list[0]
    const invoice = await invoicesApi.detail(november.id)
    expect(invoice.lines[0]).toMatchObject({ workHours: null, approvedHours: '143' })
    expect(invoice.lines[1].approvedHours).toBeNull()

    await approveDecember('viewer', 'e-E0005', 'ol-1')
    await approveDecember('bp', BP, BP_LINE)
    loginAs('bucho')
    const [created] = await invoicesApi.generate('2026-12', [november.orderId!])
    expect(created.lines[0]).toMatchObject({ workHours: '16', approvedHours: '16' })
    expect(created.lines[1]).toMatchObject({ workHours: '16', approvedHours: '16' })

    const pg = (await purchaseOrdersApi.list({ keyword: '基幹システム保守' })).list[0]
    const bill = await supplierBillsApi.generate(pg.id, '2026-12')
    expect(bill.lines[0]).toMatchObject({ workHours: '16', approvedHours: '16' })

    // 受注の作業実績：月 × 明細 × 要員（承認済みかどうか）
    const rows = await worktimeApi.orderActuals(november.orderId!)
    expect(rows.map((r) => `${r.month} ${r.employeeCode} ${r.approved} ${r.hours}`)).toEqual([
      '2026-12 B0001 true 16.00',
      '2026-12 E0005 true 16.00',
      '2026-11 B0001 false 72.00',
      '2026-11 E0005 true 143.00',
    ])
    loginAs('member')
    expect((await fails(worktimeApi.orderActuals(november.orderId!))).status).toBe(403)
  })

  it('稼働率（受注作業 ÷ 合計）と作業報告書 PDF', async () => {
    loginAs('bucho')
    const [row] = (await worktimeApi.list({ month: '2026-11', keyword: 'E0005' })).list
    expect(row).toMatchObject({ orderHours: '143.00', utilization: '100.0' })
    const empty = (await worktimeApi.list({ month: '2026-11', keyword: 'E0001' })).list[0]
    expect(empty).toMatchObject({ orderHours: '0.00', utilization: null })

    // 社内作業を足すと稼働率が下がる（8 ÷ 9.5 = 84.2%）
    loginAs('bp')
    const saved = await worktimeApi.save(BP, '2026-12', {
      version: null,
      entries: [
        parse({}),
        parse({
          date: '2026-12-02',
          category: 'training',
          orderLineId: null,
          startTime: '18:00',
          endTime: '19:30',
          breakMinutes: 0,
        }),
      ],
    })
    expect(saved).toMatchObject({ orderHours: '8.00', utilization: '84.2' })

    // 作業報告書：顧客宛て・社内用、存在しない受注明細は 400、他人の作業表は 403
    const blob = await worktimeApi.report(saved.id!, BP_LINE)
    expect(blob.type).toBe('application/pdf')
    await worktimeApi.report(saved.id!)
    expect((await fails(worktimeApi.report(saved.id!, 'ol-x'))).status).toBe(400)
    loginAs('member')
    expect((await fails(worktimeApi.report(saved.id!))).status).toBe(403)
  })

  it('未提出者への通知：未提出・差し戻しだけ、操作者本人を除く、権限が必要', async () => {
    loginAs('member')
    expect((await fails(worktimeApi.remind({ month: '2026-11' }))).status).toBe(403)

    // 11 月：田中（承認済み）と操作者（経理）以外のアカウントのある社員
    loginAs('keiri')
    const { count } = await worktimeApi.remind({ month: '2026-11' })
    expect(count).toBeGreaterThan(0)
    expect((await worktimeApi.remind({ month: '2026-11', employeeIds: [BP] })).count).toBe(1)
    expect((await worktimeApi.remind({ month: '2026-11', employeeIds: ['e-E0005'] })).count).toBe(0)
    expect((await fails(worktimeApi.remind({ month: '' }))).status).toBe(400)

    loginAs('bp')
    const { list: notices } = await notificationsApi.list({})
    expect(notices[0]).toMatchObject({
      type: 'worktime.unsubmitted',
      link: '/worktime?month=2026-11',
    })
  })

  it('残業・休日出勤：標準作業時間の外は残業、休日（土日・会社カレンダー）は全部休日出勤', async () => {
    loginAs('viewer')
    const me = 'e-E0005'
    const saved = await worktimeApi.save(me, '2026-12', {
      version: null,
      shifts: [
        {
          start: '09:00',
          end: '18:00',
          breaks: [
            { start: '12:00', end: '13:00' },
            { start: '18:00', end: '18:30' },
          ],
        },
        { name: '遅番', start: '13:00', end: '22:00', breaks: [] },
      ],
      entries: workMonthFormSchema.parse({
        entries: [
          entry({ orderLineId: 'ol-1', endTime: '20:00', breakMinutes: 90 }),
          entry({ date: '2026-12-05', orderLineId: 'ol-1', endTime: '13:00', breakMinutes: 0 }),
          entry({ date: '2026-12-29', orderLineId: 'ol-1', endTime: '12:00', breakMinutes: 0 }),
          // 遅番：13:00〜23:00（休憩なし）は 22:00 以降の 1 時間が残業
          entry({
            date: '2026-12-02',
            orderLineId: 'ol-1',
            startTime: '13:00',
            endTime: '23:00',
            breakMinutes: 0,
            shift: '1',
          }),
        ],
      }).entries,
    })
    expect(saved).toMatchObject({
      totalHours: '26.50',
      overtimeHours: '2.50',
      holidayHours: '7.00',
      regularHours: '17.00',
    })
    expect(saved.entries.find((e) => e.date === '2026-12-02')?.shift).toBe(1)
    expect(saved.holidays.map((h) => h.date)).toContain('2026-12-29')
    // 標準作業時間は翌月に引き継ぐ
    const next = await worktimeApi.mine('2027-01')
    expect(next.shifts).toHaveLength(2)
    expect(next.shifts[0].breaks).toHaveLength(2)
    expect(
      (
        await fails(
          worktimeApi.save(me, '2026-12', {
            version: saved.version,
            shifts: [{ start: '18:00', end: '09:00' }],
            entries: [],
          }),
        )
      ).fieldErrors,
    ).toHaveProperty(['shifts[0].end'])
    // 存在しないシフト
    expect(
      (
        await fails(
          worktimeApi.save(me, '2026-12', {
            version: saved.version,
            shifts: [{ start: '09:00', end: '18:00' }],
            entries: [{ ...saved.entries[0], shift: 1 }],
          }),
        )
      ).fieldErrors,
    ).toHaveProperty(['entries[0].shift'])
  })

  it('休暇：年休・半休は承認後に残日数から引く、休日・BP は不可、終日の休暇と作業は同じ日に入れられない', async () => {
    loginAs('viewer')
    const me = 'e-E0005'
    const before = (await worktimeApi.mine('2026-12')).paidLeave!
    const leave = (date: string, kind: WorkEntryInput['leave']) =>
      entry({
        date,
        leave: kind,
        category: '',
        orderLineId: null,
        startTime: '',
        endTime: '',
        breakMinutes: '',
      })
    const save = (entries: WorkEntryInput[]) =>
      worktimeApi.save(me, '2026-12', {
        version: null,
        entries: workMonthFormSchema.parse({ entries }).entries,
      })
    expect((await fails(save([leave('2026-12-05', 'paid_leave')]))).fieldErrors).toHaveProperty([
      'entries[0].category',
    ])
    expect(
      (
        await fails(
          worktimeApi.save(me, '2026-12', {
            version: null,
            entries: [
              ...workMonthFormSchema.parse({ entries: [leave('2026-12-01', 'paid_leave')] })
                .entries,
              ...workMonthFormSchema.parse({ entries: [entry({ orderLineId: 'ol-1' })] }).entries,
            ],
          }),
        )
      ).fieldErrors,
    ).toHaveProperty(['entries[1].category'])
    // 作業は一日 1 行
    expect(
      (
        await fails(
          worktimeApi.save(me, '2026-12', {
            version: null,
            entries: workMonthFormSchema.parse({
              entries: [
                entry({ orderLineId: 'ol-1', endTime: '12:00', breakMinutes: 0 }),
                entry({ orderLineId: 'ol-1', startTime: '13:00', breakMinutes: 0 }),
              ],
            }).entries,
          }),
        )
      ).fieldErrors,
    ).toHaveProperty(['entries[1].date'])
    const saved = await save([
      leave('2026-12-01', 'paid_leave'),
      entry({
        date: '2026-12-02',
        leave: 'half_paid_leave',
        orderLineId: 'ol-1',
        startTime: '13:00',
        breakMinutes: 0,
      }),
    ])
    expect(saved).toMatchObject({ leaveDays: '1.5', totalHours: '5.00', days: 1 })
    expect(saved.paidLeave!.pending).toBe((Number(before.pending) + 1.5).toFixed(1))
    expect(saved.paidLeave!.remaining).toBe(before.remaining)

    const request = await worktimeApi.submit(me, '2026-12', saved.version)
    loginAs('bucho')
    const detail = await approvalsApi.detail(request.id)
    await approvalsApi.act(request.id, 'approve', { version: detail.request.version })
    loginAs('viewer')
    const approved = await leaveApi.detail(me)
    expect(approved.balance.remaining).toBe((Number(before.remaining) - 1.5).toFixed(1))

    // BP は休暇を入力できない
    loginAs('bp')
    expect(
      (
        await fails(
          worktimeApi.save(BP, '2026-12', {
            version: null,
            entries: workMonthFormSchema.parse({ entries: [leave('2026-12-01', 'paid_leave')] })
              .entries,
          }),
        )
      ).fieldErrors,
    ).toHaveProperty(['entries[0].category'])
    expect((await worktimeApi.mine('2026-12')).leaveAllowed).toBe(false)
  })

  it('年休の付与：入社日から自動付与、人事が追加・調整、自動付与は削除できない', async () => {
    loginAs('member')
    expect((await fails(leaveApi.list({}))).status).toBe(403)
    loginAs('hr')
    const { list } = await leaveApi.list({ keyword: 'E0005' })
    expect(list[0].employeeCode).toBe('E0005')
    const detail = await leaveApi.detail('e-E0005')
    expect(detail.grants.every((g) => g.kind === 'auto')).toBe(true)
    const auto = detail.grants[0]
    expect((await fails(leaveApi.deleteGrant(auto.id, auto.version))).status).toBe(409)
    const added = await leaveApi.addGrant('e-E0005', {
      grantDate: '2026-12-01',
      days: '3',
      note: '特別付与',
    })
    expect(Number(added.balance.granted)).toBe(Number(detail.balance.granted) + 3)
    expect(
      (await fails(leaveApi.addGrant('e-E0005', { grantDate: '2026-12-01', days: '1.3' })))
        .fieldErrors,
    ).toHaveProperty(['days'])
    const manual = added.grants.find((g) => g.kind === 'manual')!
    const removed = await leaveApi.deleteGrant(manual.id, manual.version)
    expect(removed.balance.granted).toBe(detail.balance.granted)
    // BP は対象外
    expect((await leaveApi.detail(BP)).eligible).toBe(false)
  })
})

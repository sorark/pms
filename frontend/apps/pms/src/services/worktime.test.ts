import { useAuthStore, type ApiError } from '@sorark/raku/core'
import { approvalsApi, notificationsApi } from '@sorark/raku/system'
import { worktimeApi } from '@/services/worktime'
import { workEntrySchema, type WorkEntryInput } from '@/types/worktime'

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
  ...patch,
})
const parse = (patch: Partial<WorkEntryInput>) => workEntrySchema.parse(entry(patch))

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
    expect(errors({ category: 'training', orderLineId: null })).toEqual([])
    expect(errors({ endTime: '09:00' })).toEqual(['endTime'])
    expect(errors({ breakMinutes: 540 })).toEqual(['breakMinutes'])
    // 受注以外は受注明細を送らない
    expect(parse({ category: 'standby' }).orderLineId).toBeNull()
  })

  it('自分の作業表：承認済みの月は変更できず、合計時間・日数は後台で計算', async () => {
    loginAs('viewer')
    const m = await worktimeApi.mine('2026-11')
    expect(m).toMatchObject({
      employeeCode: 'E0005',
      status: 'approved',
      totalHours: '168.00',
      days: 21,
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

  it('入力の検査：対象月外・重なり・担当していない明細は該当行の項目に表示', async () => {
    loginAs('bp')
    const save = (entries: WorkEntryInput[]) =>
      worktimeApi.save(BP, '2026-12', {
        version: null,
        entries: entries.map((e) => workEntrySchema.parse(e)),
      })
    expect((await fails(save([entry({ date: '2026-11-30' })]))).fieldErrors).toHaveProperty([
      'entries[0].date',
    ])
    expect(
      (
        await fails(
          save([entry({ endTime: '12:00', breakMinutes: 0 }), entry({ startTime: '11:00' })]),
        )
      ).fieldErrors,
    ).toHaveProperty(['entries[1].startTime'])
    expect((await fails(save([entry({ orderLineId: 'ol-1' })]))).fieldErrors).toHaveProperty([
      'entries[0].orderLineId',
    ])
    const saved = await save([
      entry(),
      entry({
        category: 'training',
        orderLineId: null,
        startTime: '18:00',
        endTime: '19:30',
        breakMinutes: 0,
      }),
    ])
    expect(saved).toMatchObject({ status: 'open', totalHours: '9.50', days: 1, editable: true })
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
    expect(list.list[0]).toMatchObject({ status: 'open', totalHours: '80.00', days: 10 })
    const m = await worktimeApi.ofEmployee(BP, '2026-11')
    expect(m.editable).toBe(false)
    expect(
      (await fails(worktimeApi.save(BP, '2026-11', { version: m.version, entries: [] }))).status,
    ).toBe(403)
  })
})

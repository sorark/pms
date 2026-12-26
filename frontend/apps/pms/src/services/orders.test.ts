import { useAuthStore, type ApiError } from '@sorark/raku/core'
import { approvalsApi } from '@sorark/raku/system'
import {
  emptyFormValues,
  newLine,
  nextPeriod,
  renewalFormValues,
  toFormValues,
} from '@/components/order/form-values'
import { partnersApi } from '@/services/partners'
import { ordersApi } from '@/services/orders'
import { orderFormSchema, type OrderFormInput, type OrderLineInput } from '@/types/order'

/** mock 的 token 为 mock-token-<用户 ID>，权限由 mock 按角色（权限规则）计算 */
function loginAs(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    roles: [],
    permissions: [],
  })
}

const line = (patch: Partial<OrderLineInput> = {}): OrderLineInput => ({
  ...newLine(),
  item: 'SE',
  unitPrice: '800000',
  quantity: '6',
  ...patch,
})

/** 受注（さくらシステムズ・第一開発部・鈴木、見込み。受注にするのは承認）。lines は明細 */
const input = (patch: Partial<OrderFormInput> = {}): OrderFormInput => ({
  ...emptyFormValues({ projectId: 'pj-1', partnerId: 'pt-1' }),
  title: 'テスト案件',
  status: 'prospect',
  orderDate: '2026-03-01',
  startDate: '2026-04-01',
  endDate: '2026-09-30',
  deptId: 'd-SS1',
  ownerId: 'e-E0003',
  lines: [line()],
  ...patch,
})

/** 校验失败时的 { path: message } */
function issues(values: OrderFormInput) {
  const result = orderFormSchema.safeParse(values)
  return result.success
    ? {}
    : Object.fromEntries(result.error.issues.map((i) => [i.path.join('.'), i.message]))
}

describe('受注フォーム', () => {
  it('空は null、人月以外の明細は精算なし、添付は ID で送る', () => {
    const v = orderFormSchema.parse(
      input({
        customerOrderNo: ' ',
        files: [
          {
            id: 'f-1',
            name: 'po.pdf',
            contentType: 'application/pdf',
            size: 1,
            createdAt: '2026-01-01T00:00:00Z',
          },
        ],
        lines: [line({ unit: 'lot', settlement: 'range', quantity: '１' })],
      }),
    )
    expect(v).toMatchObject({ customerOrderNo: null, currency: null, files: ['f-1'] })
    expect(v.lines[0]).toMatchObject({ settlement: 'none', quantity: '1', employeeId: null })
  })

  it('受注日・期間・明細期間・精算条件の検査は該当する項目・行に表示', () => {
    expect(issues(input({ status: 'ordered', orderDate: '' }))).toHaveProperty('orderDate')
    expect(issues(input({ orderDate: '' }))).toEqual({})
    expect(issues(input({ endDate: '2026-03-31' }))).toHaveProperty('endDate')
    expect(issues(input({ lines: [] }))).toHaveProperty('lines')
    expect(issues(input({ lines: [line(), line({ startDate: '2026-03-01' })] }))).toHaveProperty(
      'lines.1.startDate',
    )
    expect(
      issues(
        input({ lines: [line({ settlement: 'range', lowerHours: '180', upperHours: '140' })] }),
      ),
    ).toMatchObject({
      'lines.0.upperHours': expect.any(String),
      'lines.0.excessRate': expect.any(String),
      'lines.0.deductionRate': expect.any(String),
    })
    expect(issues(input({ lines: [line({ quantity: '0' })] }))).toHaveProperty('lines.0.quantity')
    expect(
      issues(input({ lines: [line({ lowerHours: 'x', settlement: 'range' })] })),
    ).toHaveProperty('lines.0.lowerHours')
  })
})

describe('受注 API（MSW）', () => {
  it('一般社員は参照のみ、事業部長は登録・編集・削除できる。金額は切り捨てて合計', async () => {
    loginAs('member')
    const page = await ordersApi.list({ pageSize: 10 })
    expect(page.total).toBe(7)
    // 既定は番号の降順
    expect(page.list[0].number).toBe('J2026-0006') // 2025 年の受注日の 1 件は J2025-0001
    expect((await ordersApi.list({ keyword: 'さくら' })).total).toBe(2)
    // 顧客コードでも探せる（与后台相同）
    expect((await ordersApi.list({ keyword: 't001' })).total).toBe(2)
    // 営業担当（氏名・コード）でも探せる（与后台相同；AI 筛选里担当者只能通过关键字指定）
    const byOwner = await ordersApi.list({ keyword: '木村' })
    expect(byOwner.total).toBe(2)
    expect(byOwner.list.every((o) => o.owner?.name === '木村 優子')).toBe(true)
    expect((await ordersApi.list({ status: 'prospect' })).list[0].title).toBe('データ分析基盤構築')
    expect((await ordersApi.list({ to: '2026-03-31' })).list.map((o) => o.title)).toEqual([
      '物流システム改修',
    ])
    await expect(ordersApi.create(orderFormSchema.parse(input()))).rejects.toMatchObject({
      status: 403,
    } satisfies Partial<ApiError>)

    loginAs('bucho')
    const created = await ordersApi.create(
      orderFormSchema.parse(
        input({ lines: [line(), line({ item: 'PG', unitPrice: '3333', quantity: '0.33' })] }),
      ),
    )
    expect(created.number).toMatch(/^J2026-0007$/)
    expect(created.lines[1].amount).toBe('1099')
    expect(created.amount).toBe('4801099')
    expect(created.partner?.name).toBe('株式会社さくらシステムズ')

    // 既存の明細は ID を引き継ぎ、コピーした行（id なし）は新しい ID
    const values = toFormValues(created)
    const copy = { ...values.lines[0], id: null }
    const updated = await ordersApi.update(
      created.id,
      orderFormSchema.parse({ ...values, lines: [values.lines[1], values.lines[0], copy] }),
    )
    expect(updated.lines.map((l) => l.id).slice(0, 2)).toEqual([
      created.lines[1].id,
      created.lines[0].id,
    ])
    expect(updated.lines[2].id).not.toBe(created.lines[0].id)
    expect(updated.version).toBe(1)

    // 業務検査：顧客区分・明細の精算条件（单位が人月以外）はその項目に表示
    await expect(
      ordersApi.create(orderFormSchema.parse(input({ partnerId: 'pt-2' }))),
    ).rejects.toMatchObject({ status: 400, fieldErrors: { partnerId: expect.any(String) } })

    await ordersApi.remove(updated.id, updated.version)
    await expect(ordersApi.detail(updated.id)).rejects.toMatchObject({ status: 404 })
  })

  it('契約更新の期間：月単位なら同じ月数の月末まで、それ以外は同じ日数', () => {
    expect(nextPeriod('2026-04-01', '2026-06-30')).toEqual({
      startDate: '2026-07-01',
      endDate: '2026-09-30',
    })
    expect(nextPeriod('2026-11-01', '2027-01-31')).toEqual({
      startDate: '2027-02-01',
      endDate: '2027-04-30',
    })
    expect(nextPeriod('2026-04-15', '2026-05-14')).toEqual({
      startDate: '2026-05-15',
      endDate: '2026-06-13',
    })
  })

  it('契約更新：前の受注をコピーし、期間の途中で終わった明細は引き継がず、新規として保存する', async () => {
    loginAs('bucho')
    const prev = await ordersApi.create(
      orderFormSchema.parse(
        input({
          startDate: '2026-04-01',
          endDate: '2026-06-30',
          customerOrderNo: 'PO-123',
          lines: [
            line({ item: '継続', startDate: '2026-04-01', endDate: '2026-06-30' }),
            line({ item: '途中退場', startDate: '2026-04-01', endDate: '2026-05-31' }),
            line({ item: '期間なし' }),
          ],
        }),
      ),
    )
    const values = renewalFormValues(prev)
    expect(values).toMatchObject({
      projectId: prev.projectId,
      partnerId: prev.partnerId,
      title: prev.title,
      status: 'prospect',
      orderDate: '',
      startDate: '2026-07-01',
      endDate: '2026-09-30',
      customerOrderNo: '',
      files: [],
      version: undefined,
    })
    expect(values.lines.map((l) => [l.item, l.startDate, l.endDate, 'id' in l])).toEqual([
      ['継続', '2026-07-01', '2026-09-30', false],
      ['期間なし', '', '', false],
    ])
    const next = await ordersApi.create(orderFormSchema.parse(values))
    expect(next.number).not.toBe(prev.number)
    expect(next).toMatchObject({ projectId: prev.projectId, startDate: '2026-07-01' })
  })

  it('承認：見込みで登録して申請し、承認されると受注。受注後に金額を変えると見込みに戻る', async () => {
    loginAs('bucho')
    await expect(
      ordersApi.create(orderFormSchema.parse(input({ status: 'ordered' }))),
    ).rejects.toMatchObject({ status: 400 } satisfies Partial<ApiError>)
    const created = await ordersApi.create(orderFormSchema.parse(input({ orderDate: '' })))
    expect(created).toMatchObject({ status: 'prospect', approval: null })
    await expect(
      ordersApi.update(
        created.id,
        orderFormSchema.parse({
          ...toFormValues(created),
          status: 'ordered',
          orderDate: '2026-03-01',
        }),
      ),
    ).rejects.toMatchObject({ status: 400 } satisfies Partial<ApiError>)

    const request = await ordersApi.submit(created.id, created.version)
    expect((await ordersApi.detail(created.id)).approval).toMatchObject({ status: 'pending' })
    // 承認中は変更・削除できない
    await expect(
      ordersApi.update(created.id, orderFormSchema.parse(toFormValues(created))),
    ).rejects.toMatchObject({ status: 409 } satisfies Partial<ApiError>)
    await expect(ordersApi.remove(created.id, created.version)).rejects.toMatchObject({
      status: 409,
    } satisfies Partial<ApiError>)

    loginAs('admin')
    const detail = await approvalsApi.detail(request.id)
    await approvalsApi.act(request.id, 'approve', { version: detail.request.version })
    loginAs('bucho')
    const ordered = await ordersApi.detail(created.id)
    // 受注日が空なら承認日
    expect(ordered).toMatchObject({ status: 'ordered', approval: null })
    expect(ordered.orderDate).toBeTruthy()

    // 備考だけなら受注のまま、金額を変えると見込みに戻る
    const noted = await ordersApi.update(
      created.id,
      orderFormSchema.parse({ ...toFormValues(ordered), note: '注文書受領' }),
    )
    expect(noted.status).toBe('ordered')
    const values = toFormValues(noted)
    const changed = await ordersApi.update(
      created.id,
      orderFormSchema.parse({ ...values, lines: [{ ...values.lines[0], unitPrice: '850000' }] }),
    )
    expect(changed.status).toBe('prospect')
    expect(changed.orderDate).toBe(ordered.orderDate)
  })

  it('受注がある取引先は削除できず、顧客の区分も外せない', async () => {
    loginAs('bucho')
    const partner = await partnersApi.detail('pt-1')
    await expect(partnersApi.remove(partner.id, partner.version)).rejects.toMatchObject({
      status: 409,
    })
    await expect(
      partnersApi.update(partner.id, {
        name: partner.name,
        nameKana: partner.nameKana,
        customer: false,
        supplier: true,
        status: partner.status,
        version: partner.version,
      }),
    ).rejects.toMatchObject({ status: 409, fieldErrors: { customer: expect.any(String) } })
  })
})

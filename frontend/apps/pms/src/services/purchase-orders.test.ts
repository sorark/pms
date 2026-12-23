import { useAuthStore, type ApiError } from '@sorark/raku/core'
import {
  emptyPurchaseFormValues,
  newPurchaseLine,
  purchaseFromOrder,
  toPurchaseFormValues,
} from '@/components/purchase/form-values'
import { approvalsApi } from '@sorark/raku/system'
import { ordersApi } from '@/services/orders'
import { projectsApi } from '@/services/projects'
import { purchaseOrdersApi } from '@/services/purchase-orders'
import {
  paymentWarning,
  purchaseFormSchema,
  selectableStatuses,
  type PurchaseFormInput,
  type PurchaseLineInput,
} from '@/types/purchase'

function loginAs(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    roles: [],
    permissions: [],
  })
}

const line = (patch: Partial<PurchaseLineInput> = {}): PurchaseLineInput => ({
  ...newPurchaseLine(),
  item: 'PG',
  unitPrice: '600000',
  quantity: '6',
  ...patch,
})

/** 発注（テックパートナーズ・第一開発部・鈴木） */
const input = (patch: Partial<PurchaseFormInput> = {}): PurchaseFormInput => ({
  ...emptyPurchaseFormValues({ partnerId: 'pt-2' }),
  title: 'テスト発注',
  status: 'draft',
  startDate: '2026-04-01',
  endDate: '2026-09-30',
  deptId: 'd-SS1',
  ownerId: 'e-E0003',
  lines: [line()],
  ...patch,
})

function issues(values: PurchaseFormInput) {
  const result = purchaseFormSchema.safeParse(values)
  return result.success
    ? {}
    : Object.fromEntries(result.error.issues.map((i) => [i.path.join('.'), i.message]))
}

describe('発注フォーム', () => {
  it('支払条件・受注明細の検査は該当する項目・行に表示', () => {
    const errors = issues(
      input({ closingDay: '31', lines: [line({ salesLineId: 'ol-1', unit: 'hour' })] }),
    )
    expect(Object.keys(errors)).toEqual(['paymentMonth', 'lines.0.salesLineId'])
    // 人月以外は精算なしで送る
    const v = purchaseFormSchema.parse(
      input({ lines: [line({ unit: 'lot', settlement: 'range' })] }),
    )
    expect(v.lines[0].settlement).toBe('none')
    expect(v.salesOrderId).toBeNull()
  })
})

describe('支払条件の警告・選べる状態（与后台相同）', () => {
  it('締日から支払日まで 1 か月を超えると警告', () => {
    expect(paymentWarning(31, 1, 31)).toBeNull()
    expect(paymentWarning(20, 1, 20)).toBeNull()
    expect(paymentWarning(20, 1, 25)).toBe('over_60')
    expect(paymentWarning(31, 2, 10)).toBe('over_60')
    expect(paymentWarning(31, 1, null)).toBe('missing')
  })
  it('発注済みにするのは承認', () => {
    expect(selectableStatuses()).toEqual(['draft'])
    expect(selectableStatuses('draft')).toEqual(['draft', 'cancelled'])
    expect(selectableStatuses('ordered')).toContain('completed')
  })
})

describe('発注の承認（MSW）', () => {
  it('申請 → 承認で発注済み、注文書の内容を変えると下書きに戻る', async () => {
    loginAs('bucho')
    const created = await purchaseOrdersApi.create(purchaseFormSchema.parse(input()))
    // 支払条件は発注先から、宛先は指定なし
    expect(created).toMatchObject({ status: 'draft', closingDay: 31, paymentWarning: null })
    await expect(
      purchaseOrdersApi.create(purchaseFormSchema.parse(input({ status: 'ordered' }))),
    ).rejects.toMatchObject({ status: 400 })

    const request = await purchaseOrdersApi.submit(created.id, created.version)
    await expect(
      purchaseOrdersApi.update(created.id, purchaseFormSchema.parse(toPurchaseFormValues(created))),
    ).rejects.toMatchObject({ status: 409 })

    loginAs('admin')
    const detail = await approvalsApi.detail(request.id)
    await approvalsApi.act(request.id, 'approve', { version: detail.request.version })
    loginAs('bucho')
    const ordered = await purchaseOrdersApi.detail(created.id)
    expect(ordered).toMatchObject({ status: 'ordered', approval: null })
    expect(ordered.orderDate).toBeTruthy()

    // 備考だけなら発注済みのまま、金額を変えると下書きに戻る
    const noted = await purchaseOrdersApi.update(
      created.id,
      purchaseFormSchema.parse({ ...toPurchaseFormValues(ordered), note: '受領' }),
    )
    expect(noted.status).toBe('ordered')
    const edit = toPurchaseFormValues(noted)
    const changed = await purchaseOrdersApi.update(
      created.id,
      purchaseFormSchema.parse({ ...edit, lines: [{ ...edit.lines[0], unitPrice: '650000' }] }),
    )
    expect(changed).toMatchObject({ status: 'draft', orderDate: null })
  })

  it('過去の発注を後から登録：下書きに入れた発注日が承認後も残る（今日より後は不可）', async () => {
    loginAs('bucho')
    await expect(
      purchaseOrdersApi.create(purchaseFormSchema.parse(input({ orderDate: '2999-01-01' }))),
    ).rejects.toMatchObject({ status: 400, fieldErrors: { orderDate: expect.any(String) } })
    const created = await purchaseOrdersApi.create(
      purchaseFormSchema.parse(input({ orderDate: '2026-04-01' })),
    )
    expect(created.orderDate).toBe('2026-04-01')
    const request = await purchaseOrdersApi.submit(created.id, created.version)
    loginAs('admin')
    const detail = await approvalsApi.detail(request.id)
    await approvalsApi.act(request.id, 'approve', { version: detail.request.version })
    loginAs('bucho')
    expect(await purchaseOrdersApi.detail(created.id)).toMatchObject({
      status: 'ordered',
      orderDate: '2026-04-01',
    })
  })
})

describe('発注 API（MSW）', () => {
  it('受注から作成すると明細が対応し、粗利が計算される', async () => {
    loginAs('bucho')
    const page = await purchaseOrdersApi.list({})
    expect(page.total).toBe(3)
    expect(page.list[2].lines[0].margin).toBe('100000')
    expect(page.list[2].lines[0].marginRate).toBe('14.3')

    const order = (await ordersApi.list({ keyword: 'データ入力' })).list[0]
    const values = purchaseFromOrder(order)
    expect(values.lines[0].salesLineId).toBe(order.lines[0].id)
    expect(values.lines[0].unitPrice).toBe('')
    const created = await purchaseOrdersApi.create(
      purchaseFormSchema.parse({
        ...values,
        partnerId: 'pt-2',
        status: 'draft',
        lines: [{ ...values.lines[0], unitPrice: '4000' }],
      }),
    )
    expect(created.number).toMatch(/^H\d{4}-0004$/)
    expect(created.lines[0].margin).toBe('500')
    // 受注 4,320,000 − 発注（3,456,000 + 3,840,000）
    const margin = await purchaseOrdersApi.margin(order.id)
    expect(margin.purchaseAmount).toBe('7296000')
    expect(margin.grossProfit).toBe('-2976000')

    // 受注を外すと受注明細は選べない（与后台相同）
    const edit = toPurchaseFormValues(created)
    await expect(
      purchaseOrdersApi.update(
        created.id,
        purchaseFormSchema.parse({
          ...edit,
          salesOrderId: '',
          lines: [{ ...edit.lines[0], salesLineId: '' }],
        }),
      ),
    ).resolves.toMatchObject({ salesOrderId: null, version: 1 })

    // 顧客だけの取引先は発注先にできない
    await expect(
      purchaseOrdersApi.create(purchaseFormSchema.parse(input({ partnerId: 'pt-1' }))),
    ).rejects.toMatchObject({ status: 400 } satisfies Partial<ApiError>)

    // 発注がある受注は削除できない
    await expect(ordersApi.remove(order.id, order.version)).rejects.toMatchObject({ status: 409 })
  })

  it('一般社員は発注を参照できない', async () => {
    loginAs('member')
    await expect(purchaseOrdersApi.list({})).rejects.toMatchObject({ status: 403 })
  })
})

describe('発注とプロジェクト（MSW、与后台相同）', () => {
  it('受注があれば受注のプロジェクト、受注のない発注は社内プロジェクトにも付けられる', async () => {
    loginAs('bucho')
    const internal = (await projectsApi.list({ keyword: '工数管理' })).list[0]
    const order = (await ordersApi.list({ keyword: 'データ入力' })).list[0]

    // 受注を指定：プロジェクトは受注のもの、違うプロジェクトは 400
    await expect(
      purchaseOrdersApi.create(
        purchaseFormSchema.parse(input({ salesOrderId: order.id, projectId: internal.id })),
      ),
    ).rejects.toMatchObject({ fieldErrors: { projectId: expect.any(String) } })
    const withOrder = await purchaseOrdersApi.create(
      purchaseFormSchema.parse(input({ salesOrderId: order.id })),
    )
    expect(withOrder.projectId).toBe(order.projectId)

    // 受注なし：社内プロジェクトを指定でき、一覧はプロジェクトで絞り込める
    const created = await purchaseOrdersApi.create(
      purchaseFormSchema.parse(input({ projectId: internal.id })),
    )
    expect(created.project?.code).toBe(internal.number)
    const page = await purchaseOrdersApi.list({ projectId: internal.id })
    expect(page.list.map((p) => p.id)).toEqual([created.id])

    // 発注が付いているプロジェクトは削除できない
    await expect(projectsApi.remove(internal.id, internal.version)).rejects.toMatchObject({
      status: 409,
    })
  })
})

import { http, useAuthStore } from '@sorark/raku/core'
import { emptyFormValues, fromOrderLine, toFormValues } from '@/components/invoice/form-values'
import { companyApi } from '@/services/company'
import { invoicesApi } from '@/services/invoices'
import { ordersApi } from '@/services/orders'
import { companyFormSchema, companyFormValues } from '@/types/company'
import { invoiceFormSchema, type Invoice, type InvoiceFormInput } from '@/types/invoice'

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

const year = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', year: 'numeric' }).format(
  new Date(),
)

/** 申請の承認（框架の /approvals） */
const approve = (id: string, version: number) => http.post(`/approvals/${id}/approve`, { version })

/** 下書きの稼働時間を入れて保存 */
function withHours(i: Invoice, ...hours: string[]) {
  const v = toFormValues(i)
  v.lines = v.lines.map((l, n) => ({ ...l, workHours: hours[n] }))
  return invoicesApi.update(i.id, invoiceFormSchema.parse(v))
}

function issues(values: InvoiceFormInput) {
  const result = invoiceFormSchema.safeParse(values)
  return result.success
    ? {}
    : Object.fromEntries(result.error.issues.map((i) => [i.path.join('.'), i.message]))
}

describe('請求書フォーム', () => {
  it('支払期限は請求日以降、数量は 0 以上、空の支払期限は null（后台で計算）', () => {
    const base = { ...emptyFormValues('pt-1'), title: '保守', invoiceDate: '2026-10-31' }
    base.lines = [{ ...base.lines[0], item: '保守', unitPrice: '100000' }]
    expect(invoiceFormSchema.parse(base).dueDate).toBeNull()
    expect(issues({ ...base, dueDate: '2026-10-30' })).toEqual({
      dueDate: '支付期限不能早于请求日',
    })
    expect(Object.keys(issues({ ...base, lines: [{ ...base.lines[0], quantity: '-1' }] }))).toEqual(
      ['lines.0.quantity'],
    )
  })

  it('受注明細から：人月・式は数量 1、時間は 0（実績を入力）', async () => {
    loginAs('bucho')
    const orders = await ordersApi.list({ pageSize: 100 })
    const dispatch = orders.list.find((o) => o.title === 'データ入力支援（派遣）')!
    expect(fromOrderLine(dispatch.lines[0]).quantity).toBe('0')
    const v = emptyFormValues(dispatch.partnerId, dispatch)
    expect(v).toMatchObject({ orderId: dispatch.id, title: dispatch.title, currency: 'JPY' })
  })
})

describe('請求書', () => {
  it('演示数据：10 月分は確定（精算 +25,000 / −50,000、税 10% 切り捨て）、11 月分は下書き', async () => {
    loginAs('keiri')
    expect((await invoicesApi.list({ keyword: 'T001' })).total).toBe(2)
    expect((await invoicesApi.list({ keyword: 'T003' })).total).toBe(0)
    const { list } = await invoicesApi.list({})
    expect(list.map((i) => [i.billingMonth, i.status])).toEqual([
      ['2026-11', 'draft'],
      ['2026-10', 'issued'],
    ])
    const october = list[1]
    expect(october).toMatchObject({
      number: `S${year}-0001`,
      subtotal: '1475000',
      tax: '147500',
      total: '1622500',
      billTo: { name: '株式会社さくらシステムズ' },
    })
    expect(october.lines.map((l) => l.settlementAmount)).toEqual(['25000', '-50000'])
    expect(list[0].subtotal).toBe('1500000')
  })

  it('一般社員は参照できない', async () => {
    loginAs('member')
    await expect(invoicesApi.list({})).rejects.toMatchObject({ status: 403 })
  })

  it('PDF：確定は番号入り、下書きはプレビュー。一般社員は取得できない', async () => {
    loginAs('keiri')
    const { list } = await invoicesApi.list({})
    const text = async (id: string) => {
      const blob = await invoicesApi.pdf(id)
      expect(blob.type).toBe('application/pdf')
      return new TextDecoder().decode(await blob.arrayBuffer())
    }
    const issued = await text(list[1].id)
    expect(issued.startsWith('%PDF-')).toBe(true)
    expect(issued).toContain(`No. S${year}-0001`)
    expect(await text(list[0].id)).toContain('DRAFT')
    loginAs('member')
    await expect(invoicesApi.pdf(list[1].id)).rejects.toMatchObject({ status: 403 })
  })

  it('受注から作成 → 稼働時間を入力 → 確定（採番）→ 取消。同じ月の明細は二重に請求できない', async () => {
    loginAs('bucho')
    const candidates = await invoicesApi.candidates('2026-12')
    const sakura = candidates.find((c) => c.title === '基幹システム保守・開発支援')!
    expect(sakura).toMatchObject({ billableLines: 2, invoicedLines: 0 })
    const [draft] = await invoicesApi.generate('2026-12', [sakura.orderId])
    expect(draft).toMatchObject({ status: 'draft', number: null, invoiceDate: '2026-12-31' })
    expect(draft.lines.map((l) => l.quantity)).toEqual(['1', '1'])
    // 2 回目は作成されない
    expect(await invoicesApi.generate('2026-12', [sakura.orderId])).toEqual([])
    // 確定は申請 → 経理の承認。稼働時間が未入力なら申請できない
    await expect(invoicesApi.requestIssue(draft.id, draft.version)).rejects.toMatchObject({
      status: 400,
      message: expect.stringContaining('第 1 行'),
    })
    const saved = await withHours(draft, '160', '150')
    expect(saved.subtotal).toBe('1500000')
    const approval = await invoicesApi.requestIssue(saved.id, saved.version)
    expect(approval.status).toBe('pending')
    // 承認中は変更・削除できない
    expect((await invoicesApi.detail(saved.id)).approval).toEqual({
      id: approval.id,
      status: 'pending',
    })
    await expect(withHours(saved, '160', '160')).rejects.toMatchObject({ status: 409 })
    await expect(invoicesApi.remove(saved.id, saved.version)).rejects.toMatchObject({
      status: 409,
    })
    // 申請者（受注担当）は承認できない。経理が承認すると確定
    await expect(approve(approval.id, approval.version)).rejects.toMatchObject({ status: 403 })
    loginAs('keiri')
    await approve(approval.id, approval.version)
    const issued = await invoicesApi.detail(saved.id)
    expect(issued).toMatchObject({
      status: 'issued',
      number: `S${year}-0002`,
      issuedByName: '加藤 由美',
      approval: null,
    })
    // 確定後は変更・削除できない
    await expect(invoicesApi.remove(issued.id, issued.version)).rejects.toMatchObject({
      status: 409,
    })

    // 同じ受注明細・同じ月で手入力の請求書は作れない（項目の下に表示）
    const v = toFormValues(issued)
    await expect(
      invoicesApi.create(
        invoiceFormSchema.parse({
          ...v,
          lines: v.lines.map((l) => ({ ...l, id: null })),
          version: null,
        }),
      ),
    ).rejects.toMatchObject({
      status: 409,
      fieldErrors: { 'lines[0].orderLineId': expect.any(String) },
    })

    // 取消は理由が必須
    await expect(
      invoicesApi.cancel(issued.id, { version: issued.version, reason: ' ' }),
    ).rejects.toMatchObject({ status: 400, fieldErrors: { reason: expect.any(String) } })
    const cancelled = await invoicesApi.cancel(issued.id, {
      version: issued.version,
      reason: '金額誤り',
    })
    expect(cancelled).toMatchObject({ status: 'cancelled', cancelReason: '金額誤り' })
    expect(
      (await invoicesApi.candidates('2026-12')).find((c) => c.orderId === sakura.orderId),
    ).toMatchObject({ invoicedLines: 0 })

    // 受注の請求状況：確定 1 件（10 月分）
    const billing = await invoicesApi.orderBilling(sakura.orderId)
    expect(billing).toMatchObject({ issuedAmount: '1475000', over: false })
  })

  it('確定申請の差し戻し → 修正して再申請 → 承認。取下げると削除できる', async () => {
    loginAs('bucho')
    const { list } = await invoicesApi.list({ month: '2026-11' })
    const draft = await withHours(list[0], '160', '160')
    const approval = await invoicesApi.requestIssue(draft.id, draft.version)
    await expect(invoicesApi.requestIssue(draft.id, draft.version)).rejects.toMatchObject({
      status: 409,
    })

    loginAs('keiri')
    await http.post(`/approvals/${approval.id}/return`, {
      version: approval.version,
      comment: '時間を確認してください',
    })
    loginAs('bucho')
    expect((await invoicesApi.detail(draft.id)).approval?.status).toBe('returned')
    // 差し戻し中は修正できる（削除は取下げてから）
    const fixed = await withHours(draft, '160', '150')
    await expect(invoicesApi.remove(fixed.id, fixed.version)).rejects.toMatchObject({
      status: 409,
    })
    const resubmitted = await invoicesApi.resubmitIssue(approval.id, approval.version + 1)
    expect(resubmitted.status).toBe('pending')

    loginAs('keiri')
    await approve(approval.id, resubmitted.version)
    const issued = await invoicesApi.detail(draft.id)
    expect(issued.status).toBe('issued')
    expect(issued.lines[1].workHours).toBe('150')
  })

  it('請求書がある受注は削除できない', async () => {
    loginAs('bucho')
    const { list } = await invoicesApi.list({ status: 'draft' })
    const order = await ordersApi.detail(list[0].orderId!)
    await expect(ordersApi.remove(order.id, order.version)).rejects.toMatchObject({ status: 409 })
  })
})

/** テンプレート未設定（null）はフォームでは空欄 */
const noTemplate = { mailSubject: '', mailBody: '' }

describe('自社情報', () => {
  it('経理は変更でき、誰でも参照できる', async () => {
    loginAs('member')
    const company = await companyApi.get()
    expect(company.name).toBe('株式会社ソラーク')
    await expect(
      companyApi.save(
        companyFormSchema.parse({ ...companyFormValues(company), ...noTemplate, bankAccounts: [] }),
      ),
    ).rejects.toMatchObject({ status: 403 })

    loginAs('keiri')
    const saved = await companyApi.save(
      companyFormSchema.parse({
        ...companyFormValues(company),
        ...noTemplate,
        invoiceNumber: 't9999999999999',
        postalCode: '1000005',
        bankAccounts: [...company.bankAccounts],
      }),
    )
    expect(saved).toMatchObject({
      invoiceNumber: 'T9999999999999',
      postalCode: '100-0005',
      version: 1,
    })
  })
})

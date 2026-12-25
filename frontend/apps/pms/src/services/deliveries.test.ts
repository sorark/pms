import { useAuthStore } from '@sorark/raku/core'
import { companyApi } from '@/services/company'
import { invoiceDeliveriesApi } from '@/services/deliveries'
import { invoicesApi } from '@/services/invoices'
import { companyFormSchema, companyFormValues } from '@/types/company'
import { invoiceMailSchema } from '@/types/invoice-delivery'

function loginAs(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    roles: [],
    permissions: [],
  })
}

const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date())

async function invoices() {
  const { list } = await invoicesApi.list({})
  return { draft: list[0], issued: list[1] }
}

describe('請求書メールの入力', () => {
  it('宛先はカンマ・空白・改行区切り（重複は除く）、形式と件数を確認する', () => {
    const parse = (to: string, cc = '') =>
      invoiceMailSchema.safeParse({ to, cc, subject: 's', text: 't' })
    expect(parse('a@example.com, b@example.com\na@example.com').data?.to).toEqual([
      'a@example.com',
      'b@example.com',
    ])
    expect(parse('a@example.com').data?.cc).toEqual([])
    expect(parse('').error?.issues[0].path).toEqual(['to'])
    expect(parse('a@example.com bad').error?.issues[0].message).toContain('bad')
    const many = Array.from({ length: 11 }, (_, i) => `u${i}@example.com`).join(',')
    expect(parse('a@example.com', many).error?.issues[0].path).toEqual(['cc'])
  })
})

describe('請求書の送付', () => {
  it('初期値：宛先は先方担当者、CC は本人、件名・本文は既定の文面（自社情報で変更できる）', async () => {
    loginAs('keiri')
    const { issued } = await invoices()
    const draft = await invoiceDeliveriesApi.mailDraft(issued.id)
    expect(draft.to).toEqual(['ichiro.sakurai@sakura-systems.example.com'])
    expect(draft.cc).toEqual(['keiri@example.com'])
    expect(draft.subject).toMatch(/^【請求書送付】基幹システム保守・開発支援（S\d{4}-0001）$/)
    expect(draft.text).toContain('桜井 一郎 様')
    expect(draft.text).toContain('￥1,622,500')
    expect(draft.attachmentName).toMatch(/^請求書_S\d{4}-0001_株式会社さくらシステムズ\.pdf$/)
    // 既定の署名：送信する本人（部署・氏名・メール）と自社（住所・電話・ホームページ）
    expect(draft.text).toContain(
      '株式会社ソラーク\n財務経理部　加藤 由美\n〒100-0005　東京都千代田区丸の内 1-1-1 丸の内ビル 10F\n',
    )
    expect(draft.text).toContain(
      'TEL：03-1234-5678\nMail：keiri@example.com\nhttps://www.sorark.example\n',
    )
    expect(draft.text).not.toContain('{')

    const company = await companyApi.get()
    await companyApi.save(
      companyFormSchema.parse({
        ...companyFormValues(company),
        mailSubject: '{請求番号} のご請求',
        mailBody: '{取引先} 御中',
      }),
    )
    const custom = await invoiceDeliveriesApi.mailDraft(issued.id)
    expect(custom.subject).toMatch(/^S\d{4}-0001 のご請求$/)
    expect(custom.text).toBe('株式会社さくらシステムズ 御中')
  })

  it('メール送信（後台任务）と郵送の記録 → 一覧の送付日。下書きは送付できない', async () => {
    loginAs('keiri')
    const { draft, issued } = await invoices()
    expect(issued.deliveredOn).toBeNull()

    const job = await invoiceDeliveriesApi.sendMail(
      issued.id,
      invoiceMailSchema.parse({ to: 'a@example.com', cc: '', subject: '件名', text: '本文' }),
    )
    expect(job.status).toBe('queued')
    await invoiceDeliveriesApi.record(issued.id, {
      method: 'post',
      deliveredOn: '2026-11-01',
      note: '原本',
    })
    const list = await invoiceDeliveriesApi.list(issued.id)
    expect(list.map((d) => [d.method, d.deliveredOn])).toEqual([
      ['mail', today],
      ['post', '2026-11-01'],
    ])
    expect(list[0]).toMatchObject({ to: ['a@example.com'], mailStatus: 'queued' })
    expect((await invoices()).issued.deliveredOn).toBe(today)

    await expect(invoiceDeliveriesApi.mailDraft(draft.id)).rejects.toMatchObject({ status: 409 })
    await expect(
      invoiceDeliveriesApi.record(issued.id, { method: 'hand', deliveredOn: '2999-01-01' }),
    ).rejects.toMatchObject({ status: 400 })
  })

  it('事業部長は参照のみ（送付は経理）', async () => {
    loginAs('bucho')
    const { issued } = await invoices()
    await expect(invoiceDeliveriesApi.list(issued.id)).resolves.toEqual([])
    await expect(invoiceDeliveriesApi.mailDraft(issued.id)).rejects.toMatchObject({ status: 403 })
  })
})

import { delay, http, HttpResponse } from 'msw'
import { checkVersion, mockError, versionParam } from '@sorark/raku/mocks'
import { db, employeeStatus, ownerTexts, system } from '@/mocks/db'
import { bankNames } from '@/mocks/bank-handlers'
import { MESSAGES } from '@/mocks/messages'
import type { BankAccountFormValues, PartnerBankAccount } from '@/types/bank-account'
import {
  isCorporateNumber,
  type ContactFormValues,
  type Partner,
  type PartnerContact,
  type PartnerFormValues,
} from '@/types/partner'

const API = '*/api'
const newId = (prefix: string) => `${prefix}-new-${db.nextId++}`

/** 业务规则检查（与后台 PartnerService.validate 相同）。id 为空表示新建 */
function validate(request: Request, d: PartnerFormValues, id?: string) {
  if (!d.customer && !d.supplier) return mockError(request, MESSAGES.partnerTypeRequired, 400)
  const terms = ['closingDay', 'paymentMonth', 'paymentDay'] as const
  const missing = terms.filter((k) => d[k] == null)
  if (missing.length > 0 && missing.length < terms.length)
    return mockError(request, MESSAGES.paymentTermsIncomplete, 400, missing[0])
  if (d.corporateNumber) {
    if (!isCorporateNumber(d.corporateNumber))
      return mockError(request, MESSAGES.corporateNumberInvalid, 400, 'corporateNumber')
    if (db.partners.some((p) => p.corporateNumber === d.corporateNumber && p.id !== id))
      return mockError(request, MESSAGES.corporateNumberExists, 409, 'corporateNumber')
  }
  // 社員の所属会社になっている取引先は協力会社の区分を外せない
  if (id && !d.supplier && inUse(id))
    return mockError(request, MESSAGES.partnerSupplierInUse, 409, 'supplier')
  if (id && !d.supplier && db.purchases.some((p) => p.partnerId === id))
    return mockError(request, MESSAGES.partnerSupplierHasPurchases, 409, 'supplier')
  // 受注の顧客になっている取引先は顧客の区分を外せない
  if (id && !d.customer && hasOrders(id))
    return mockError(request, MESSAGES.partnerCustomerInUse, 409, 'customer')
  if (d.ownerId && !db.employees.some((e) => e.id === d.ownerId))
    return mockError(request, MESSAGES.employeeNotFound, 400, 'ownerId')
  return null
}

/** 社員の所属会社として参照されている */
const inUse = (partnerId: string) => db.employees.some((e) => e.partnerId === partnerId)

/** 受注の顧客として参照されている */
const hasOrders = (partnerId: string) => db.orders.some((o) => o.partnerId === partnerId)

/** 取引先の振込口座の変更を他の口座担当に通知（与后台 PartnerBankAccountService 相同） */
function notifyBankAccount(
  request: Request,
  partner: Partner,
  action: 'registered' | 'changed' | 'deleted',
) {
  const actor = system.currentUser(request)
  const name = actor?.name ?? ''
  const verb = {
    registered: { 'zh-CN': '登记', ja: '登録', en: 'registered' },
    changed: { 'zh-CN': '修改', ja: '変更', en: 'changed' },
    deleted: { 'zh-CN': '删除', ja: '削除', en: 'deleted' },
  }[action]
  const check = action === 'changed'
  system.notify(request, system.permissionRecipients('partner:bank', actor ? [actor.id] : []), {
    type: `partner.bankAccount.${action}`,
    title: {
      'zh-CN': `${name} ${verb['zh-CN']}了取引先「${partner.name}」的振込口座${check ? '。请确认是否为正当的变更' : ''}`,
      ja: `${name} さんが取引先「${partner.name}」の振込口座を${verb.ja}しました${check ? '。正当な変更か確認してください' : ''}`,
      en: `${name} ${verb.en} the bank account of ${partner.name}${check ? '. Check that the change is legitimate' : ''}`,
    },
    link: `/partners/${partner.id}`,
  })
}

/** 请求 → 保存的项目（自社担当の表示を付ける） */
function toPartner(d: PartnerFormValues) {
  const owner = d.ownerId ? db.employees.find((e) => e.id === d.ownerId) : undefined
  return {
    name: d.name,
    nameKana: d.nameKana,
    shortName: d.shortName ?? null,
    nameEn: d.nameEn ?? null,
    shortNameEn: d.shortNameEn ?? null,
    customer: !!d.customer,
    supplier: !!d.supplier,
    representative: d.representative ?? null,
    corporateNumber: d.corporateNumber ?? null,
    invoiceNumber: d.invoiceNumber ?? null,
    postalCode: d.postalCode ?? null,
    address: d.address ?? null,
    phone: d.phone ?? null,
    fax: d.fax ?? null,
    url: d.url ?? null,
    closingDay: d.closingDay ?? null,
    paymentMonth: d.paymentMonth ?? null,
    paymentDay: d.paymentDay ?? null,
    transferFeeBearer: d.transferFeeBearer ?? 'ours',
    ownerId: owner?.id ?? null,
    owner: owner ? { code: owner.code, name: owner.name } : null,
    status: d.status,
    note: d.note ?? null,
  }
}

function toContact(d: ContactFormValues) {
  return {
    name: d.name,
    nameKana: d.nameKana ?? null,
    department: d.department ?? null,
    title: d.title ?? null,
    email: d.email ?? null,
    phone: d.phone ?? null,
    mobile: d.mobile ?? null,
    primary: !!d.primary,
    note: d.note ?? null,
  }
}

/** 主担当が先頭、以下カナ（未入力は氏名）順（与后台相同） */
const sortContacts = (list: PartnerContact[]) =>
  [...list].sort(
    (a, b) =>
      Number(b.primary) - Number(a.primary) ||
      (a.nameKana ?? a.name).localeCompare(b.nameKana ?? b.name),
  )

/** 主担当は一人：他の担当者の主担当を外す */
function clearPrimary(partnerId: string, except?: string) {
  db.contacts = db.contacts.map((c) =>
    c.partnerId === partnerId && c.primary && c.id !== except
      ? { ...c, primary: false, version: c.version + 1 }
      : c,
  )
}

const findPartner = (id: unknown) => db.partners.find((p) => p.id === id)

export const partnerHandlers = [
  // ---------- 选择社員的下拉框（登录即可） ----------
  http.get(`${API}/employees/options`, ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    const url = new URL(request.url)
    const ids = url.searchParams.getAll('ids')
    const keyword = url.searchParams.get('keyword')?.toLowerCase() ?? ''
    const list = ids.length
      ? db.employees.filter((e) => ids.includes(e.id))
      : db.employees
          .filter((e) => employeeStatus(e.retireDate) === 'active')
          .filter(
            (e) =>
              !keyword ||
              [e.code, e.name, e.nameKana, e.nameRomaji ?? '', e.email ?? ''].some((v) =>
                v.toLowerCase().includes(keyword),
              ),
          )
          .sort((a, b) => a.code.localeCompare(b.code))
          .slice(0, 50)
    return HttpResponse.json(list.map((e) => ({ id: e.id, code: e.code, name: e.name })))
  }),

  // ---------- 选择取引先的下拉框（登录即可；与后台 PartnerService.options 相同） ----------
  http.get(`${API}/partners/options`, ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    const url = new URL(request.url)
    const ids = url.searchParams.getAll('ids')
    const keyword = url.searchParams.get('keyword')?.toLowerCase() ?? ''
    const type = url.searchParams.get('type')
    const list = ids.length
      ? db.partners.filter((p) => ids.includes(p.id))
      : db.partners
          .filter((p) => p.status === 'active')
          .filter((p) => !type || (type === 'customer' ? p.customer : p.supplier))
          .filter(
            (p) =>
              !keyword ||
              [p.code, p.name, p.nameKana, p.shortName, p.nameEn, p.shortNameEn, p.corporateNumber]
                .filter((v): v is string => !!v)
                .some((v) => v.toLowerCase().includes(keyword)),
          )
          .sort((a, b) => a.nameKana.localeCompare(b.nameKana))
          .slice(0, 50)
    return HttpResponse.json(list.map((p) => ({ id: p.id, code: p.code, name: p.name })))
  }),

  // ---------- 取引先 ----------
  http.get(`${API}/partners`, async ({ request }) => {
    const denied = system.authorize(request, 'partner:view')
    if (denied) return denied
    await delay(200)
    const url = new URL(request.url)
    const q = (name: string) => url.searchParams.get(name) || undefined
    const page = Number(q('page') ?? 1)
    const pageSize = Number(q('pageSize') ?? 10)
    const keyword = q('keyword')?.toLowerCase()
    const type = q('type')
    if (type && type !== 'customer' && type !== 'supplier')
      return mockError(request, MESSAGES.badRequest, 400)
    const status = q('status')
    const ownerId = q('ownerId')
    let list = db.partners.filter(
      (p) =>
        (!keyword ||
          // 自社担当（社员的编码・姓名・假名）也能搜到：与后台 PartnerService 相同
          [
            p.code,
            p.name,
            p.nameKana,
            p.shortName,
            p.nameEn,
            p.shortNameEn,
            p.corporateNumber,
            ...ownerTexts(p.ownerId),
          ]
            .filter((v): v is string => !!v)
            .some((v) => v.toLowerCase().includes(keyword))) &&
        (!type || (type === 'customer' ? p.customer : p.supplier)) &&
        (!status || p.status === status) &&
        (!ownerId || p.ownerId === ownerId),
    )
    const [field, dir] = (q('sort') ?? 'code.asc').split('.') as [keyof Partner, string]
    list = [...list].sort((a, b) => {
      const x = String(a[field] ?? '')
      const y = String(b[field] ?? '')
      return (x > y ? 1 : x < y ? -1 : a.id.localeCompare(b.id)) * (dir === 'desc' ? -1 : 1)
    })
    return HttpResponse.json({
      list: list.slice((page - 1) * pageSize, page * pageSize),
      total: list.length,
      page,
      pageSize,
    })
  }),
  http.get(`${API}/partners/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'partner:view')
    if (denied) return denied
    const partner = findPartner(params.id)
    return partner ? HttpResponse.json(partner) : mockError(request, MESSAGES.partnerNotFound, 404)
  }),
  http.post(`${API}/partners`, async ({ request }) => {
    const denied = system.authorize(request, 'partner:edit')
    if (denied) return denied
    await delay(200)
    const data = (await request.json()) as PartnerFormValues
    const invalid = validate(request, data)
    if (invalid) return invalid
    const partner: Partner = {
      ...toPartner(data),
      id: newId('pt'),
      code: `T${String(db.nextPartnerCode++).padStart(3, '0')}`,
      version: 0,
      ...system.created(request),
    }
    db.partners.push(partner)
    system.audit(request, {
      action: 'partner.create',
      targetType: 'partner',
      targetId: partner.id,
      after: partner,
    })
    return HttpResponse.json(partner, { status: 201 })
  }),
  http.put(`${API}/partners/:id`, async ({ params, request }) => {
    const denied = system.authorize(request, 'partner:edit')
    if (denied) return denied
    await delay(200)
    const data = (await request.json()) as PartnerFormValues
    const before = findPartner(params.id)
    if (!before) return mockError(request, MESSAGES.partnerNotFound, 404)
    const conflict = checkVersion(request, before, data)
    if (conflict) return conflict
    const invalid = validate(request, data, before.id)
    if (invalid) return invalid
    const partner: Partner = {
      ...before,
      ...toPartner(data),
      version: before.version + 1,
      ...system.touched(request),
    }
    db.partners = db.partners.map((p) => (p.id === before.id ? partner : p))
    system.audit(request, {
      action: 'partner.update',
      targetType: 'partner',
      targetId: partner.id,
      before,
      after: partner,
    })
    return HttpResponse.json(partner)
  }),
  http.delete(`${API}/partners/:id`, ({ params, request }) => {
    const denied = system.authorize(request, 'partner:edit')
    if (denied) return denied
    const before = findPartner(params.id)
    if (!before) return mockError(request, MESSAGES.partnerNotFound, 404)
    const conflict = checkVersion(request, before, versionParam(request))
    if (conflict) return conflict
    if (inUse(before.id)) return mockError(request, MESSAGES.partnerInUse, 409)
    if (hasOrders(before.id)) return mockError(request, MESSAGES.partnerHasOrders, 409)
    if (db.projects.some((p) => p.partnerId === before.id))
      return mockError(request, MESSAGES.partnerHasProjects, 409)
    if (db.invoices.some((i) => i.partnerId === before.id))
      return mockError(request, MESSAGES.partnerHasInvoices, 409)
    if (db.payments.some((p) => p.partnerId === before.id))
      return mockError(request, MESSAGES.partnerHasPayments, 409)
    if (db.purchases.some((p) => p.partnerId === before.id))
      return mockError(request, MESSAGES.partnerHasPurchases, 409)
    db.partners = db.partners.filter((p) => p.id !== before.id)
    db.contacts = db.contacts.filter((c) => c.partnerId !== before.id)
    db.partnerBankAccounts = db.partnerBankAccounts.filter((a) => a.partnerId !== before.id)
    system.audit(request, {
      action: 'partner.delete',
      targetType: 'partner',
      targetId: before.id,
      before,
    })
    return new HttpResponse(null, { status: 204 })
  }),

  // ---------- 先方担当者 ----------
  http.get(`${API}/partners/:id/contacts`, ({ params, request }) => {
    const denied = system.authorize(request, 'partner:view')
    if (denied) return denied
    if (!findPartner(params.id)) return mockError(request, MESSAGES.partnerNotFound, 404)
    return HttpResponse.json(sortContacts(db.contacts.filter((c) => c.partnerId === params.id)))
  }),
  http.post(`${API}/partners/:id/contacts`, async ({ params, request }) => {
    const denied = system.authorize(request, 'partner:edit')
    if (denied) return denied
    const partner = findPartner(params.id)
    if (!partner) return mockError(request, MESSAGES.partnerNotFound, 404)
    const data = (await request.json()) as ContactFormValues
    if (data.primary) clearPrimary(partner.id)
    const contact: PartnerContact = {
      ...toContact(data),
      id: newId('pc'),
      partnerId: partner.id,
      version: 0,
      ...system.created(request),
    }
    db.contacts.push(contact)
    system.audit(request, {
      action: 'partner.contact.create',
      targetType: 'partnerContact',
      targetId: contact.id,
      after: contact,
    })
    return HttpResponse.json(contact, { status: 201 })
  }),
  http.put(`${API}/partners/:id/contacts/:contactId`, async ({ params, request }) => {
    const denied = system.authorize(request, 'partner:edit')
    if (denied) return denied
    if (!findPartner(params.id)) return mockError(request, MESSAGES.partnerNotFound, 404)
    const before = db.contacts.find((c) => c.id === params.contactId && c.partnerId === params.id)
    if (!before) return mockError(request, MESSAGES.partnerContactNotFound, 404)
    const data = (await request.json()) as ContactFormValues
    const conflict = checkVersion(request, before, data)
    if (conflict) return conflict
    if (data.primary) clearPrimary(before.partnerId, before.id)
    const contact: PartnerContact = {
      ...before,
      ...toContact(data),
      version: before.version + 1,
      ...system.touched(request),
    }
    db.contacts = db.contacts.map((c) => (c.id === before.id ? contact : c))
    system.audit(request, {
      action: 'partner.contact.update',
      targetType: 'partnerContact',
      targetId: contact.id,
      before,
      after: contact,
    })
    return HttpResponse.json(contact)
  }),
  http.delete(`${API}/partners/:id/contacts/:contactId`, ({ params, request }) => {
    const denied = system.authorize(request, 'partner:edit')
    if (denied) return denied
    if (!findPartner(params.id)) return mockError(request, MESSAGES.partnerNotFound, 404)
    const before = db.contacts.find((c) => c.id === params.contactId && c.partnerId === params.id)
    if (!before) return mockError(request, MESSAGES.partnerContactNotFound, 404)
    const conflict = checkVersion(request, before, versionParam(request))
    if (conflict) return conflict
    db.contacts = db.contacts.filter((c) => c.id !== before.id)
    system.audit(request, {
      action: 'partner.contact.delete',
      targetType: 'partnerContact',
      targetId: before.id,
      before,
    })
    return new HttpResponse(null, { status: 204 })
  }),

  // ---------- 振込口座（権限 partner:bank；協力会社のみ。変更は他の口座担当に通知） ----------
  http.get(`${API}/partners/:id/bank-account`, ({ params, request }) => {
    const denied = system.authorize(request, 'partner:bank')
    if (denied) return denied
    if (!findPartner(params.id)) return mockError(request, MESSAGES.partnerNotFound, 404)
    const account = db.partnerBankAccounts.find((a) => a.partnerId === params.id)
    return account ? HttpResponse.json(account) : new HttpResponse(null, { status: 204 })
  }),
  http.put(`${API}/partners/:id/bank-account`, async ({ params, request }) => {
    const denied = system.authorize(request, 'partner:bank')
    if (denied) return denied
    await delay(200)
    const partner = findPartner(params.id)
    if (!partner) return mockError(request, MESSAGES.partnerNotFound, 404)
    const data = (await request.json()) as BankAccountFormValues
    const names = bankNames(request, data.bankCode, data.branchCode)
    if (names instanceof Response) return names
    const before = db.partnerBankAccounts.find((a) => a.partnerId === partner.id)
    if (!before && !partner.supplier) return mockError(request, MESSAGES.partnerNotSupplier, 400)
    // 登録（version なし）・変更（version あり）。食い違いは 409（与后台相同）
    if (!before !== (data.version == null)) {
      return checkVersion(request, { version: -1 }, { version: data.version ?? -2 })!
    }
    if (before) {
      const conflict = checkVersion(request, before, data)
      if (conflict) return conflict
    }
    const { version: _version, ...values } = data
    const account: PartnerBankAccount = {
      ...(before ?? { id: newId('pba'), partnerId: partner.id, ...system.created(request) }),
      ...values,
      ...names,
      accountNumber: data.accountNumber.padStart(7, '0'),
      version: before ? before.version + 1 : 0,
      ...system.touched(request),
    }
    db.partnerBankAccounts = before
      ? db.partnerBankAccounts.map((a) => (a === before ? account : a))
      : [...db.partnerBankAccounts, account]
    notifyBankAccount(request, partner, before ? 'changed' : 'registered')
    return HttpResponse.json(account)
  }),
  http.delete(`${API}/partners/:id/bank-account`, ({ params, request }) => {
    const denied = system.authorize(request, 'partner:bank')
    if (denied) return denied
    const partner = findPartner(params.id)
    if (!partner) return mockError(request, MESSAGES.partnerNotFound, 404)
    const account = db.partnerBankAccounts.find((a) => a.partnerId === params.id)
    if (!account) return mockError(request, MESSAGES.bankAccountNotFound, 404)
    const conflict = checkVersion(request, account, versionParam(request))
    if (conflict) return conflict
    db.partnerBankAccounts = db.partnerBankAccounts.filter((a) => a !== account)
    notifyBankAccount(request, partner, 'deleted')
    return new HttpResponse(null, { status: 204 })
  }),
]

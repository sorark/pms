import { delay, http, HttpResponse } from 'msw'
import { checkVersion, mockError, versionParam } from '@sorark/raku/mocks'
import { db, employeeStatus, system } from '@/mocks/db'
import { MESSAGES } from '@/mocks/messages'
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
  if (d.ownerId && !db.employees.some((e) => e.id === d.ownerId))
    return mockError(request, MESSAGES.employeeNotFound, 400, 'ownerId')
  return null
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
          [p.code, p.name, p.nameKana, p.shortName, p.nameEn, p.shortNameEn, p.corporateNumber]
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
      code: `T${String(db.nextPartnerCode++).padStart(5, '0')}`,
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
    db.partners = db.partners.filter((p) => p.id !== before.id)
    db.contacts = db.contacts.filter((c) => c.partnerId !== before.id)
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
]

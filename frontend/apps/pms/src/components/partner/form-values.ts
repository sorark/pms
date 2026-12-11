import type { Partner, PartnerFormInput } from '@/types/partner'

const str = (n: number | null | undefined) => (n == null ? '' : String(n))

/** 编辑：表单初始值取自取引先 */
export function toFormValues(p: Partner): PartnerFormInput {
  return {
    name: p.name,
    nameKana: p.nameKana,
    shortName: p.shortName ?? '',
    nameEn: p.nameEn ?? '',
    shortNameEn: p.shortNameEn ?? '',
    customer: p.customer,
    supplier: p.supplier,
    representative: p.representative ?? '',
    corporateNumber: p.corporateNumber ?? '',
    invoiceNumber: p.invoiceNumber ?? '',
    postalCode: p.postalCode ?? '',
    address: p.address ?? '',
    phone: p.phone ?? '',
    fax: p.fax ?? '',
    url: p.url ?? '',
    closingDay: str(p.closingDay),
    paymentMonth: str(p.paymentMonth),
    paymentDay: str(p.paymentDay),
    transferFeeBearer: p.transferFeeBearer,
    ownerId: p.ownerId ?? '',
    status: p.status,
    note: p.note ?? '',
    version: p.version,
  }
}

/** 新建：表单初始值（顧客、取引中） */
export const emptyFormValues = (): PartnerFormInput => ({
  name: '',
  nameKana: '',
  shortName: '',
  nameEn: '',
  shortNameEn: '',
  customer: true,
  supplier: false,
  representative: '',
  corporateNumber: '',
  invoiceNumber: '',
  postalCode: '',
  address: '',
  phone: '',
  fax: '',
  url: '',
  closingDay: '',
  paymentMonth: '',
  paymentDay: '',
  transferFeeBearer: 'ours',
  ownerId: '',
  status: 'active',
  note: '',
})

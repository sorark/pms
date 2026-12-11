import type { SupplierBill, SupplierBillFormInput } from '@/types/supplier-bill'

/** 编辑：表单初始值取自仕入（currency は単価の小数位の検査用） */
export function toFormValues(b: SupplierBill): SupplierBillFormInput {
  return {
    purchaseOrderId: b.purchaseOrderId,
    billingMonth: b.billingMonth,
    billDate: b.billDate,
    supplierInvoiceNo: b.supplierInvoiceNo ?? '',
    dueDate: b.dueDate,
    taxRounding: b.taxRounding,
    lines: b.lines.map((l) => ({
      id: l.id,
      purchaseLineId: l.purchaseLineId ?? '',
      item: l.item,
      unit: l.unit,
      unitPrice: l.unitPrice,
      quantity: l.quantity,
      taxCategory: l.taxCategory,
      workHours: l.workHours ?? '',
      note: l.note ?? '',
    })),
    files: b.files,
    note: b.note ?? '',
    version: b.version,
    currency: b.currency,
  }
}

import { defineApprovalTypes } from '@sorark/raku/system'
import {
  BankAccountChangeDetail,
  BankAccountChangeResubmit,
  ProfileChangeDetail,
  ProfileChangeResubmit,
} from '@/components/employee/change-requests'
import { InvoiceIssueDetail, InvoiceIssueResubmit } from '@/components/invoice/issue-approval'
import {
  PurchaseApprovalDetail,
  PurchaseApprovalResubmit,
} from '@/components/purchase/purchase-approval'
import { INVOICE_ISSUE_TYPE } from '@/types/invoice'
import { PURCHASE_APPROVAL_TYPE } from '@/types/purchase'

/** 各申请种类在承认画面中的显示（种类与后台的 ApprovalHandler 对应） */
export const approvalTypes = defineApprovalTypes({
  'employee.profile': { Detail: ProfileChangeDetail, Resubmit: ProfileChangeResubmit },
  'employee.bankAccount': { Detail: BankAccountChangeDetail, Resubmit: BankAccountChangeResubmit },
  [INVOICE_ISSUE_TYPE]: { Detail: InvoiceIssueDetail, Resubmit: InvoiceIssueResubmit },
  [PURCHASE_APPROVAL_TYPE]: { Detail: PurchaseApprovalDetail, Resubmit: PurchaseApprovalResubmit },
})

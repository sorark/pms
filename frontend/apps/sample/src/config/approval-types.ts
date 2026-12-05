import { defineApprovalTypes } from '@sorark/raku/system'
import { CreditLimitDetail, CreditLimitResubmitDialog } from '@/components/credit-limit'

/** 各申请种类在承认画面中的显示（种类与后台的 ApprovalHandler 对应） */
export const approvalTypes = defineApprovalTypes({
  'customer.creditLimit': { Detail: CreditLimitDetail, Resubmit: CreditLimitResubmitDialog },
})

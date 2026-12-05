import { defineApprovalTypes } from '@sorark/raku/system'
import {
  BankAccountChangeDetail,
  BankAccountChangeResubmit,
  ProfileChangeDetail,
  ProfileChangeResubmit,
} from '@/components/employee/change-requests'

/** 各申请种类在承认画面中的显示（种类与后台的 ApprovalHandler 对应） */
export const approvalTypes = defineApprovalTypes({
  'employee.profile': { Detail: ProfileChangeDetail, Resubmit: ProfileChangeResubmit },
  'employee.bankAccount': { Detail: BankAccountChangeDetail, Resubmit: BankAccountChangeResubmit },
})

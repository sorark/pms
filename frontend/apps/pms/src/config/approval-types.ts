import { useAccess } from '@sorark/raku/core'
import { defineApprovalTypes } from '@sorark/raku/system'
import {
  BankAccountChangeDetail,
  BankAccountChangeResubmit,
  ProfileChangeDetail,
  ProfileChangeResubmit,
} from '@/components/employee/change-requests'
import {
  ExpenseApprovalDetail,
  ExpenseApprovalResubmit,
} from '@/components/expense/expense-approval'
import { InvoiceIssueDetail, InvoiceIssueResubmit } from '@/components/invoice/issue-approval'
import { OrderApprovalDetail, OrderApprovalResubmit } from '@/components/order/order-approval'
import {
  PurchaseApprovalDetail,
  PurchaseApprovalResubmit,
} from '@/components/purchase/purchase-approval'
import {
  WorkMonthApprovalDetail,
  WorkMonthApprovalResubmit,
} from '@/components/worktime/worktime-approval'
import {
  YearEndApprovalDetail,
  YearEndApprovalResubmit,
} from '@/components/year-end/year-end-approval'
import { EXPENSE_APPROVAL_TYPE } from '@/types/expense'
import { INVOICE_ISSUE_TYPE } from '@/types/invoice'
import { ORDER_APPROVAL_TYPE } from '@/types/order'
import { PURCHASE_APPROVAL_TYPE } from '@/types/purchase'
import { WORKTIME_APPROVAL_TYPE } from '@/types/worktime'
import { YEAR_END_APPROVAL_TYPE } from '@/types/year-end'

/**
 * 承认申请所需的权限（各 ApprovalHandler 的承认步骤）：有其中任一权限的人才显示「待我承认」菜单与首页的承认待办。
 * 新增申请种类时一起追加。
 */
export const APPROVER_PERMISSIONS = [
  'order:approve', // 受注
  'purchase:approve', // 発注
  'worktime:approve', // 作業時間
  'expense:approve', // 経費・旅費
  'invoice:issue', // 請求書の確定
  'employee:edit', // 社員情報の変更
  'employee:bank', // 振込口座の変更
  'payroll:edit', // 年末調整
]

/** 当前用户能否承认（有 APPROVER_PERMISSIONS 中任一权限） */
export function useCanApprove() {
  const can = useAccess()
  return APPROVER_PERMISSIONS.some((p) => can(p))
}

/** 各申请种类在承认画面中的显示（种类与后台的 ApprovalHandler 对应） */
export const approvalTypes = defineApprovalTypes({
  'employee.profile': { Detail: ProfileChangeDetail, Resubmit: ProfileChangeResubmit },
  'employee.bankAccount': { Detail: BankAccountChangeDetail, Resubmit: BankAccountChangeResubmit },
  [INVOICE_ISSUE_TYPE]: { Detail: InvoiceIssueDetail, Resubmit: InvoiceIssueResubmit },
  [ORDER_APPROVAL_TYPE]: { Detail: OrderApprovalDetail, Resubmit: OrderApprovalResubmit },
  [PURCHASE_APPROVAL_TYPE]: { Detail: PurchaseApprovalDetail, Resubmit: PurchaseApprovalResubmit },
  [EXPENSE_APPROVAL_TYPE]: { Detail: ExpenseApprovalDetail, Resubmit: ExpenseApprovalResubmit },
  [WORKTIME_APPROVAL_TYPE]: {
    Detail: WorkMonthApprovalDetail,
    Resubmit: WorkMonthApprovalResubmit,
  },
  [YEAR_END_APPROVAL_TYPE]: { Detail: YearEndApprovalDetail, Resubmit: YearEndApprovalResubmit },
})

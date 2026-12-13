import { tokyoToday } from '@/components/supplier-payment/form-values'
import type { Expense, ExpenseFormInput, ExpenseLineInput } from '@/types/expense'

export const newExpenseLine = (): ExpenseLineInput => ({
  expenseDate: tokyoToday(),
  category: 'transport',
  description: '',
  payee: '',
  amount: '',
  note: '',
  orderId: '',
  projectId: '',
})

export const emptyExpenseFormValues = (): ExpenseFormInput => ({
  title: '',
  currency: '',
  note: '',
  lines: [newExpenseLine()],
  files: [],
  version: null,
})

export const toExpenseFormValues = (e: Expense): ExpenseFormInput => ({
  title: e.title,
  currency: e.currency,
  note: e.note ?? '',
  lines: e.lines.map((l) => ({
    expenseDate: l.expenseDate,
    category: l.category,
    description: l.description,
    payee: l.payee ?? '',
    amount: l.amount,
    note: l.note ?? '',
    orderId: l.orderId ?? '',
    projectId: l.orderId ? '' : (l.projectId ?? ''),
  })),
  files: e.files,
  version: e.version,
})

import { z } from 'zod'
import { EXPENSE_KINDS, EXPENSE_STATES } from '@/types/expense'

/** 経費精算・旅費交通費精算・精算の支払の一覧の URL パラメータ */
export const expenseSearchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  sort: z.string().optional().catch(undefined),
  keyword: z.string().optional().catch(undefined),
  deptId: z.string().optional().catch(undefined),
  status: z.enum(EXPENSE_STATES).optional().catch(undefined),
  mine: z.enum(['true']).optional().catch(undefined),
  paidOn: z.string().optional().catch(undefined),
  kind: z.enum(EXPENSE_KINDS).optional().catch(undefined),
})
export type ExpenseSearch = z.infer<typeof expenseSearchSchema>

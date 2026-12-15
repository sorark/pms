import type { ExpenseKind } from '@/types/expense'

/** 種類ごとの画面のパス（経費精算 /expenses、旅費交通費精算 /travel-expenses） */
export const EXPENSE_PATHS = {
  expense: {
    list: '/expenses',
    create: '/expenses/new',
    detail: '/expenses/$id',
    edit: '/expenses/$id/edit',
  },
  travel: {
    list: '/travel-expenses',
    create: '/travel-expenses/new',
    detail: '/travel-expenses/$id',
    edit: '/travel-expenses/$id/edit',
  },
} as const satisfies Record<ExpenseKind, Record<string, string>>

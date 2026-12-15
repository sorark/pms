import { currentMonth } from '@/components/invoice/form-values'
import { tokyoToday } from '@/components/supplier-payment/form-values'
import type { Expense } from '@/types/expense'
import type { TravelFormInput, TravelLineInput } from '@/types/travel-expense'

export const newTravelLine = (): TravelLineInput => ({
  lineDate: tokyoToday(),
  type: 'transport',
  transport: 'train',
  fromPlace: '',
  toPlace: '',
  roundTrip: true,
  amount: '',
  purpose: '',
  note: '',
  orderId: '',
  projectId: '',
})

export const emptyTravelFormValues = (): TravelFormInput => ({
  month: currentMonth(),
  note: '',
  lines: [newTravelLine()],
  files: [],
  version: null,
})

/** 詳細 → 編集フォーム。入力額は単価（交通費は片道運賃、日当は空） */
export const toTravelFormValues = (e: Expense): TravelFormInput => ({
  month: e.month ?? currentMonth(),
  note: e.note ?? '',
  lines: e.travelLines.map((l) => ({
    lineDate: l.lineDate,
    type: l.type,
    transport: l.transport ?? '',
    fromPlace: l.fromPlace ?? '',
    toPlace: l.toPlace ?? '',
    roundTrip: l.roundTrip,
    amount: l.type === 'per_diem_day' || l.type === 'per_diem_stay' ? '' : l.unitAmount,
    purpose: l.purpose,
    note: l.note ?? '',
    orderId: l.orderId ?? '',
    projectId: l.orderId ? '' : (l.projectId ?? ''),
  })),
  files: e.files,
  version: e.version,
})

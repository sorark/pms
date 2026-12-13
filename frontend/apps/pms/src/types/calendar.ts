import { z } from 'zod'
import type { AssertEqual } from '@sorark/raku/core'
import { zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'

/** 会社カレンダーの休日（土日以外。土日は登録しなくても休日） */
export type Holiday = Schemas['HolidayResponse']
/** 祝日の取り込み結果：登録した日数、登録済み・削除済みで登録しなかった日数、データの最後の日付 */
export type HolidayImportResult = Schemas['HolidayImportResult']

/** 内閣府「国民の祝日」CSV（Shift_JIS）。サーバーから取得できないとき、画面からダウンロードしてアップロードする */
export const CAO_HOLIDAY_CSV_URL = 'https://www8.cao.go.jp/chosei/shukujitsu/syukujitsu.csv'

/** 规则与后台 HolidayRequest 一致 */
export const holidayFormSchema = z.object({
  date: z.string().min(1, zodMsg('validation.required')),
  name: z
    .string()
    .trim()
    .min(1, zodMsg('validation.required'))
    .max(50, zodMsg('validation.maxLength', { count: 50 })),
  version: z.number().nullable().optional(),
})
export type HolidayFormValues = z.output<typeof holidayFormSchema>

export const _calendarContract: [AssertEqual<HolidayFormValues, Schemas['HolidayRequest']>] = [true]

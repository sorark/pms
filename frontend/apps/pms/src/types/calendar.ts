import { z } from 'zod'
import type { AssertEqual } from '@sorark/raku/core'
import { zodMsg } from '@sorark/raku/i18n'
import type { Schemas } from '@/api'

/** 会社カレンダーの休日（土日以外。土日は登録しなくても休日） */
export type Holiday = Schemas['HolidayResponse']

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

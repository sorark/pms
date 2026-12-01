import { z } from 'zod'
import type { AssertEqual } from '@sorark/raku/core'
import type { Schemas } from '@/api'
import { codeSchema, nameSchema, sortSchema } from './dept'

/** 役職（与后台 PositionResponse 一致） */
export type Position = Schemas['PositionResponse']

export const positionFormSchema = z.object({
  code: codeSchema,
  name: nameSchema(50),
  sort: sortSchema,
  version: z.number().nullable().optional(),
})
export type PositionFormValues = z.output<typeof positionFormSchema>

export const _contractCheck: [AssertEqual<PositionFormValues, Schemas['PositionRequest']>] = [true]

import type { ReactNode } from 'react'
import type { FieldPath, FieldValues } from 'react-hook-form'

export interface Option<V extends string = string> {
  label: ReactNode
  value: V
  disabled?: boolean
  /** 可搜索下拉框（combobox）中额外参与匹配的文字，如读音、别名；label 不是纯文本时用它提供搜索文字 */
  keywords?: string[]
}

export type FieldType =
  | 'input'
  | 'password'
  | 'number'
  | 'amount'
  | 'textarea'
  | 'select'
  | 'combobox'
  | 'radio'
  | 'checkbox'
  | 'switch'
  | 'date'

export interface FieldConfig<T extends FieldValues = FieldValues> {
  name: FieldPath<T>
  label?: ReactNode
  type?: FieldType
  placeholder?: string
  description?: ReactNode
  options?: Option[]
  disabled?: boolean
  /**
   * 必填标识（标签前的红色 *）。默认按 zod schema 推断：空值校验不通过即为必填；
   * 自定义控件（render）不推断，需要时显式设置。只影响显示，校验仍以 schema 为准。
   */
  required?: boolean
  /**
   * amount 类型：币种代码（显示在输入框右侧），可根据当前表单值决定，
   * 如 currency: (v) => v.currency。小数位校验用 core 的 refineAmountScale
   */
  currency?: string | ((values: T) => string | undefined)
  /** 栅格占位：2 列布局下 span=2 占满一行 */
  span?: 1 | 2
  /** 根据当前表单值决定是否显示 */
  hidden?: (values: T) => boolean
  /** 完全自定义控件，field 为 RHF 的 ControllerRenderProps */
  render?: (field: {
    value: unknown
    onChange: (...event: unknown[]) => void
    onBlur: () => void
    name: string
    disabled?: boolean
  }) => ReactNode
}

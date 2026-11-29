import type { ReactNode } from 'react'
import type { FieldPath, FieldValues } from 'react-hook-form'

export interface Option<V extends string = string> {
  label: ReactNode
  value: V
  disabled?: boolean
}

export type FieldType =
  'input' | 'password' | 'number' | 'textarea' | 'select' | 'radio' | 'checkbox' | 'switch' | 'date'

export interface FieldConfig<T extends FieldValues = FieldValues> {
  name: FieldPath<T>
  label?: ReactNode
  type?: FieldType
  placeholder?: string
  description?: ReactNode
  options?: Option[]
  disabled?: boolean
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

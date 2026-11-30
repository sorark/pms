import { useId } from 'react'
import { OptionLabel } from '../pro/option-label'
import { Checkbox } from '../ui/checkbox'
import { Label } from '../ui/label'
import type { PermissionGroup } from './types'

interface CheckboxListProps {
  /** code：显示为「灰色 code + 名称」（同下拉框的 Option.code） */
  options: { value: string; label: string; code?: string }[]
  value: string[]
  onChange: (value: string[]) => void
  disabled?: boolean
}

/** 多选（复选框列表） */
export function CheckboxList({ options, value, onChange, disabled }: CheckboxListProps) {
  const id = useId()
  const toggle = (v: string, checked: boolean) =>
    onChange(checked ? [...value, v] : value.filter((x) => x !== v))
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2">
      {options.map((o) => (
        <div key={o.value} className="flex items-center gap-2">
          <Checkbox
            id={`${id}-${o.value}`}
            checked={value.includes(o.value)}
            disabled={disabled}
            onCheckedChange={(c) => toggle(o.value, c === true)}
          />
          <Label htmlFor={`${id}-${o.value}`} className="font-normal">
            <OptionLabel code={o.code} label={o.label} />
          </Label>
        </div>
      ))}
    </div>
  )
}

/** 权限选择：按模块分组的复选框，显示模块编码与权限码（与后台 @PreAuthorize 中的字符串一致） */
export function PermissionPicker({
  groups,
  value,
  onChange,
  disabled,
}: {
  groups: PermissionGroup[]
  value: string[]
  onChange: (value: string[]) => void
  disabled?: boolean
}) {
  return (
    <div className="flex flex-col divide-y rounded-md border">
      {groups.map((g) => {
        const codes = g.permissions.map((p) => p.code)
        const others = value.filter((v) => !codes.includes(v))
        return (
          <div
            key={g.code}
            role="group"
            aria-label={g.label}
            className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center"
          >
            <div className="flex w-32 shrink-0 flex-col gap-0.5">
              <span className="text-sm font-medium">{g.label}</span>
              <span className="text-xs text-muted-foreground">{g.code}</span>
            </div>
            <CheckboxList
              options={g.permissions.map((p) => ({ value: p.code, code: p.code, label: p.label }))}
              value={value.filter((v) => codes.includes(v))}
              onChange={(next) => onChange([...others, ...next])}
              disabled={disabled}
            />
          </div>
        )
      })}
    </div>
  )
}

import { useId } from 'react'
import { Checkbox } from '../ui/checkbox'
import { Label } from '../ui/label'
import type { PermissionGroup } from './types'

interface CheckboxListProps {
  options: { value: string; label: string }[]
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
            {o.label}
          </Label>
        </div>
      ))}
    </div>
  )
}

/** 权限选择：按模块分组的复选框；有分类（section）时按分类加小标题 */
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
  // 连续的同一分类合为一节（后台按分类顺序返回）
  const sections: { title: string | null; groups: PermissionGroup[] }[] = []
  for (const g of groups) {
    const title = g.section ?? null
    const last = sections.at(-1)
    if (last && last.title === title) last.groups.push(g)
    else sections.push({ title, groups: [g] })
  }
  const row = (g: PermissionGroup) => {
    const codes = g.permissions.map((p) => p.code)
    const others = value.filter((v) => !codes.includes(v))
    return (
      <div
        key={g.code}
        role="group"
        aria-label={g.label}
        className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center"
      >
        <div className="w-32 shrink-0 text-sm font-medium">{g.label}</div>
        <CheckboxList
          options={g.permissions.map((p) => ({ value: p.code, label: p.label }))}
          value={value.filter((v) => codes.includes(v))}
          onChange={(next) => onChange([...others, ...next])}
          disabled={disabled}
        />
      </div>
    )
  }
  return (
    <div className="flex flex-col divide-y rounded-md border">
      {sections.map((s, i) =>
        s.title ? (
          <section key={`${s.title}-${i}`} aria-label={s.title} className="divide-y">
            <h3 className="bg-muted/50 px-3 py-1.5 text-xs font-semibold text-muted-foreground">
              {s.title}
            </h3>
            {s.groups.map(row)}
          </section>
        ) : (
          s.groups.map(row)
        ),
      )}
    </div>
  )
}

import { useState, type ComponentProps } from 'react'
import { Input } from '@sorark/raku/ui/input'
import { cn } from '@sorark/raku/core'
import { parseTime, stepTime } from './time-parse'

/**
 * 時刻の入力欄（表で速く入力するため、選択肢ではなく直接入力）。入力中は画面だけで持ち、
 * 離れたとき・Enter で HH:mm に整えてフォームに反映する（読めない文字はそのまま渡し、検査でエラーにする）。
 * ↑↓ で 15 分ずつ増減。FormControl のラベル・id 等は props で受け取る
 */
export function TimeInput({
  value,
  onChange,
  onBlur,
  disabled,
  className,
  ...props
}: {
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  disabled?: boolean
} & Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'onBlur'>) {
  const [text, setText] = useState(value)
  // 外からの変更（自動入力・コピー・AI 読み取り）を反映する（描画中に前回の値と比べる）
  const [prev, setPrev] = useState(value)
  if (value !== prev) {
    setPrev(value)
    setText(value)
  }
  const commit = (next: string) => {
    const v = next.trim() ? (parseTime(next) ?? next.trim()) : ''
    setText(v)
    if (v !== value) onChange(v)
  }
  return (
    <Input
      {...props}
      value={text}
      disabled={disabled}
      inputMode="numeric"
      autoComplete="off"
      placeholder="--:--"
      maxLength={8}
      className={cn('tabular-nums', className)}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        commit(text)
        onBlur?.()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          commit(text)
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault()
          commit(stepTime(text, e.key === 'ArrowUp' ? 1 : -1))
        }
      }}
    />
  )
}

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { DatePicker, DateRangePicker, type DateRangeValue } from './date-picker'

function Single({ initial }: { initial?: string }) {
  const [value, setValue] = useState(initial)
  return <DatePicker native={false} value={value} onChange={setValue} placeholder="日期" />
}

function Range({ initial }: { initial?: DateRangeValue }) {
  const [value, setValue] = useState(initial)
  return <DateRangePicker native={false} value={value} onChange={setValue} placeholder="期间" />
}

describe('DatePicker 清除', () => {
  it('点 × 清除日期（不打开日历），焦点回到控件', async () => {
    const user = userEvent.setup()
    render(<Single initial="2026-12-01" />)
    await user.click(screen.getByRole('button', { name: '清除日期' }))

    const trigger = screen.getByRole('button', { name: /日期/ })
    expect(trigger).toHaveTextContent('日期')
    expect(trigger).not.toHaveTextContent('2026-12-01')
    expect(trigger).toHaveFocus()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '清除日期' })).not.toBeInTheDocument()
  })

  it('键盘：在控件上按 Delete 清除', async () => {
    const user = userEvent.setup()
    render(<Single initial="2026-12-01" />)
    const trigger = screen.getByRole('button', { name: /2026-12-01/ })
    trigger.focus()
    await user.keyboard('{Delete}')
    expect(trigger).not.toHaveTextContent('2026-12-01')
  })

  it('日期范围也可以清除', async () => {
    const user = userEvent.setup()
    render(<Range initial={{ from: '2026-12-01', to: '2026-12-31' }} />)
    await user.click(screen.getByRole('button', { name: '清除日期' }))
    expect(screen.getByRole('button', { name: /期间/ })).toBeInTheDocument()
  })

  it('禁用或无值时不显示 ×', () => {
    render(<DatePicker native={false} value="2026-12-01" disabled />)
    expect(screen.queryByRole('button', { name: '清除日期' })).not.toBeInTheDocument()
  })
})

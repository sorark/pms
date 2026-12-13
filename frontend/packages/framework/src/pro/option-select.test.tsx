import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { OptionSelect } from './option-select'

// 选项多（如 15 分单位的时刻）时，关闭状态下只渲染选中的项
const options = Array.from({ length: 48 }, (_, i) => {
  const t = `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`
  return { value: t, label: t }
})

function Controlled({ initial }: { initial?: string }) {
  const [value, setValue] = useState(initial)
  return <OptionSelect aria-label="开始" options={options} value={value} onChange={setValue} />
}

describe('OptionSelect', () => {
  it('选项多时也正常显示选中值、打开后可选择任一项', async () => {
    const user = userEvent.setup()
    render(<Controlled initial="09:00" />)
    const trigger = screen.getByRole('combobox', { name: '开始' })
    expect(trigger).toHaveTextContent('09:00')

    await user.click(trigger)
    expect(screen.getAllByRole('option')).toHaveLength(48)
    await user.click(screen.getByRole('option', { name: '18:30' }))
    expect(trigger).toHaveTextContent('18:30')
  })
})

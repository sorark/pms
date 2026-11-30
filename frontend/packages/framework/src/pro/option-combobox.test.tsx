import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { OptionCombobox } from './option-combobox'
import { matchOption } from './option-match'

const options = [
  { value: 'D001', label: 'D001 开发一部' },
  { value: 'D002', label: 'D002 开发二部' },
  { value: 'S001', label: 'S001 营业部', keywords: ['eigyo'] },
  { value: 'X001', label: 'X001 已撤销', disabled: true },
]

function Controlled(props: { emptyLabel?: string; onChange?: (v?: string) => void }) {
  const [value, setValue] = useState<string>()
  return (
    <OptionCombobox
      aria-label="部门"
      options={options}
      value={value}
      emptyLabel={props.emptyLabel}
      onChange={(v) => {
        setValue(v)
        props.onChange?.(v)
      }}
    />
  )
}

describe('matchOption', () => {
  it('匹配 value、label 文字和 keywords，忽略大小写与全角半角', () => {
    expect(matchOption(options[0], 'd001')).toBe(true)
    expect(matchOption(options[0], 'Ｄ００１')).toBe(true)
    expect(matchOption(options[0], '一部')).toBe(true)
    expect(matchOption(options[2], 'EIGYO')).toBe(true)
    expect(matchOption(options[0], '营业')).toBe(false)
  })

  it('空格分隔的多个关键字须全部匹配', () => {
    expect(matchOption(options[1], 'D00 二部')).toBe(true)
    expect(matchOption(options[1], 'D00 一部')).toBe(false)
  })
})

describe('OptionCombobox', () => {
  it('搜索后点击选项，提交的是 value，触发按钮显示 label', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Controlled onChange={onChange} />)
    const trigger = screen.getByRole('combobox', { name: '部门' })
    expect(trigger).toHaveTextContent('请选择')

    await user.click(trigger)
    await user.type(screen.getByPlaceholderText('输入关键字搜索'), '二部')
    const listbox = screen.getByRole('listbox')
    expect(within(listbox).getAllByRole('option')).toHaveLength(1)
    await user.click(within(listbox).getByRole('option', { name: 'D002 开发二部' }))

    expect(onChange).toHaveBeenLastCalledWith('D002')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(trigger).toHaveTextContent('D002 开发二部')
  })

  it('键盘上下移动跳过禁用项，回车选择', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Controlled onChange={onChange} />)
    await user.click(screen.getByRole('combobox', { name: '部门' }))
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{Enter}')
    // 第 4 项禁用，停在第 3 项
    expect(onChange).toHaveBeenLastCalledWith('S001')
  })

  it('无匹配项时提示', async () => {
    const user = userEvent.setup()
    render(<Controlled />)
    await user.click(screen.getByRole('combobox', { name: '部门' }))
    await user.type(screen.getByPlaceholderText('输入关键字搜索'), 'zzz')
    expect(screen.getByText('无匹配项')).toBeInTheDocument()
  })

  it('emptyLabel 选项回调 undefined', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Controlled emptyLabel="全部" onChange={onChange} />)
    const trigger = screen.getByRole('combobox', { name: '部门' })
    expect(trigger).toHaveTextContent('全部')
    await user.click(trigger)
    await user.click(screen.getByRole('option', { name: 'D001 开发一部' }))
    await user.click(trigger)
    await user.click(screen.getByRole('option', { name: '全部' }))
    expect(onChange).toHaveBeenLastCalledWith(undefined)
  })

  it('超过 maxVisible 时只渲染前 N 项并提示', async () => {
    const user = userEvent.setup()
    const many = Array.from({ length: 30 }, (_, i) => ({ value: `C${i}`, label: `C${i}` }))
    render(<OptionCombobox aria-label="编码" options={many} maxVisible={10} onChange={() => {}} />)
    await user.click(screen.getByRole('combobox', { name: '编码' }))
    expect(screen.getAllByRole('option')).toHaveLength(10)
    expect(screen.getByText('仅显示前 10 项，请输入关键字缩小范围')).toBeInTheDocument()
  })
})

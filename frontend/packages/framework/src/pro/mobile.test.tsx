import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { DatePicker } from './date-picker'
import { OptionSelect } from './option-select'
import { SearchForm } from './search-form'

/** 模拟手机：窄屏 + 触摸屏 */
const original = window.matchMedia
beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    ...original(query),
    matches: query.includes('max-width') || query.includes('coarse'),
  })) as typeof window.matchMedia
})
afterEach(() => {
  window.matchMedia = original
})

const options = [
  { value: 'a', label: '甲' },
  { value: 'b', label: '乙' },
]

describe('手机（触摸屏）', () => {
  it('OptionSelect 用原生下拉框，空值选项回调 undefined', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <OptionSelect aria-label="类型" options={options} emptyLabel="全部" onChange={onChange} />,
    )
    const select = screen.getByRole('combobox', { name: '类型' })
    expect(select.tagName).toBe('SELECT')
    await user.selectOptions(select, '乙')
    expect(onChange).toHaveBeenLastCalledWith('b')
    await user.selectOptions(select, '全部')
    expect(onChange).toHaveBeenLastCalledWith(undefined)
  })

  it('原生下拉框中有 code 的选项显示为「Code：名称」', () => {
    render(
      <OptionSelect
        aria-label="部门"
        options={[{ value: 'D001', code: 'D001', label: '开发一部' }]}
        onChange={() => {}}
      />,
    )
    expect(screen.getByRole('option', { name: 'D001：开发一部' })).toBeInTheDocument()
  })

  it('选项不是纯文字时退回自定义下拉框', () => {
    render(
      <OptionSelect
        aria-label="类型"
        options={[{ value: 'a', label: <b>甲</b> }]}
        onChange={() => {}}
      />,
    )
    expect(screen.getByRole('combobox', { name: '类型' }).tagName).toBe('BUTTON')
  })

  it('DatePicker 用原生日期框，值为 yyyy-MM-dd', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<DatePicker placeholder="日期" onChange={onChange} />)
    const input = screen.getByLabelText('日期')
    expect(input).toHaveAttribute('type', 'date')
    await user.type(input, '2026-11-30')
    expect(onChange).toHaveBeenLastCalledWith('2026-11-30')
  })

  it('SearchForm 只显示关键字和「筛选」按钮，其他条件在底部面板中', async () => {
    const user = userEvent.setup()
    const onSearch = vi.fn()
    render(
      <SearchForm
        fields={[
          { name: 'keyword', label: '关键字' },
          { name: 'type', label: '类型', type: 'select', options },
        ]}
        values={{ type: 'a' }}
        onSearch={onSearch}
      />,
    )
    expect(screen.queryByRole('combobox', { name: '类型' })).not.toBeInTheDocument()
    // 已生效的筛选条件数显示在按钮上
    await user.click(screen.getByRole('button', { name: /筛选\s*1/ }))
    const sheet = screen.getByRole('dialog')
    await user.selectOptions(within(sheet).getByRole('combobox', { name: '类型' }), '乙')
    await user.click(within(sheet).getByRole('button', { name: '查询' }))
    expect(onSearch).toHaveBeenLastCalledWith({ type: 'b' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.type(screen.getByRole('searchbox', { name: '关键字' }), '张{Enter}')
    expect(onSearch).toHaveBeenLastCalledWith({ type: 'b', keyword: '张' })
  })
})

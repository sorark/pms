import { render, screen } from '@testing-library/react'
import { AmountInput } from './amount-input'

describe('AmountInput 的币种宽度', () => {
  afterEach(() => vi.restoreAllMocks())

  it('右内边距按币种文字的实际宽度留出（12px + 文字 + 间隔 6px）', () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(28)
    render(<AmountInput aria-label="金额" value="1000" currency="JPY" />)
    const input = screen.getByLabelText('金额')
    expect(input.style.paddingRight).toBe('46px')
    expect(input.className).not.toContain('pr-14')
    expect(screen.getByText('1,000').style.paddingRight).toBe('46px')
  })

  it('量不到宽度时留固定宽度', () => {
    render(<AmountInput aria-label="金额" value="1000" currency="JPY" />)
    const input = screen.getByLabelText('金额')
    expect(input.style.paddingRight).toBe('')
    expect(input.className).toContain('pr-14')
  })

  it('没有币种时不留空', () => {
    render(<AmountInput aria-label="金额" value="1000" />)
    expect(screen.getByLabelText('金额').className).not.toContain('pr-14')
  })
})

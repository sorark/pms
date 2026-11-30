import { z } from 'zod'
import {
  amountSchema,
  amountScale,
  currencyDigits,
  currencyOptions,
  formatAmount,
  normalizeAmount,
  optionalAmountSchema,
  refineAmountScale,
} from './money'

describe('金额', () => {
  it('币种的小数位：JPY 0，USD / CNY 2', () => {
    expect(currencyDigits('JPY')).toBe(0)
    expect(currencyDigits('USD')).toBe(2)
    expect(currencyDigits('CNY')).toBe(2)
  })

  it('小数位忽略末尾的 0', () => {
    expect(amountScale('1000.00')).toBe(0)
    expect(amountScale('12.50')).toBe(1)
    expect(amountScale('12')).toBe(0)
  })

  it('规范化：全角转半角、去掉逗号和空格、去掉前导 0，不舍入', () => {
    expect(normalizeAmount('１２，３４５．６７')).toBe('12345.67')
    expect(normalizeAmount(' 1,000 ')).toBe('1000')
    expect(normalizeAmount('007.5')).toBe('7.5')
    expect(normalizeAmount('0.5')).toBe('0.5')
  })

  it('格式化：按币种小数位，大金额不丢精度', () => {
    expect(formatAmount('1234567', 'en', { currency: 'JPY' })).toBe('¥1,234,567')
    expect(formatAmount('1234.5', 'en', { currency: 'USD' })).toBe('$1,234.50')
    expect(formatAmount('1234.5', 'en', { currency: 'USD', display: 'none' })).toBe('1,234.50')
    expect(formatAmount('1234.5', 'en', { currency: 'USD', display: 'code' })).toMatch(
      /^USD\s1,234\.50$/,
    )
    // 9007199254740993 超过 Number 的安全整数，字符串格式化仍然精确
    expect(formatAmount('9007199254740993.01', 'en')).toBe('9,007,199,254,740,993.01')
    expect(formatAmount(null, 'en')).toBe('')
  })

  it('币种下拉选项带本地化名称', () => {
    expect(currencyOptions(['JPY'], 'zh-CN')[0]).toEqual({ value: 'JPY', label: 'JPY - 日元' })
  })

  it('amountSchema：校验格式、负数、位数，输出字符串', () => {
    const s = amountSchema()
    expect(s.parse('１，０００')).toBe('1000')
    expect(s.safeParse('').success).toBe(false)
    expect(s.safeParse('-1').success).toBe(false)
    expect(s.safeParse('1.234').success).toBe(false)
    expect(s.safeParse('12345678901234').success).toBe(false)
    expect(amountSchema({ negative: true }).parse('-1')).toBe('-1')
    expect(optionalAmountSchema().parse('')).toBeNull()
    expect(optionalAmountSchema().parse('12.5')).toBe('12.5')
  })

  it('refineAmountScale：JPY 不能有小数', () => {
    const s = z
      .object({ amount: amountSchema(), currency: z.string() })
      .superRefine(refineAmountScale('amount', 'currency'))
    expect(s.safeParse({ amount: '100.5', currency: 'USD' }).success).toBe(true)
    expect(s.safeParse({ amount: '1000.00', currency: 'JPY' }).success).toBe(true)
    const r = s.safeParse({ amount: '100.5', currency: 'JPY' })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0].path).toEqual(['amount'])
  })
})

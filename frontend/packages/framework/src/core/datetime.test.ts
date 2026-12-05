import { formatDateTime } from './datetime'

describe('formatDateTime', () => {
  it('显示到秒，空值为 -', () => {
    const d = new Date(2026, 11, 5, 9, 3, 7)
    expect(formatDateTime(d)).toBe('2026-12-05 09:03:07')
    expect(formatDateTime(d.toISOString())).toBe('2026-12-05 09:03:07')
    expect(formatDateTime(null)).toBe('-')
    expect(formatDateTime(undefined, '')).toBe('')
  })
})

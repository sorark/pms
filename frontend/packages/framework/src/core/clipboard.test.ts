import { afterEach, describe, expect, it, vi } from 'vitest'
import { copyText } from './clipboard'

describe('copyText', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('安全环境中用剪贴板接口', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    vi.stubGlobal('isSecureContext', true)
    expect(await copyText('abc')).toBe(true)
    expect(writeText).toHaveBeenCalledWith('abc')
  })

  it('http 访问（没有剪贴板接口）时用 execCommand 复制，临时文本框用后删除', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: undefined })
    let copied = ''
    document.execCommand = vi.fn(() => {
      const el = document.activeElement as HTMLTextAreaElement
      copied = el.value.slice(el.selectionStart, el.selectionEnd)
      return true
    })
    expect(await copyText('https://example.com/set-password?token=x')).toBe(true)
    expect(copied).toBe('https://example.com/set-password?token=x')
    expect(document.querySelector('textarea')).toBeNull()
  })

  it('剪贴板接口被拒绝时也退回 execCommand', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    })
    vi.stubGlobal('isSecureContext', true)
    document.execCommand = vi.fn(() => true)
    expect(await copyText('abc')).toBe(true)
    expect(document.execCommand).toHaveBeenCalledWith('copy')
  })

  it('都不能复制时返回 false', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: undefined })
    document.execCommand = vi.fn(() => false)
    expect(await copyText('abc')).toBe(false)
  })
})

/**
 * 把文字复制到剪贴板，返回是否成功。
 *
 * `navigator.clipboard` 只在安全环境（HTTPS、localhost）中存在，用局域网 IP 的 http 访问时没有，
 * 所以失败时退回到临时文本框 + `document.execCommand('copy')`。两种都失败时返回 false，
 * 调用方提示用户手动复制。
 */
export async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // 权限被拒绝等：试旧方式
    }
  }
  return legacyCopy(text)
}

function legacyCopy(text: string): boolean {
  if (typeof document === 'undefined') return false
  const active = document.activeElement as HTMLElement | null
  // 放在当前对话框内：对话框的焦点限制会把框外的焦点拉回，导致选不中文字
  const container = active?.closest<HTMLElement>('[role="dialog"]') ?? document.body
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.setAttribute('aria-hidden', 'true')
  Object.assign(textarea.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    width: '1px',
    height: '1px',
    opacity: '0',
    pointerEvents: 'none',
  })
  container.appendChild(textarea)
  try {
    textarea.focus({ preventScroll: true })
    textarea.select()
    textarea.setSelectionRange(0, text.length)
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    textarea.remove()
    active?.focus({ preventScroll: true })
  }
}

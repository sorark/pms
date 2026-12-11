/**
 * PDF を新しいタブで開く。接口需要登录凭证，不能用普通链接：先同步打开空白页（避免被拦截），
 * 取得后再跳转到 blob URL；浏览器仍然拦截时改为下载。
 */
export async function openPdf(load: () => Promise<Blob>, filename: string) {
  const tab = window.open('', '_blank')
  try {
    const url = URL.createObjectURL(await load())
    if (tab) tab.location.href = url
    else {
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      a.click()
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (e) {
    tab?.close()
    throw e
  }
}

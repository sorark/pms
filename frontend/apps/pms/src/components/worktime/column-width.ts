let probe: HTMLSpanElement | undefined

/**
 * 文字列の表示幅（px、text-sm）。画面と同じフォントで測るため隠した span で計測する
 * （canvas は日本語・中国語の代替フォントの幅が画面と合わない）。jsdom では 1 文字 14px で概算
 */
export function textWidth(text: string): number {
  if (typeof document === 'undefined' || /jsdom/i.test(navigator.userAgent)) return text.length * 14
  if (!probe) {
    probe = document.createElement('span')
    probe.className = 'text-sm'
    probe.setAttribute('aria-hidden', 'true')
    probe.style.cssText =
      'position:absolute;visibility:hidden;white-space:nowrap;left:-9999px;top:0'
    document.body.append(probe)
  }
  probe.textContent = text
  return probe.getBoundingClientRect().width
}

/**
 * 明細の表の下拉框の列幅：いちばん長い選択肢が切れずに見える幅。
 * padding は下拉框の左右の余白（表の中では px-2）・矢印との間隔（gap-1）・矢印・枠と、セルの左右の余白（px-2）の合計 + 端数
 */
export const selectColumnWidth = (labels: string[], padding = 56): string =>
  `${Math.ceil(Math.max(0, ...labels.map(textWidth)) + padding)}px`

let canvas: HTMLCanvasElement | undefined

/** 文字列の表示幅（px、text-sm = 14px）。canvas が使えない環境（jsdom）は 1 文字 14px で概算 */
export function textWidth(text: string): number {
  if (typeof document === 'undefined' || /jsdom/i.test(navigator.userAgent)) return text.length * 14
  canvas ??= document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return text.length * 14
  ctx.font = `14px ${getComputedStyle(document.body).fontFamily}`
  return ctx.measureText(text).width
}

/**
 * 明細の表の下拉框の列幅：いちばん長い選択肢が切れずに見える幅。
 * padding は下拉框の左右の余白（px-3）・矢印・間隔・枠と、セルの左右の余白（px-2）の合計
 */
export const selectColumnWidth = (labels: string[], padding = 66): string =>
  `${Math.ceil(Math.max(0, ...labels.map(textWidth)) + padding)}px`

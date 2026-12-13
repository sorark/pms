/**
 * 入力した文字を時刻（HH:mm）に：9 → 09:00、930 → 09:30、0930・9:30・9時30分 → 09:30、18 → 18:00。
 * 全角数字も可。読めなければ null
 */
export function parseTime(text: string): string | null {
  const v = text.normalize('NFKC').replace(/\s/g, '').replace(/分$/, '')
  if (!v) return null
  let h: number
  let m: number
  const sep = /^(\d{1,2})[:時.](\d{0,2})$/.exec(v)
  if (sep) {
    h = Number(sep[1])
    m = Number(sep[2] || 0)
  } else if (/^\d{1,4}$/.test(v)) {
    h = Number(v.length <= 2 ? v : v.slice(0, v.length - 2))
    m = v.length <= 2 ? 0 : Number(v.slice(-2))
  } else return null
  if (h > 23 || m > 59) return null
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/** 15 分ずつ進める / 戻す（0:00〜23:45 の範囲） */
export function stepTime(value: string, delta: number): string {
  const t = parseTime(value)
  const base = t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : 9 * 60
  const snapped = delta > 0 ? Math.floor(base / 15) * 15 + 15 : Math.ceil(base / 15) * 15 - 15
  const minutes = Math.min(Math.max(t ? snapped : base, 0), 23 * 60 + 45)
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

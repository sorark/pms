/** 業務時区（日本）の今年 */
export const tokyoYear = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', year: 'numeric' }).format(new Date())

/** 種データ用：年ごとの連番（後台の番号テーブルと同じく年が変わると 1 から） */
export function yearSequence() {
  const last = new Map<string, number>()
  return (date: string) => {
    const year = date.slice(0, 4)
    const n = (last.get(year) ?? 0) + 1
    last.set(year, n)
    return n
  }
}

/** 新規登録の連番：同じ接頭辞・年の既存番号の最大 + 1（後台の年ごとの番号テーブルに相当） */
export function nextInYear(numbers: readonly string[], prefix: string, date: string) {
  const head = `${prefix}${date.slice(0, 4)}-`
  return (
    Math.max(
      0,
      ...numbers.filter((n) => n.startsWith(head)).map((n) => Number(n.slice(head.length))),
    ) + 1
  )
}

import { db } from '@/mocks/db'

/** 振込先口座（取引先・社員の振込口座に共通の項目） */
export interface ZenginAccount {
  bankCode: string
  branchCode: string
  accountType: 'ordinary' | 'checking' | 'savings'
  accountNumber: string
  accountHolder: string
}

/**
 * 全銀データ（mock：后台 ZenginService.write と同じレコード構成。名義はカナのまま、文字コードは UTF-8）。
 * 振込元は自社情報（呼び出し側で設定済みを確認する）
 */
/** kind：21 総合振込（既定）/ 11 給与振込 */
export function zenginFile(
  date: string,
  transfers: { account: ZenginAccount; amount: string }[],
  kind: '21' | '11' = '21',
) {
  const pad = (v: string, n: number) => (v + ' '.repeat(n)).slice(0, n)
  const num = (v: string | number, n: number) => String(v).padStart(n, '0')
  const type = { ordinary: '1', checking: '2', savings: '4' } as const
  const payer = db.company.payer!
  const rows = [
    pad(
      `1${kind}0${payer.clientCode}${pad(payer.clientName, 40)}${date.slice(5, 7)}${date.slice(8)}` +
        `${payer.bankCode}${pad('', 15)}${payer.branchCode}${pad('', 15)}` +
        `${type[payer.accountType]}${payer.accountNumber}`,
      120,
    ),
  ]
  let total = 0
  for (const { account: a, amount } of transfers) {
    total += Number(amount)
    rows.push(
      pad(
        `2${a.bankCode}${pad('', 15)}${a.branchCode}${pad('', 15)}    ${type[a.accountType]}` +
          `${a.accountNumber}${pad(a.accountHolder, 30)}${num(amount, 10)}0`,
        120,
      ),
    )
  }
  rows.push(pad(`8${num(transfers.length, 6)}${num(total, 12)}`, 120), pad('9', 120))
  return rows.join('\r\n') + '\r\n'
}

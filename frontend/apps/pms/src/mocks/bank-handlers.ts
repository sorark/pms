import { http, HttpResponse } from 'msw'
import { mockError } from '@sorark/raku/mocks'
import { system } from '@/mocks/db'
import { MESSAGES } from '@/mocks/messages'
import { MOCK_BANKS, MOCK_BRANCHES, type MasterRow } from '@/mocks/bank-data'
import type { BankOption } from '@/services/banks'

const API = '*/api'
const SMALL = 'ァィゥェォッャュョヮヵヶ'
const LARGE = 'アイウエオツヤユヨワカケ'

/** 検索用の文字列（与后台 BankMaster.searchText 相同） */
const searchText = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
    .replace(/[ァィゥェォッャュョヮヵヶ]/g, (c) => LARGE[SMALL.indexOf(c)])
    .replace(/ー/g, '-')
    .replace(/\s+/g, '')

/** コード前方一致・名称・カナ・ローマ字の部分一致、完全一致のコードが先頭、最大 50 件（与后台相同） */
function search(rows: MasterRow[], keyword: string | null): BankOption[] {
  const k = searchText(keyword ?? '')
  return rows
    .filter(
      ([code, name, kana, roma]) =>
        !k ||
        code.startsWith(k) ||
        searchText(name).includes(k) ||
        searchText(kana).includes(k) ||
        roma.includes(k),
    )
    .sort((a, b) => Number(b[0] === k) - Number(a[0] === k) || a[0].localeCompare(b[0]))
    .slice(0, 50)
    .map(([code, name, kana]) => ({ code, name, kana }))
}

/**
 * 口座登録・変更申請：マスタの名称（コードがない場合は該当項目のエラー 400）。与后台 BankMaster.names 相同
 */
export function bankNames(request: Request, bankCode: string, branchCode: string) {
  const bank = MOCK_BANKS.find(([code]) => code === bankCode)
  if (!bank) return mockError(request, MESSAGES.bankNotFound, 400, 'bankCode')
  const branch = MOCK_BRANCHES[bankCode]?.find(([code]) => code === branchCode)
  if (!branch) return mockError(request, MESSAGES.branchNotFound, 400, 'branchCode')
  return { bankName: bank[1], branchName: branch[1] }
}

/** 金融機関・支店マスタの検索（登录即可） */
export const bankHandlers = [
  http.get(`${API}/banks`, ({ request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    const keyword = new URL(request.url).searchParams.get('keyword')
    return HttpResponse.json(search(MOCK_BANKS, keyword))
  }),
  http.get(`${API}/banks/:code/branches`, ({ params, request }) => {
    const denied = system.authorize(request)
    if (denied) return denied
    const keyword = new URL(request.url).searchParams.get('keyword')
    return HttpResponse.json(search(MOCK_BRANCHES[String(params.code)] ?? [], keyword))
  }),
]

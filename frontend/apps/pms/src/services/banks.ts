import { http, type RequestOptions } from '@sorark/raku/core'
import type { Option, RemoteOptions } from '@sorark/raku/pro'
import type { Schemas } from '@/api'

/** 金融機関・支店マスタの選択肢（与后台 BankOption / BranchOption 一致） */
export type BankOption = Schemas['BankOption']
export type BranchOption = Schemas['BranchOption']

/** 金融機関・支店の検索（登录即可）。コード前方一致・名称・カナ・ローマ字、最大 50 件 */
export const banksApi = {
  banks: (keyword: string, opts?: RequestOptions) =>
    http.get<BankOption[]>('/banks', { keyword }, opts),
  branches: (bankCode: string, keyword: string, opts?: RequestOptions) =>
    http.get<BranchOption[]>(`/banks/${bankCode}/branches`, { keyword }, opts),
}

type MasterOption = BankOption | BranchOption

const toOption = (o: MasterOption): Option => ({
  value: o.code,
  code: o.code,
  label: o.name,
  keywords: [o.kana],
})

/**
 * 検索結果の名称（コード → 名称）。選んだときにフォームの bankName / branchName に入れる。
 * 検索結果は queryKey ごとにキャッシュされ、キャッシュから表示したときは search が呼ばれないので、
 * 名称もコンポーネントではなくここで保持する（ダイアログを開き直しても名称が取れるように）
 */
const names = new Map<string, string>()
const branchKey = (bankCode: string, code: string) => `${bankCode}/${code}`

export const bankName = (code: string) => names.get(code) ?? ''
export const branchName = (bankCode: string, code: string) =>
  names.get(branchKey(bankCode, code)) ?? ''

/** 検索結果を選択肢にし、名称を記録する。検索の失敗は下拉框内に表示する */
function remoteOf(
  queryKey: readonly unknown[],
  find: (keyword: string, opts: RequestOptions) => Promise<MasterOption[]>,
  key: (code: string) => string,
): RemoteOptions {
  const remember = (list: MasterOption[]) => {
    list.forEach((o) => names.set(key(o.code), o.name))
    return list
  }
  return {
    queryKey,
    search: (keyword, signal) =>
      find(keyword, { signal, showError: false }).then((list) => remember(list).map(toOption)),
    // コードで検索すると完全一致が先頭
    resolve: (code, signal) =>
      find(code, { signal, showError: false }).then((list) => {
        const found = remember(list).find((o) => o.code === code)
        return found && toOption(found)
      }),
  }
}

export const bankRemoteOptions = () =>
  remoteOf(
    ['banks'],
    (keyword, opts) => banksApi.banks(keyword, opts),
    (code) => code,
  )

export const branchRemoteOptions = (bankCode: string) =>
  remoteOf(
    ['banks', bankCode, 'branches'],
    (keyword, opts) => banksApi.branches(bankCode, keyword, opts),
    (code) => branchKey(bankCode, code),
  )

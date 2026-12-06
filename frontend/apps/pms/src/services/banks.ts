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
 * 検索結果を選択肢にし、名称を names に記録する（選んだときにフォームの bankName / branchName に入れる）。
 * 検索の失敗は下拉框内に表示する
 */
function remoteOf(
  queryKey: readonly unknown[],
  find: (keyword: string, opts: RequestOptions) => Promise<MasterOption[]>,
  names: Map<string, string>,
): RemoteOptions {
  const remember = (list: MasterOption[]) => {
    list.forEach((o) => names.set(o.code, o.name))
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

export const bankRemoteOptions = (names: Map<string, string>) =>
  remoteOf(['banks'], (keyword, opts) => banksApi.banks(keyword, opts), names)

export const branchRemoteOptions = (bankCode: string, names: Map<string, string>) =>
  remoteOf(
    ['banks', bankCode, 'branches'],
    (keyword, opts) => banksApi.branches(bankCode, keyword, opts),
    names,
  )

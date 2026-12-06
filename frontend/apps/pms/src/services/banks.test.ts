import { useAuthStore } from '@sorark/raku/core'
import { bankRemoteOptions, banksApi, branchRemoteOptions } from '@/services/banks'

beforeEach(() => {
  useAuthStore.getState().setAuth('mock-token-u-viewer', {
    id: 'u-viewer',
    username: 'viewer',
    name: 'viewer',
    roles: [],
    permissions: [],
  })
})

const signal = new AbortController().signal

describe('金融機関・支店マスタ（mock）', () => {
  it('コード・名称（全角英字）・平仮名・ローマ字で検索、コードの完全一致が先頭', async () => {
    expect((await banksApi.banks('')).map((b) => b.code)[0]).toBe('0001')
    expect((await banksApi.banks('0005'))[0]).toMatchObject({ name: '三菱ＵＦＪ銀行' })
    expect((await banksApi.banks('ufj')).map((b) => b.code)).toContain('0005')
    expect((await banksApi.banks('ゆうちょ'))[0].code).toBe('9900')
    expect((await banksApi.banks('Mizuho')).map((b) => b.code)).toContain('0001')
  })

  it('支店は選んだ金融機関の中から', async () => {
    expect((await banksApi.branches('0005', 'しぶや')).map((b) => b.code)).toEqual(['135'])
    expect(await banksApi.branches('9999', '')).toEqual([])
  })

  it('選択肢は「コード + 名称」、選んだ名称を記録し、コードから名称を取れる', async () => {
    const names = new Map<string, string>()
    const options = await bankRemoteOptions(names).search('みずほ', signal)
    expect(options[0]).toMatchObject({ value: '0001', code: '0001', label: 'みずほ銀行' })
    expect(names.get('0001')).toBe('みずほ銀行')
    const branch = await branchRemoteOptions('9900', new Map()).resolve!('018', signal)
    expect(branch).toMatchObject({ value: '018', label: '〇一八' })
  })
})

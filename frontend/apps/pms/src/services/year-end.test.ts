import { useAuthStore, type ApiError } from '@sorark/raku/core'
import { approvalsApi } from '@sorark/raku/system'
import { yearEndApi } from '@/services/year-end'
import { yearEndFormSchema, type YearEndFormInput } from '@/types/year-end'

function loginAs(username: string) {
  useAuthStore.getState().setAuth(`mock-token-u-${username}`, {
    id: `u-${username}`,
    username,
    name: username,
    roles: [],
    permissions: [],
  })
}

async function fails(promise: Promise<unknown>) {
  try {
    await promise
  } catch (e) {
    return e as ApiError
  }
  throw new Error('expected an error')
}

const spouse = { name: '中村 健', relation: 'spouse', birthDate: '1990-04-01', income: '' } as const
const form = (patch: Partial<YearEndFormInput> = {}) =>
  yearEndFormSchema.parse({ dependents: [], ...patch })

describe('年末調整の申告', () => {
  it('表单检查：配偶者は 1 人、円は小数不可、生年月日は未来不可', () => {
    const paths = (v: YearEndFormInput) =>
      yearEndFormSchema.safeParse(v).error?.issues.map((i) => i.path.join('.')) ?? []
    expect(paths({ dependents: [spouse, spouse] })).toEqual(['dependents.1.relation'])
    expect(paths({ dependents: [], lifeNewGeneral: '100.5' })).toEqual(['lifeNewGeneral'])
    expect(paths({ dependents: [{ ...spouse, birthDate: '2999-01-01' }] })).toEqual([
      'dependents.0.birthDate',
    ])
  })

  it('本人が入力・提出し、人事が承認すると確定。翌年は扶養親族を引き継ぐ', async () => {
    loginAs('member')
    const empty = await yearEndApi.mine(2026)
    expect(empty).toMatchObject({ id: null, status: 'open', editable: true })
    expect((await fails(yearEndApi.submit(empty.employeeId, 2026, null))).message).toContain('保存')

    const saved = await yearEndApi.save(
      empty.employeeId,
      2026,
      form({ dependents: [spouse], lifeNewGeneral: '80000' }),
    )
    expect(saved).toMatchObject({ lifeNewGeneral: '80000', status: 'open' })
    expect(saved.dependents[0]).toMatchObject({ relation: 'spouse', livingTogether: true })

    const request = await yearEndApi.submit(saved.employeeId, 2026, saved.version)
    const pending = await yearEndApi.mine(2026)
    expect(pending).toMatchObject({ status: 'pending', editable: false })
    expect((await fails(yearEndApi.save(saved.employeeId, 2026, form()))).status).toBe(409)

    loginAs('hr')
    const detail = await approvalsApi.detail(request.id)
    await approvalsApi.act(request.id, 'approve', { version: detail.request.version })
    const confirmed = await yearEndApi.detail(saved.id!)
    expect(confirmed).toMatchObject({ status: 'confirmed', reopenable: true })

    loginAs('member')
    expect(await yearEndApi.mine(2027)).toMatchObject({ id: null, previousCopied: true })
  })

  it('他人の申告は人事だけ。BP は対象外', async () => {
    loginAs('hr')
    const { list } = await yearEndApi.list({ year: 2026, pageSize: 100 })
    expect(list.every((r) => r.employeeType === 'regular' || r.employeeType === 'contract')).toBe(
      true,
    )
    const other = list.find((r) => r.employeeId !== 'e-E0002')!
    loginAs('member')
    expect((await fails(yearEndApi.ofEmployee(other.employeeId, 2026))).status).toBe(403)
    loginAs('bp')
    expect((await fails(yearEndApi.mine(2026))).status).toBe(400)
  })
})

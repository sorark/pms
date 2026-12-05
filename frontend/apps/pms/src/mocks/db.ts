import { createSystemMocks, mockError, seeded } from '@sorark/raku/mocks'
import type { Dept } from '@/types/dept'
import type { BankAccount, BankAccountChange, BankAccountSnapshot } from '@/types/bank-account'
import type {
  Employee,
  EmployeeType,
  Gender,
  ProfileChange,
  ProfileSnapshot,
} from '@/types/employee'
import { MESSAGES } from '@/mocks/messages'
import type { Position } from '@/types/position'

const view = { 'zh-CN': '查看', ja: '閲覧', en: 'View' }
const hrStep = { 'zh-CN': '人事负责人', ja: '人事担当', en: 'HR' }

/** 申請時の現在値（与后台 ProfileSnapshot / BankAccountSnapshot 相同的项目） */
export const profileSnapshot = (e: Employee): ProfileSnapshot => ({
  name: e.name,
  nameKana: e.nameKana,
  nameRomaji: e.nameRomaji ?? null,
  gender: e.gender ?? null,
  birthDate: e.birthDate ?? null,
})
export const bankSnapshot = (a?: BankAccount): BankAccountSnapshot | null =>
  a
    ? {
        bankCode: a.bankCode,
        bankName: a.bankName,
        branchCode: a.branchCode,
        branchName: a.branchName,
        accountType: a.accountType,
        accountNumber: a.accountNumber,
        accountHolder: a.accountHolder,
      }
    : null
/** snapshot の項目がすべて同じか */
export const sameValues = (
  snapshot: object | null,
  values: Record<string, unknown> | null,
): boolean =>
  !snapshot || !values
    ? snapshot === values
    : Object.entries(snapshot).every(([k, v]) => (v ?? null) === (values[k] ?? null))
const edit = { 'zh-CN': '编辑', ja: '編集', en: 'Edit' }

/** 登录与系统管理接口由框架模拟；数据与后台演示数据（DemoDataInitializer）一致 */
export const system = createSystemMocks({
  currencies: ['JPY'],
  permissionGroups: [
    {
      code: 'employee',
      label: { 'zh-CN': '社员管理', ja: '社員管理', en: 'Employees' },
      permissions: [
        { code: 'employee:view', label: view },
        { code: 'employee:edit', label: edit },
        {
          code: 'employee:bank',
          label: { 'zh-CN': '振込口座', ja: '振込口座', en: 'Bank account' },
        },
      ],
    },
    {
      code: 'dept',
      label: { 'zh-CN': '部门管理', ja: '部署管理', en: 'Departments' },
      permissions: [{ code: 'dept:edit', label: edit }],
    },
    {
      code: 'position',
      label: { 'zh-CN': '职务管理', ja: '役職管理', en: 'Positions' },
      permissions: [{ code: 'position:edit', label: edit }],
    },
  ],
  roles: [
    {
      code: 'manager',
      name: '人事担当',
      description: '社員・部署・役職を管理できる',
      permissions: [
        'employee:view',
        'employee:edit',
        'employee:bank',
        'dept:edit',
        'position:edit',
        'system:user:view',
      ],
    },
    {
      code: 'viewer',
      name: '閲覧者',
      description: '社員を閲覧のみ',
      permissions: ['employee:view'],
    },
  ],
  users: [
    { username: 'hr', password: 'viewer123', name: '佐藤 花子', roles: ['manager'] },
    { username: 'viewer', password: 'viewer123', name: '田中 健太', roles: ['viewer'] },
  ],
  // 社員情報変更申請（与后台 ProfileChangeApproval / BankAccountChangeApproval 一致）
  approvalTypes: [
    {
      type: 'employee.profile',
      name: { 'zh-CN': '姓名等变更', ja: '氏名等変更', en: 'Name / personal details change' },
      viewPermission: 'employee:edit',
      route: () => [{ name: hrStep, permission: 'employee:edit' }],
      onApproved: (payload, request, { snapshot }) => {
        const p = payload as unknown as ProfileChange
        const employee = db.employees.find((e) => e.id === p.employeeId)
        if (!employee) return mockError(request, MESSAGES.employeeNotFound, 404)
        // 申請後に人事担当が変更していた場合は反映しない
        if (!sameValues(profileSnapshot(employee), snapshot))
          return mockError(request, MESSAGES.approvalTargetChanged, 409)
        Object.assign(employee, {
          name: p.name,
          nameKana: p.nameKana,
          nameRomaji: p.nameRomaji ?? null,
          gender: p.gender ?? null,
          birthDate: p.birthDate ?? null,
          version: employee.version + 1,
          ...system.touched(request),
        })
      },
    },
    {
      type: 'employee.bankAccount',
      name: { 'zh-CN': '振込口座变更', ja: '振込口座変更', en: 'Bank account change' },
      viewPermission: 'employee:bank',
      route: () => [{ name: hrStep, permission: 'employee:bank' }],
      onApproved: (payload, request, { snapshot }) => {
        const { employeeId, reason: _, ...values } = payload as unknown as BankAccountChange
        const account = db.bankAccounts.find((a) => a.employeeId === employeeId)
        if (!sameValues(bankSnapshot(account), snapshot))
          return mockError(request, MESSAGES.approvalTargetChanged, 409)
        // 本人の申請なので「口座が変更された」通知は送らない
        if (account)
          Object.assign(account, values, { version: account.version + 1 }, system.touched(request))
        else
          db.bankAccounts.push({
            id: `ba-new-${db.nextId++}`,
            employeeId,
            ...values,
            version: 0,
            ...system.created(request),
            ...system.touched(request),
          })
      },
    },
  ],
})

const DEPTS: [code: string, name: string, parent: string | null, sort: number][] = [
  ['HQ', '本社', null, 0],
  ['ADM', '管理部', 'HQ', 1],
  ['SALES', '営業部', 'HQ', 2],
  ['DEV', '開発本部', 'HQ', 3],
  ['DEV1', '開発第一部', 'DEV', 1],
  ['DEV2', '開発第二部', 'DEV', 2],
]
const POSITIONS: [code: string, name: string, sort: number][] = [
  ['P10', '部長', 10],
  ['P20', '課長', 20],
  ['P30', '主任', 30],
  ['P40', '一般', 40],
]
type DemoEmployee = [
  code: string,
  type: EmployeeType,
  name: string,
  kana: string,
  romaji: string,
  gender: Gender,
  dept: string,
  position: string | null,
  hireDate: string,
  retireDate: string | null,
  company: string | null,
  station: string,
]
const EMPLOYEES: DemoEmployee[] = [
  [
    'E0001',
    'regular',
    '山田 太郎',
    'ヤマダ タロウ',
    'Taro Yamada',
    'male',
    'DEV',
    'P10',
    '2010-04-01',
    null,
    null,
    '渋谷',
  ],
  [
    'E0002',
    'regular',
    '佐藤 花子',
    'サトウ ハナコ',
    'Hanako Sato',
    'female',
    'ADM',
    'P10',
    '2012-04-01',
    null,
    null,
    '新宿',
  ],
  [
    'E0003',
    'regular',
    '鈴木 一郎',
    'スズキ イチロウ',
    'Ichiro Suzuki',
    'male',
    'DEV1',
    'P20',
    '2015-04-01',
    null,
    null,
    '品川',
  ],
  [
    'E0004',
    'regular',
    '高橋 美咲',
    'タカハシ ミサキ',
    'Misaki Takahashi',
    'female',
    'DEV2',
    'P20',
    '2016-04-01',
    null,
    null,
    '池袋',
  ],
  [
    'E0005',
    'regular',
    '田中 健太',
    'タナカ ケンタ',
    'Kenta Tanaka',
    'male',
    'DEV1',
    'P30',
    '2018-04-01',
    null,
    null,
    '目黒',
  ],
  [
    'E0006',
    'regular',
    '伊藤 さくら',
    'イトウ サクラ',
    'Sakura Ito',
    'female',
    'SALES',
    'P20',
    '2017-10-01',
    null,
    null,
    '恵比寿',
  ],
  [
    'E0007',
    'regular',
    '渡辺 翔',
    'ワタナベ ショウ',
    'Sho Watanabe',
    'male',
    'DEV2',
    'P40',
    '2021-04-01',
    null,
    null,
    '中野',
  ],
  [
    'E0008',
    'regular',
    '中村 愛',
    'ナカムラ アイ',
    'Ai Nakamura',
    'female',
    'DEV1',
    'P40',
    '2022-04-01',
    null,
    null,
    '大崎',
  ],
  [
    'E0009',
    'contract',
    '小林 大輔',
    'コバヤシ ダイスケ',
    'Daisuke Kobayashi',
    'male',
    'DEV2',
    'P40',
    '2023-07-01',
    null,
    null,
    '五反田',
  ],
  [
    'E0010',
    'contract',
    '加藤 由美',
    'カトウ ユミ',
    'Yumi Kato',
    'female',
    'ADM',
    'P40',
    '2024-01-15',
    null,
    null,
    '大井町',
  ],
  [
    'E0011',
    'regular',
    '木村 優子',
    'キムラ ユウコ',
    'Yuko Kimura',
    'female',
    'SALES',
    'P40',
    '2019-04-01',
    '2025-03-31',
    null,
    '田町',
  ],
  [
    'F0001',
    'freelance',
    '吉田 拓也',
    'ヨシダ タクヤ',
    'Takuya Yoshida',
    'male',
    'DEV1',
    null,
    '2024-04-01',
    null,
    null,
    '武蔵小杉',
  ],
  [
    'B0001',
    'partner',
    '山本 直樹',
    'ヤマモト ナオキ',
    'Naoki Yamamoto',
    'male',
    'DEV1',
    null,
    '2025-01-06',
    null,
    '株式会社テックパートナーズ',
    '川崎',
  ],
  [
    'B0002',
    'partner',
    '松本 恵',
    'マツモト メグミ',
    'Megumi Matsumoto',
    'female',
    'DEV2',
    null,
    '2025-04-01',
    null,
    '株式会社テックパートナーズ',
    '横浜',
  ],
  [
    'B0003',
    'partner',
    '井上 亮',
    'イノウエ リョウ',
    'Ryo Inoue',
    'male',
    'DEV2',
    null,
    '2025-10-01',
    null,
    '有限会社システムワークス',
    '大宮',
  ],
  [
    'B0004',
    'partner',
    '林 正人',
    'ハヤシ マサト',
    'Masato Hayashi',
    'male',
    'DEV1',
    null,
    '2024-01-09',
    '2025-06-30',
    '有限会社システムワークス',
    '千葉',
  ],
]
/** 关联了登录账号的社員 */
const ACCOUNTS: Record<string, string> = { E0002: 'hr', E0005: 'viewer' }

const pad = (n: number) => String(n).padStart(2, '0')

/** 业务时区（日本）的今天 */
export const today = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date())

export const employeeStatus = (retireDate?: string | null) =>
  retireDate && retireDate < today() ? ('retired' as const) : ('active' as const)

function seed() {
  const depts: Dept[] = []
  for (const [code, name, parent, sort] of DEPTS) {
    depts.push({
      id: `d-${code}`,
      parentId: parent ? `d-${parent}` : null,
      code,
      name,
      sort,
      version: 0,
      ...seeded(),
    })
  }
  const positions: Position[] = POSITIONS.map(([code, name, sort]) => ({
    id: `p-${code}`,
    code,
    name,
    sort,
    version: 0,
    ...seeded(),
  }))
  const employees: Employee[] = EMPLOYEES.map(
    (
      [
        code,
        type,
        name,
        kana,
        romaji,
        gender,
        dept,
        position,
        hireDate,
        retireDate,
        company,
        station,
      ],
      i,
    ) => {
      const internal = company === null
      const username = ACCOUNTS[code] ?? null
      return {
        id: `e-${code}`,
        code,
        type,
        name,
        nameKana: kana,
        nameRomaji: romaji,
        gender,
        // 与后台相同的规则生成
        birthDate:
          type === 'regular' ? `${1980 + ((i * 2) % 20)}-${pad((i % 12) + 1)}-${pad(i + 1)}` : null,
        deptId: `d-${dept}`,
        positionId: position ? `p-${position}` : null,
        company,
        hireDate,
        retireDate,
        status: employeeStatus(retireDate),
        email: internal ? `${romaji.toLowerCase().replace(' ', '.')}@example.com` : null,
        phone: `090-0000-${String(i + 1).padStart(4, '0')}`,
        postalCode: internal ? '105-0011' : null,
        address: internal ? '東京都港区芝公園4-2-8' : null,
        nearestStation: station,
        userId: username ? `u-${username}` : null,
        username,
        note: null,
        version: 0,
        ...seeded(),
      }
    },
  )
  // 振込口座：先頭の 6 人（与后台演示数据相同）
  const banks: [string, string, string, string][] = [
    ['0001', 'みずほ銀行', '001', '東京営業部'],
    ['0005', '三菱ＵＦＪ銀行', '135', '渋谷支店'],
    ['0009', '三井住友銀行', '220', '新宿支店'],
    ['9900', 'ゆうちょ銀行', '018', '〇一八店'],
  ]
  const bankAccounts: BankAccount[] = employees.slice(0, 6).map((e, i) => {
    const [bankCode, bankName, branchCode, branchName] = banks[i % banks.length]
    return {
      id: `ba-${e.code}`,
      employeeId: e.id,
      bankCode,
      bankName,
      branchCode,
      branchName,
      accountType: 'ordinary',
      accountNumber: String(1234560 + i).padStart(7, '0'),
      accountHolder: e.nameKana,
      version: 0,
      ...seeded(),
    }
  })
  return { depts, positions, employees, bankAccounts }
}

export const db = {
  ...seed(),
  nextId: 1,
  reset() {
    Object.assign(this, seed(), { nextId: 1 })
    system.reset()
  },
}

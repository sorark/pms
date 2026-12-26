import { createApprovalMenuItems } from '../system/approval-menu'
import { filterMenu, findMenuTrail, menuItemMatches, type MenuItem } from './menu'

const menu: MenuItem[] = [
  {
    title: 'menu.finance',
    children: [
      { title: 'menu.receivables', to: '/receivables', match: ['/payments'] },
      { title: 'menu.invoices', to: '/invoices' },
    ],
  },
]

describe('菜单的 match', () => {
  it('match 的路径及其下级也属于该菜单项（高亮・面包屑）', () => {
    const item = menu[0].children![0]
    expect(menuItemMatches(item, '/receivables')).toBe(true)
    expect(menuItemMatches(item, '/payments')).toBe(true)
    expect(menuItemMatches(item, '/payments/1')).toBe(true)
    expect(menuItemMatches(item, '/payments-x')).toBe(false)
    expect(findMenuTrail('/payments/new', menu).map((i) => i.title)).toEqual([
      'menu.finance',
      'menu.receivables',
    ])
    expect(findMenuTrail('/invoices', menu).map((i) => i.title)).toEqual([
      'menu.finance',
      'menu.invoices',
    ])
  })
})

describe('菜单的权限', () => {
  const canWith = (perms: string[]) => (p?: string) => !p || perms.includes(p)
  const approvals: MenuItem[] = [
    {
      title: 'approvals',
      children: createApprovalMenuItems({ approverPermissions: ['a:approve', 'b:approve'] }),
    },
  ]
  const titles = (perms: string[]) =>
    filterMenu(approvals, canWith(perms))[0].children!.map((i) => i.title)

  it('anyPermission：有其中任一权限即显示「待我承认」，「我的申请」全员显示', () => {
    expect(titles([])).toEqual(['approval.menu.mine'])
    expect(titles(['b:approve'])).toEqual(['approval.menu.inbox', 'approval.menu.mine'])
  })

  it('不指定承认权限时「待我承认」全员显示（兼容）', () => {
    const items = filterMenu([{ title: 'x', children: createApprovalMenuItems() }], canWith([]))
    expect(items[0].children!.map((i) => i.title)).toEqual([
      'approval.menu.inbox',
      'approval.menu.mine',
    ])
  })
})

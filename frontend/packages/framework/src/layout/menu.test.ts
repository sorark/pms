import { findMenuTrail, menuItemMatches, type MenuItem } from './menu'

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

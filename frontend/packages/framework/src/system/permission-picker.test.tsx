import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PermissionPicker } from './components'
import type { PermissionGroup } from './types'

const group = (code: string, label: string, section?: string | null): PermissionGroup => ({
  code,
  label,
  section,
  permissions: [{ code: `${code}:view`, label: '查看' }],
})

describe('PermissionPicker', () => {
  it('按分类加小标题，连续的同一分类合为一节；没有分类的组不加标题', async () => {
    const onChange = vi.fn()
    render(
      <PermissionPicker
        groups={[
          group('a', '甲', '业务'),
          group('b', '乙', '业务'),
          group('c', '丙', null),
          group('system:user', '用户', '系统管理'),
        ]}
        value={['a:view']}
        onChange={onChange}
      />,
    )
    const business = screen.getByRole('region', { name: '业务' })
    expect(within(business).getByRole('heading', { name: '业务' })).toBeInTheDocument()
    expect(
      within(business)
        .getAllByRole('group')
        .map((g) => g.getAttribute('aria-label')),
    ).toEqual(['甲', '乙'])
    expect(
      within(screen.getByRole('region', { name: '系统管理' })).getByRole('group', { name: '用户' }),
    ).toBeInTheDocument()
    expect(screen.getAllByRole('heading')).toHaveLength(2)

    await userEvent.click(within(screen.getByRole('group', { name: '乙' })).getByRole('checkbox'))
    expect(onChange).toHaveBeenCalledWith(['a:view', 'b:view'])
  })
})

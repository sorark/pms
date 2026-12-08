import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { SearchForm } from './search-form'

/** 条件放在状态中（相当于 URL），列表的 queryKey 随条件变化 */
function ListPage({ fetchList }: { fetchList: (keyword?: string) => Promise<string> }) {
  const [values, setValues] = useState<{ keyword?: string }>({})
  const { data } = useQuery({
    queryKey: ['list', values],
    queryFn: () => fetchList(values.keyword),
    staleTime: 30_000,
  })
  return (
    <>
      <SearchForm
        fields={[{ name: 'keyword', label: '关键字' }]}
        values={values}
        onSearch={(v) => setValues(v)}
      />
      <p>结果：{data}</p>
    </>
  )
}

describe('SearchForm', () => {
  it('条件不变再点查询也重新取得数据（缓存未过期时也取最新）', async () => {
    let version = 0
    const fetchList = vi.fn(async (keyword?: string) => `${keyword ?? '全部'}-${++version}`)
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ListPage fetchList={fetchList} />
      </QueryClientProvider>,
    )
    expect(await screen.findByText('结果：全部-1')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: '查询' }))
    expect(await screen.findByText('结果：全部-2')).toBeInTheDocument()

    // 换条件：只取新条件的数据
    await userEvent.type(screen.getByLabelText('关键字'), 'abc')
    await userEvent.click(screen.getByRole('button', { name: '查询' }))
    expect(await screen.findByText('结果：abc-3')).toBeInTheDocument()
    // 回到之前的条件：即使有缓存也取最新
    await userEvent.clear(screen.getByLabelText('关键字'))
    await userEvent.click(screen.getByRole('button', { name: '查询' }))
    expect(await screen.findByText('结果：全部-4')).toBeInTheDocument()
    await waitFor(() => expect(fetchList).toHaveBeenCalledTimes(4))
  })
})

describe('SearchForm 的下拉框', () => {
  const fields = [
    {
      name: 'dept',
      label: '部门',
      type: 'select' as const,
      options: [
        { value: 'd1', code: 'BD', label: '事业推进部' },
        { value: 'd2', code: 'ADMIN01', label: '总务部' },
      ],
    },
  ]

  it('选中的值不按列表的 code 列宽对齐（不留多余空白），未选时显示「全部」', () => {
    const { rerender } = render(
      <SearchForm fields={fields} values={{ dept: 'd1' }} onSearch={() => {}} />,
    )
    const trigger = screen.getByRole('combobox', { name: '部门' })
    expect(trigger).toHaveTextContent('BD')
    expect(trigger).toHaveTextContent('事业推进部')
    expect(trigger.querySelector('[style*="min-width"]')).toBeNull()

    rerender(<SearchForm fields={fields} values={{}} onSearch={() => {}} />)
    expect(screen.getByRole('combobox', { name: '部门' })).toHaveTextContent('全部')
  })

  it('文字输入为 2 列宽，下拉框为 1 列宽（内容过长时在框内省略）', () => {
    render(
      <SearchForm
        fields={[{ name: 'keyword', label: '关键字' }, ...fields]}
        values={{}}
        onSearch={() => {}}
      />,
    )
    expect(screen.getByText('关键字').parentElement).toHaveClass('sm:w-[26.75rem]')
    expect(screen.getByText('部门').parentElement).toHaveClass('sm:w-52')
    expect(screen.getByRole('combobox', { name: '部门' })).toHaveClass('min-w-0')
  })
})

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { z } from 'zod'
import { SchemaForm } from './schema-form'

const schema = z.object({
  name: z.string().min(2, '至少 2 个字符'),
  email: z.email('邮箱格式不正确'),
  enabled: z.boolean(),
})

function setup(onSubmit = vi.fn()) {
  render(
    <SchemaForm
      schema={schema}
      defaultValues={{ name: '', email: '', enabled: false }}
      fields={[
        { name: 'name', label: '姓名' },
        { name: 'email', label: '邮箱' },
        { name: 'enabled', label: '启用', type: 'switch' },
      ]}
      onSubmit={onSubmit}
      footer={<button type="submit">提交</button>}
    />,
  )
  return { onSubmit, user: userEvent.setup() }
}

describe('SchemaForm', () => {
  it('校验失败时显示 zod 错误信息，不触发提交', async () => {
    const { onSubmit, user } = setup()
    await user.type(screen.getByLabelText('姓名'), 'a')
    await user.type(screen.getByLabelText('邮箱'), 'bad')
    await user.click(screen.getByRole('button', { name: '提交' }))
    expect(await screen.findByText('至少 2 个字符')).toBeInTheDocument()
    expect(screen.getByText('邮箱格式不正确')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('校验通过后提交解析后的值', async () => {
    const { onSubmit, user } = setup()
    await user.type(screen.getByLabelText('姓名'), '张三')
    await user.type(screen.getByLabelText('邮箱'), 'z@example.com')
    await user.click(screen.getByRole('switch'))
    await user.click(screen.getByRole('button', { name: '提交' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0]).toEqual({
      name: '张三',
      email: 'z@example.com',
      enabled: true,
    })
  })
})

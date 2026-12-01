import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { z } from 'zod'
import { ApiError } from '../../core/request'
import { SchemaForm } from './schema-form'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), dismiss: vi.fn() } }))

// 项目间检查：日期范围指定 path（显示在结束日期下），「至少填一项」不指定 path（表单级）
const schema = z
  .object({
    phone: z.string(),
    email: z.string(),
    from: z.string(),
    to: z.string(),
  })
  .refine((v) => v.phone || v.email, { message: '电话和邮箱至少填写一项' })
  .refine((v) => !v.from || !v.to || v.from <= v.to, {
    message: '结束日期不能早于开始日期',
    path: ['to'],
  })

function setup(onSubmit: () => unknown = vi.fn()) {
  render(
    <SchemaForm
      schema={schema}
      defaultValues={{ phone: '', email: '', from: '', to: '' }}
      fields={[
        { name: 'phone', label: '电话' },
        { name: 'email', label: '邮箱' },
        { name: 'from', label: '开始' },
        { name: 'to', label: '结束' },
      ]}
      onSubmit={onSubmit}
      footer={<button type="submit">提交</button>}
    />,
  )
  return { onSubmit, user: userEvent.setup() }
}

describe('SchemaForm 表单级错误', () => {
  afterEach(() => vi.mocked(toast.dismiss).mockClear())

  it('不属于某一项的错误显示在表单上方，修改后消失；指定 path 的显示在该项下', async () => {
    const onSubmit = vi.fn()
    const { user } = setup(onSubmit)
    await user.type(screen.getByLabelText('开始'), '2026-12-10')
    await user.type(screen.getByLabelText('结束'), '2026-12-01')
    await user.click(screen.getByRole('button', { name: '提交' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('电话和邮箱至少填写一项')
    expect(screen.getByLabelText('结束')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('结束日期不能早于开始日期')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()

    // 提交后再修改时重新校验：填写电话后表单级错误消失
    await user.type(screen.getByLabelText('电话'), '090')
    await waitFor(() =>
      expect(screen.queryByText('电话和邮箱至少填写一项')).not.toBeInTheDocument(),
    )
  })

  it('后台未指定字段的业务错误显示在表单上方（关闭重复的提示），再次提交成功后消失', async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('该时间段已被预约', 409, 'error.reserved'))
      .mockResolvedValueOnce(undefined)
    const { user } = setup(onSubmit)
    await user.type(screen.getByLabelText('电话'), '090')
    await user.click(screen.getByRole('button', { name: '提交' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('该时间段已被预约')
    expect(toast.dismiss).toHaveBeenCalledWith('该时间段已被预约')

    await user.click(screen.getByRole('button', { name: '提交' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })

  it('后台字段错误中表单里没有的字段显示在表单上方；乐观锁冲突仍由请求层提示', async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError('输入有误', 400, 'error.validation', {
          email: '邮箱已存在',
          deptId: '部门不存在',
        }),
      )
      .mockRejectedValueOnce(new ApiError('数据已被他人修改', 409, 'error.optimisticLock'))
    const { user } = setup(onSubmit)
    await user.type(screen.getByLabelText('邮箱'), 'a@example.com')
    await user.click(screen.getByRole('button', { name: '提交' }))

    expect(await screen.findByText('邮箱已存在')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('部门不存在')

    await user.click(screen.getByRole('button', { name: '提交' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(toast.dismiss).not.toHaveBeenCalled()
  })
})

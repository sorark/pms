import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { z } from 'zod'
import { ApiError } from '../core/request'
import { ModalForm } from './modal-form'

const schema = z.object({
  name: z.string().min(2, '至少 2 个字符'),
  level: z.enum(['a', 'b']),
  enabled: z.boolean(),
  remark: z.string().optional(),
})

function setup(onSubmit: (v: z.output<typeof schema>) => unknown = vi.fn()) {
  render(
    <ModalForm
      title="新建"
      trigger={<button type="button">打开</button>}
      confirm
      schema={schema}
      defaultValues={{ name: '', level: 'b', enabled: true }}
      fields={[
        { name: 'name', label: '名称' },
        {
          name: 'level',
          label: '等级',
          type: 'radio',
          options: [
            { value: 'a', code: 'A', label: '重点' },
            { value: 'b', code: 'B', label: '普通' },
          ],
        },
        { name: 'enabled', label: '启用', type: 'switch' },
        { name: 'remark', label: '备注', type: 'textarea' },
      ]}
      onSubmit={onSubmit}
    />,
  )
  return { onSubmit, user: userEvent.setup() }
}

describe('ModalForm confirm', () => {
  it('校验通过后显示确认画面，返回修改保留输入，确定后才提交', async () => {
    const onSubmit = vi.fn()
    const { user } = setup(onSubmit)
    await user.click(screen.getByRole('button', { name: '打开' }))

    // 校验不通过时停留在输入画面
    await user.click(screen.getByRole('button', { name: '下一步' }))
    expect(await screen.findByText('至少 2 个字符')).toBeInTheDocument()

    await user.type(screen.getByLabelText('名称'), '测试')
    await user.click(screen.getByRole('button', { name: '下一步' }))

    // 确认画面：只读显示，选项显示编码 + 名称，开关显示是/否，空值显示 -
    const dialog = screen.getByRole('dialog')
    expect(await screen.findByText('请确认以下内容，无误后点击「确定」。')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: '名称' })).not.toBeInTheDocument()
    const term = (label: string) =>
      [...dialog.querySelectorAll('dt')].find((dt) => dt.textContent === label)!.nextElementSibling!
        .textContent
    expect(term('名称')).toBe('测试')
    expect(term('等级')).toBe('B 普通')
    expect(term('启用')).toBe('是')
    expect(term('备注')).toBe('-')
    expect(onSubmit).not.toHaveBeenCalled()

    // 返回修改：输入值保留
    await user.click(screen.getByRole('button', { name: '返回修改' }))
    expect(screen.getByLabelText('名称')).toHaveValue('测试')
    await user.click(screen.getByRole('button', { name: '下一步' }))
    await user.click(await screen.findByRole('button', { name: '确定' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ name: '测试', level: 'b', enabled: true })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    // 再次打开从输入画面开始
    await user.click(screen.getByRole('button', { name: '打开' }))
    expect(screen.getByRole('button', { name: '下一步' })).toBeInTheDocument()
  })

  it('后台返回字段错误时回到输入画面，显示在该字段下', async () => {
    const { user } = setup(() =>
      Promise.reject(new ApiError('名称已存在', 409, 'error.exists', { name: '名称已存在' })),
    )
    await user.click(screen.getByRole('button', { name: '打开' }))
    await user.type(screen.getByLabelText('名称'), '重复')
    await user.click(screen.getByRole('button', { name: '下一步' }))
    await user.click(await screen.findByRole('button', { name: '确定' }))

    expect(await screen.findByText('名称已存在')).toBeInTheDocument()
    expect(screen.getByLabelText('名称')).toHaveValue('重复')
    await waitFor(() => expect(screen.getByLabelText('名称')).toHaveFocus())
    expect(screen.getByRole('button', { name: '下一步' })).toBeInTheDocument()
  })
})

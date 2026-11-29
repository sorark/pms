import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConfirmButton } from './confirm-button'

describe('ConfirmButton', () => {
  it('确认后等待异步完成再关闭', async () => {
    const user = userEvent.setup()
    let resolve!: () => void
    const onConfirm = vi.fn(() => new Promise<void>((r) => (resolve = r)))
    render(
      <ConfirmButton title="确认删除？" onConfirm={onConfirm}>
        删除
      </ConfirmButton>,
    )
    await user.click(screen.getByRole('button', { name: '删除' }))
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '确定' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    // 进行中：弹窗保持打开、按钮 loading
    expect(screen.getByRole('button', { name: '确定' })).toBeDisabled()
    resolve()
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
  })
})

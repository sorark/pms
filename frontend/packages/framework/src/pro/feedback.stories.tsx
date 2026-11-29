import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { toast } from 'sonner'
import { z } from 'zod'
import { Button } from '../ui/button'
import { ConfirmButton } from './confirm-button'
import { DrawerForm, ModalForm } from './modal-form'
import { StatusTag } from './status-tag'
import { Upload } from './upload'

const meta = { title: 'Pro/Feedback', tags: ['autodocs'] } satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const schema = z.object({ title: z.string().min(1, '必填'), note: z.string().optional() })
const fields = [
  { name: 'title' as const, label: '标题' },
  { name: 'note' as const, label: '备注', type: 'textarea' as const },
]

export const Modal: Story = {
  render: () => (
    <div className="flex gap-2">
      <ModalForm
        title="弹窗表单"
        trigger={<Button>打开弹窗</Button>}
        schema={schema}
        fields={fields}
        onSubmit={async (v) => {
          await wait(800)
          toast.success(`提交：${v.title}`)
        }}
      />
      <DrawerForm
        title="抽屉表单"
        trigger={<Button variant="outline">打开抽屉</Button>}
        schema={schema}
        fields={fields}
        onSubmit={() => wait(800)}
      />
    </div>
  ),
}

export const Confirm: Story = {
  render: () => (
    <ConfirmButton
      variant="destructive"
      danger
      title="确认删除？"
      description="删除后不可恢复"
      onConfirm={async () => {
        await wait(800)
        toast.success('已删除')
      }}
    >
      删除
    </ConfirmButton>
  ),
}

export const Tags: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <StatusTag>默认</StatusTag>
      <StatusTag color="primary">进行中</StatusTag>
      <StatusTag color="success">成功</StatusTag>
      <StatusTag color="warning">警告</StatusTag>
      <StatusTag color="error">失败</StatusTag>
      <StatusTag color="primary" dot={false}>
        无圆点
      </StatusTag>
    </div>
  ),
}

export const FileUpload: Story = {
  render: () => {
    const [files, setFiles] = useState<File[]>([])
    return <Upload value={files} onChange={setFiles} className="max-w-md" />
  },
}

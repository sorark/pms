import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'
import { z } from 'zod'
import { Button } from '../../ui/button'
import { SchemaForm } from './schema-form'

const schema = z.object({
  name: z.string().min(2, '至少 2 个字符'),
  email: z.email('邮箱格式不正确'),
  role: z.enum(['admin', 'user'], { error: '请选择角色' }),
  birthday: z.string().optional(),
  gender: z.enum(['male', 'female']),
  notify: z.boolean(),
  bio: z.string().max(100).optional(),
})

const meta = {
  title: 'Pro/SchemaForm',
  component: SchemaForm<typeof schema>,
  tags: ['autodocs'],
  args: {
    schema,
    onSubmit: fn(),
    defaultValues: { gender: 'male', notify: true },
    fields: [
      { name: 'name', label: '姓名' },
      { name: 'email', label: '邮箱' },
      {
        name: 'role',
        label: '角色',
        type: 'select',
        options: [
          { label: '管理员', value: 'admin' },
          { label: '普通用户', value: 'user' },
        ],
      },
      { name: 'birthday', label: '生日', type: 'date' },
      {
        name: 'gender',
        label: '性别',
        type: 'radio',
        options: [
          { label: '男', value: 'male' },
          { label: '女', value: 'female' },
        ],
      },
      { name: 'notify', label: '接收通知', type: 'switch' },
      { name: 'bio', label: '简介', type: 'textarea', span: 2 },
    ],
    footer: <Button type="submit">提交</Button>,
  },
} satisfies Meta<typeof SchemaForm<typeof schema>>
export default meta
type Story = StoryObj<typeof meta>

export const OneColumn: Story = { args: { className: 'max-w-md' } }
export const TwoColumns: Story = { args: { columns: 2, className: 'max-w-3xl' } }

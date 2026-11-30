import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { fn } from 'storybook/test'
import { OptionCombobox } from './option-combobox'

const options = Array.from({ length: 500 }, (_, i) => {
  const code = `C${String(i + 1).padStart(4, '0')}`
  return { value: code, label: `${code} 选项 ${i + 1}` }
})

const meta = {
  title: 'Pro/OptionCombobox',
  component: OptionCombobox,
  tags: ['autodocs'],
  args: { options, onChange: fn(), 'aria-label': '编码' },
  render: (args) => {
    const [value, setValue] = useState<string>()
    return (
      <div className="w-72 space-y-2">
        <OptionCombobox
          {...args}
          value={value}
          onChange={(v) => {
            setValue(v)
            args.onChange(v)
          }}
        />
        <p className="text-sm text-muted-foreground">value: {value ?? '(undefined)'}</p>
      </div>
    )
  },
} satisfies Meta<typeof OptionCombobox>

export default meta
type Story = StoryObj<typeof meta>

/** 500 个选项，默认只渲染前 100 个，输入编码或名称筛选 */
export const Default: Story = {}

/** 筛选栏中使用：带「全部」空值选项 */
export const WithEmptyLabel: Story = { args: { emptyLabel: '全部' } }

export const Disabled: Story = { args: { disabled: true } }

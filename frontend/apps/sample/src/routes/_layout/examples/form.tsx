import { createFileRoute } from '@tanstack/react-router'
import type { FileInfo } from '@sorark/raku/core'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'
import {
  DateRangePicker,
  Descriptions,
  DrawerForm,
  PageContainer,
  SchemaForm,
  StatusTag,
  FileUpload,
  type DateRangeValue,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@sorark/raku/ui/card'
import type { AppMessages } from '@/i18n/locales/zh-CN'
import { prefectureLabel, prefectureOptions } from '@/data/prefectures'
import { tr, zodMsg } from '@sorark/raku/i18n'
import { userRemoteOptions } from '@sorark/raku/system'

export const Route = createFileRoute('/_layout/examples/form')({
  component: FormExamplePage,
})

const CATEGORIES = ['product', 'ops', 'tech'] as const
const PRIORITIES = ['low', 'medium', 'high'] as const

// 错误信息用 zodMsg 延迟翻译，schema 可以放在模块级
const titleRequired = zodMsg('validation.input', () => ({ label: tr('examples.fields.title') }))

const schema = z
  .object({
    // 未填写时值为 undefined（类型错误）或空串（长度错误），两种情况都用同一提示
    title: z.string(titleRequired).trim().min(1, titleRequired),
    category: z.enum(
      CATEGORIES,
      zodMsg('validation.select', () => ({ label: tr('examples.fields.category') })),
    ),
    // 可搜索下拉框：选项显示「编码 名称」，值只是编码
    region: z.string().optional(),
    // 远程搜索：输入后由后台查询用户，显示「账号 姓名」，值为用户 ID
    ownerId: z.string().optional(),
    budget: z.number(zodMsg('validation.number')).min(0).optional(),
    publishAt: z.string().optional(),
    priority: z.enum(PRIORITIES),
    public: z.boolean(),
    agree: z.literal(true, zodMsg('validation.agree')),
    remark: z
      .string()
      .max(200, zodMsg('validation.maxLength', { count: 200 }))
      .optional(),
    // 选择后立即上传，表单里保存的是已上传文件的信息（提交给后台时通常只传 id）
    files: z.array(z.custom<FileInfo>()).optional(),
    endAt: z.string().optional(),
    phone: z.string().optional(),
    contactEmail: z.email(zodMsg('validation.email')).optional().or(z.literal('')),
  })
  // 项目间检查①：错误属于某一项时指定 path，显示在要修改的那一项下（信息中写明两项的关系）
  .refine((v) => !v.publishAt || !v.endAt || v.endAt >= v.publishAt, {
    ...zodMsg('examples.crossCheck.endBeforePublish'),
    path: ['endAt'],
  })
  // 项目间检查②：不属于某一项时不指定 path，显示在表单上方
  .refine(
    (v) => !!v.phone?.trim() || !!v.contactEmail?.trim(),
    zodMsg('examples.crossCheck.contactRequired'),
  )
type Values = z.infer<typeof schema>

const drawerSchema = z.object({
  name: z.string(zodMsg('validation.required')).min(1, zodMsg('validation.required')),
  note: z.string().optional(),
})

function FormExamplePage() {
  const { t } = useTranslation()
  const [result, setResult] = useState<Values | null>(null)
  const [range, setRange] = useState<DateRangeValue>()

  const field = (k: keyof AppMessages['examples']['fields']) => t(`examples.fields.${k}`)
  // 长表单按 section 分组显示标题
  const basic = t('examples.sections.basic')
  const schedule = t('examples.sections.schedule')
  const other = t('examples.sections.other')
  const categoryOptions = CATEGORIES.map((v) => ({
    value: v,
    label: t(`examples.categories.${v}`),
  }))
  const priorityOptions = PRIORITIES.map((v) => ({
    value: v,
    label: t(`examples.priorities.${v}`),
  }))

  return (
    <PageContainer
      title={t('examples.title')}
      description={t('examples.description')}
      extra={
        <DrawerForm
          title={t('examples.drawer')}
          description={t('examples.drawerDescription')}
          trigger={<Button variant="outline">{t('examples.openDrawer')}</Button>}
          schema={drawerSchema}
          fields={[
            { name: 'name', label: field('name') },
            { name: 'note', label: field('note'), type: 'textarea' },
          ]}
          onSubmit={async (v) => {
            await new Promise((r) => setTimeout(r, 600))
            toast.success(t('examples.submitted', { name: v.name }))
          }}
        />
      }
    >
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t('examples.newProject')}</CardTitle>
            <CardDescription>{t('examples.allFieldTypes')}</CardDescription>
          </CardHeader>
          <CardContent>
            <SchemaForm
              schema={schema}
              // 4 列：短的项目（日程）一行放 4 个，其他用 span 占 2 列或整行；中等宽度的画面为 2 列
              columns={4}
              defaultValues={{ priority: 'medium', public: true }}
              fields={[
                {
                  section: basic,
                  name: 'title',
                  span: 2,
                  label: field('title'),
                  placeholder: field('titlePlaceholder'),
                },
                {
                  section: basic,
                  name: 'category',
                  span: 2,
                  label: field('category'),
                  type: 'select',
                  options: categoryOptions,
                },
                {
                  section: basic,
                  name: 'region',
                  span: 2,
                  label: field('region'),
                  type: 'combobox',
                  options: prefectureOptions,
                },
                {
                  section: basic,
                  name: 'ownerId',
                  span: 2,
                  label: field('owner'),
                  type: 'combobox',
                  remote: userRemoteOptions,
                  // 可不填：选择后可以选「-」清空
                  emptyLabel: '-',
                },
                {
                  section: basic,
                  name: 'budget',
                  span: 2,
                  label: field('budget'),
                  type: 'number',
                  placeholder: '0',
                },
                { section: schedule, name: 'publishAt', label: field('publishAt'), type: 'date' },
                { section: schedule, name: 'endAt', label: field('endAt'), type: 'date' },
                {
                  section: schedule,
                  name: 'phone',
                  label: field('phone'),
                  // 离开输入框时全角数字转半角
                  normalize: (v) => v.normalize('NFKC'),
                },
                { section: schedule, name: 'contactEmail', label: field('contactEmail') },
                {
                  section: other,
                  name: 'priority',
                  span: 2,
                  label: field('priority'),
                  type: 'radio',
                  options: priorityOptions,
                },
                {
                  section: other,
                  name: 'public',
                  span: 2,
                  label: field('public'),
                  type: 'switch',
                  description: field('publicHint'),
                },
                {
                  section: other,
                  name: 'remark',
                  label: field('remark'),
                  type: 'textarea',
                  // 内容少时也至少显示 4 行（自动变高）
                  rows: 4,
                  span: 4,
                  hidden: (v) => !v.public,
                },
                {
                  section: other,
                  name: 'files',
                  label: field('files'),
                  span: 4,
                  render: (f) => (
                    <FileUpload value={f.value as FileInfo[]} onChange={f.onChange} maxSize={20} />
                  ),
                },
                { section: other, name: 'agree', label: field('agree'), type: 'checkbox', span: 4 },
              ]}
              // 有未保存的修改时，离开页面前确认
              confirmLeave
              onSubmit={(v) => {
                setResult(v)
                toast.success(t('examples.validated'))
              }}
              footer={(form) => (
                <div className="flex gap-2">
                  <Button type="submit">{t('common.submit')}</Button>
                  <Button type="button" variant="outline" onClick={() => form.reset()}>
                    {t('common.reset')}
                  </Button>
                </div>
              )}
            />
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{t('examples.result')}</CardTitle>
              <CardDescription>{t('examples.resultDescription')}</CardDescription>
            </CardHeader>
            <CardContent>
              {result ? (
                <Descriptions
                  columns={1}
                  items={[
                    { label: field('title'), value: result.title },
                    {
                      label: field('category'),
                      value: t(`examples.categories.${result.category}`),
                    },
                    {
                      label: field('region'),
                      value: prefectureLabel(result.region),
                    },
                    { label: field('budget'), value: result.budget },
                    { label: field('publishAt'), value: result.publishAt },
                    {
                      label: field('priority'),
                      value: (
                        <StatusTag color="primary">
                          {t(`examples.priorities.${result.priority}`)}
                        </StatusTag>
                      ),
                    },
                    {
                      label: field('public'),
                      value: result.public ? t('common.yes') : t('common.no'),
                    },
                    { label: field('files'), value: result.files?.map((f) => f.name).join(', ') },
                  ]}
                />
              ) : (
                <p className="text-sm text-muted-foreground">{t('examples.resultEmpty')}</p>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t('examples.others')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <DateRangePicker value={range} onChange={setRange} />
              <div className="flex flex-wrap gap-2">
                <StatusTag>{t('examples.tags.default')}</StatusTag>
                <StatusTag color="primary">{t('examples.tags.processing')}</StatusTag>
                <StatusTag color="success">{t('examples.tags.success')}</StatusTag>
                <StatusTag color="warning">{t('examples.tags.warning')}</StatusTag>
                <StatusTag color="error">{t('examples.tags.error')}</StatusTag>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </PageContainer>
  )
}

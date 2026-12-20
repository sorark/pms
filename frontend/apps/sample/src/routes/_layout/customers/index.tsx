import { createFileRoute } from '@tanstack/react-router'
import type { SortingState } from '@tanstack/react-table'
import {
  DownloadIcon,
  HistoryIcon,
  MailIcon,
  PencilIcon,
  PlusIcon,
  Share2Icon,
  StampIcon,
  Trash2Icon,
  UploadIcon,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import {
  Access,
  Amount,
  ConfirmButton,
  DataTable,
  DataTableColumnHeader,
  EnumTag,
  FileUpload,
  mapToOptions,
  ModalForm,
  PageContainer,
  SearchForm,
  UpdatedInfo,
  type DataTableColumnDef,
  type FieldConfig,
  type StatusMap,
} from '@sorark/raku/pro'
import { Button } from '@sorark/raku/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@sorark/raku/ui/dialog'
import {
  AiReportButton,
  ChangeHistory,
  SYSTEM_PERMISSIONS,
  useSubmitJob,
  userRemoteOptions,
  type ChangeLabels,
} from '@sorark/raku/system'
import {
  currencyOptions,
  formatDateTime,
  requirePermission,
  useAccess,
  useMoneySettings,
  type FileInfo,
} from '@sorark/raku/core'
import { tr, useLocale, zodMsg } from '@sorark/raku/i18n'
import { toast } from 'sonner'
import { CreditLimitApplyDialog } from '@/components/credit-limit'
import { customerHooks, customersApi } from '@/services/customers'
import {
  CUSTOMER_LEVELS,
  CUSTOMER_STATUSES,
  customerFormSchema,
  type Customer,
  type CustomerFormValues,
  type CustomerLevel,
  type CustomerStatus,
  type CustomerMailRequest,
} from '@/types/customer'

/** URL 上的查询参数：刷新/分享链接可还原列表状态 */
const searchSchema = z.object({
  page: z.coerce.number().int().positive().optional().catch(undefined),
  pageSize: z.coerce.number().int().positive().max(100).optional().catch(undefined),
  keyword: z.string().optional().catch(undefined),
  level: z.enum(CUSTOMER_LEVELS).optional().catch(undefined),
  status: z.enum(CUSTOMER_STATUSES).optional().catch(undefined),
  sort: z.string().optional().catch(undefined),
})
type CustomerSearch = z.infer<typeof searchSchema>

export const Route = createFileRoute('/_layout/customers/')({
  validateSearch: (search: Record<string, unknown>): CustomerSearch => searchSchema.parse(search),
  beforeLoad: requirePermission('customer:view'),
  component: CustomersPage,
})

const LEVEL_COLORS = { key: 'primary', normal: 'default', potential: 'warning' } as const
const STATUS_COLORS = { active: 'success', inactive: 'error' } as const

const EMPTY: Customer[] = []

const customerMailSchema = z.object({
  subject: z
    .string()
    .trim()
    .min(1, zodMsg('validation.required'))
    .max(200, zodMsg('validation.maxLength', { count: 200 })),
  text: z
    .string()
    .trim()
    .min(1, zodMsg('validation.required'))
    .max(5000, zodMsg('validation.maxLength', { count: 5000 })),
  /** 附件：选择即上传（框架的文件模块），提交文件 ID。合计大小上限由后台检查 */
  attachments: z.array(z.custom<FileInfo>()).max(5),
})

const shareSchema = z.object({
  userId: z.string().min(1, zodMsg('validation.required')),
  mail: z.boolean(),
})

const importSchema = z.object({
  files: z.array(z.custom<FileInfo>()).length(1, zodMsg('customer.importFileRequired')),
})

const toSorting = (sort?: string): SortingState => {
  if (!sort) return []
  const [id, dir] = sort.split('.')
  return [{ id, desc: dir === 'desc' }]
}

function CustomersPage() {
  const { t } = useTranslation()
  const can = useAccess()
  const { lang } = useLocale()
  const money = useMoneySettings()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { page = 1, pageSize = 10, sort, keyword, level, status } = search

  const { data, isFetching } = customerHooks.useList({
    page,
    pageSize,
    sort,
    keyword,
    level,
    status,
  })
  const create = customerHooks.useCreate()
  const update = customerHooks.useUpdate()
  const remove = customerHooks.useRemove()

  /** null = 关闭；'new' = 新建；Customer = 编辑 */
  const [editing, setEditing] = useState<Customer | 'new' | null>(null)
  const [selected, setSelected] = useState<Customer[]>([])
  const [historyOf, setHistoryOf] = useState<Customer | null>(null)
  const [importing, setImporting] = useState(false)
  const [mailing, setMailing] = useState<Customer | null>(null)
  const [sharing, setSharing] = useState<Customer | null>(null)
  const [applying, setApplying] = useState<Customer | null>(null)
  // 邮件在后台发送（失败自动重试），结果在任务中心查看
  const sendMail = useSubmitJob((v: { id: string; data: CustomerMailRequest }) =>
    customersApi.sendMail(v.id, v.data),
  )
  const exportJob = useSubmitJob(customersApi.export)
  // 导入完成时，框架会刷新页面上的数据（列表中出现导入的客户）
  const importJob = useSubmitJob(customersApi.import)

  const setSearch = (patch: Partial<CustomerSearch>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })

  // 文案随语言变化，每次渲染计算（开销很小）
  const levelMap = Object.fromEntries(
    CUSTOMER_LEVELS.map((l) => [l, { label: t(`customer.levels.${l}`), color: LEVEL_COLORS[l] }]),
  ) as StatusMap<CustomerLevel>
  const statusMap = Object.fromEntries(
    CUSTOMER_STATUSES.map((s) => [
      s,
      { label: t(`customer.statuses.${s}`), color: STATUS_COLORS[s] },
    ]),
  ) as StatusMap<CustomerStatus>

  const f = (
    key:
      'name' | 'email' | 'level' | 'status' | 'creditLimit' | 'currency' | 'contacts' | 'createdAt',
  ) => t(`customer.fields.${key}`)

  const formFields: FieldConfig<CustomerFormValues>[] = [
    { name: 'name', label: f('name') },
    { name: 'email', label: f('email'), placeholder: 'name@example.com' },
    { name: 'level', label: f('level'), type: 'select', options: mapToOptions(levelMap) },
    { name: 'status', label: f('status'), type: 'radio', options: mapToOptions(statusMap) },
    {
      name: 'currency',
      label: f('currency'),
      type: 'select',
      options: currencyOptions(money.currencies, lang),
      // 系统只启用一种币种时不让用户选择（提交默认币种），扩展外币后自动显示
      hidden: () => !money.multiple,
    },
    // 金额：字符串输入，右侧显示当前币种，小数位由 schema 的 refineAmountScale 按币种校验
    {
      name: 'creditLimit',
      label: f('creditLimit'),
      type: 'amount',
      currency: (v) => v.currency ?? money.defaultCurrency,
    },
    // 明细行（框架 SchemaForm 的 list 类型）：可添加、复制、删除；错误显示在该行的单元格下
    {
      name: 'contacts',
      label: f('contacts'),
      type: 'list',
      span: 2,
      maxItems: 20,
      addText: t('customer.contact.add'),
      newItem: () => ({ name: '', title: '', phone: '', email: '' }),
      // 「AI 读取」：从名片列表、Excel 等读取多位联系人，追加到末尾
      aiRows: { context: t('customer.contact.aiContext') },
      // 电话・邮箱放在行下方可折叠的附属行（有值的行自动展开）
      itemGroups: [{ name: 'contactInfo', label: t('customer.contact.info'), collapsible: true }],
      // 行号列「#」不显示（每行有姓名，表单在对话框中、宽度有限）
      rowNumbers: false,
      itemFields: [
        { name: 'name', label: t('customer.contact.name') },
        { name: 'title', label: t('customer.contact.title') },
        { name: 'phone', label: t('customer.contact.phone'), width: '10rem', group: 'contactInfo' },
        {
          name: 'email',
          label: t('customer.contact.email'),
          placeholder: 'name@example.com',
          group: 'contactInfo',
        },
      ],
    },
  ]

  const columns: DataTableColumnDef<Customer>[] = [
    {
      accessorKey: 'name',
      meta: { title: f('name') },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f('name')} />,
    },
    { accessorKey: 'email', meta: { title: f('email') }, header: f('email'), enableSorting: false },
    {
      accessorKey: 'level',
      meta: { title: f('level') },
      header: f('level'),
      enableSorting: false,
      cell: ({ row }) => <EnumTag value={row.original.level} map={levelMap} />,
    },
    {
      accessorKey: 'status',
      meta: { title: f('status') },
      header: f('status'),
      enableSorting: false,
      cell: ({ row }) => <EnumTag value={row.original.status} map={statusMap} />,
    },
    {
      accessorKey: 'creditLimit',
      meta: { title: f('creditLimit'), align: 'right' },
      header: f('creditLimit'),
      enableSorting: false,
      cell: ({ row }) => (
        <Amount value={row.original.creditLimit} currency={row.original.currency} />
      ),
    },
    {
      id: 'contacts',
      meta: { title: f('contacts'), mobile: 'hidden' },
      header: f('contacts'),
      cell: ({ row }) => row.original.contacts.map((c) => c.name).join('、') || '-',
    },
    {
      accessorKey: 'createdAt',
      // 手机上（卡片模式）不显示，卡片更紧凑
      meta: { title: f('createdAt'), mobile: 'hidden' },
      header: ({ column }) => <DataTableColumnHeader column={column} title={f('createdAt')} />,
      cell: ({ row }) => formatDateTime(row.original.createdAt),
    },
    {
      accessorKey: 'updatedAt',
      meta: { title: t('common.lastUpdated') },
      header: ({ column }) => (
        <DataTableColumnHeader column={column} title={t('common.lastUpdated')} />
      ),
      cell: ({ row }) => (
        <UpdatedInfo at={row.original.updatedAt} by={row.original.updatedByName} />
      ),
    },
    {
      id: 'actions',
      header: t('common.actions'),
      enableHiding: false,
      // 与信限度額変更申請：有查看权限即可申请（承认机制的示例）
      meta: { width: 210, permission: [SYSTEM_PERMISSIONS.auditView, 'customer:view'] },
      cell: ({ row }) => (
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t('creditLimit.apply')}
            onClick={() => setApplying(row.original)}
          >
            <StampIcon />
          </Button>
          <Access permission={SYSTEM_PERMISSIONS.auditView}>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('system.audit.history')}
              onClick={() => setHistoryOf(row.original)}
            >
              <HistoryIcon />
            </Button>
          </Access>
          <Access permission="customer:edit">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('customer.share.action')}
              onClick={() => setSharing(row.original)}
            >
              <Share2Icon />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('customer.sendMail')}
              onClick={() => setMailing(row.original)}
            >
              <MailIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('common.edit')}
              onClick={() => setEditing(row.original)}
            >
              <PencilIcon />
            </Button>
            <ConfirmButton
              variant="ghost"
              size="icon-sm"
              aria-label={t('common.delete')}
              danger
              title={t('customer.deleteConfirm', { name: row.original.name })}
              description={t('common.irreversible')}
              onConfirm={() => remove.mutateAsync(row.original)}
            >
              <Trash2Icon className="text-destructive" />
            </ConfirmButton>
          </Access>
        </div>
      ),
    },
  ]

  /** 修改历史中的字段名、枚举值显示为当前语言 */
  const historyLabels: ChangeLabels = {
    fields: Object.fromEntries(
      (['name', 'email', 'level', 'status', 'creditLimit', 'currency'] as const).map((k) => [
        k,
        f(k),
      ]),
    ),
    value: (field, value) =>
      field === 'level'
        ? String(levelMap[value as CustomerLevel]?.label ?? value)
        : field === 'status'
          ? String(statusMap[value as CustomerStatus]?.label ?? value)
          : undefined,
  }

  const editingCustomer = editing && editing !== 'new' ? editing : null

  return (
    <PageContainer
      title={t('customer.title')}
      description={t('customer.description')}
      extra={
        <div className="flex flex-wrap gap-2">
          {/* 导出、导入在后台执行：提交后可以继续操作，完成时通知，结果在顶栏的后台任务中下载 */}
          <Button
            variant="outline"
            loading={exportJob.isPending}
            onClick={() => exportJob.mutate({ keyword, level, status })}
          >
            <DownloadIcon />
            {t('customer.export')}
          </Button>
          {/* AI 报告草稿：由后台的统计数据生成，作为后台任务执行 */}
          <AiReportButton report="customer.overview" />
          <Access permission="customer:edit">
            <Button variant="outline" onClick={() => setImporting(true)}>
              <UploadIcon />
              {t('customer.import')}
            </Button>
            <Button onClick={() => setEditing('new')}>
              <PlusIcon />
              {t('customer.create')}
            </Button>
          </Access>
        </div>
      }
    >
      <SearchForm
        fields={[
          {
            name: 'keyword',
            label: t('customer.keyword'),
            placeholder: t('customer.keywordPlaceholder'),
          },
          { name: 'level', label: f('level'), type: 'select', options: mapToOptions(levelMap) },
          { name: 'status', label: f('status'), type: 'select', options: mapToOptions(statusMap) },
        ]}
        values={{ keyword, level, status }}
        aiSearch={{ context: t('customer.title'), placeholder: t('customer.aiSearchPlaceholder') }}
        onSearch={(v) => setSearch({ ...(v as Partial<CustomerSearch>), page: undefined })}
      />

      <DataTable
        columns={columns}
        data={data?.list ?? EMPTY}
        loading={isFetching}
        total={data?.total ?? 0}
        pagination={{ page, pageSize }}
        onPaginationChange={(p) => setSearch({ page: p.page, pageSize: p.pageSize })}
        sorting={toSorting(sort)}
        onSortingChange={(s) =>
          setSearch({
            sort: s[0] ? `${s[0].id}.${s[0].desc ? 'desc' : 'asc'}` : undefined,
            page: undefined,
          })
        }
        // 多选用于批量操作，只读用户不显示
        selectable={can('customer:edit')}
        onSelectionChange={setSelected}
        toolbar={
          selected.length > 0 && (
            <span className="text-sm text-muted-foreground">
              {t('customer.selected', { count: selected.length })}
            </span>
          )
        }
      />

      <ModalForm
        title={editingCustomer ? t('customer.edit') : t('customer.create')}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        schema={customerFormSchema}
        fields={formFields}
        columns={2}
        widthClassName="sm:max-w-3xl"
        // 示例：新建时先显示确认画面再提交（编辑不需要）。是否需要确认画面按业务规格决定
        confirm={!editingCustomer}
        // 示例：粘贴邮件、名片等内容由 AI 读取后填入（后台未启用 AI 或没有权限时不显示）
        aiFill={{ context: t('customer.title') }}
        defaultValues={
          editingCustomer
            ? {
                name: editingCustomer.name,
                email: editingCustomer.email,
                level: editingCustomer.level,
                status: editingCustomer.status,
                creditLimit: editingCustomer.creditLimit ?? '',
                currency: editingCustomer.currency,
                contacts: editingCustomer.contacts.map((c) => ({
                  name: c.name,
                  title: c.title ?? '',
                  phone: c.phone ?? '',
                  email: c.email ?? '',
                })),
                version: editingCustomer.version,
              }
            : {
                name: '',
                email: '',
                status: 'active',
                creditLimit: '',
                currency: money.defaultCurrency,
                contacts: [],
              }
        }
        onSubmit={(values) =>
          editingCustomer
            ? update.mutateAsync({ id: editingCustomer.id, data: values })
            : create.mutateAsync(values)
        }
      />
      <ModalForm
        title={t('customer.importTitle')}
        description={t('customer.importDescription')}
        open={importing}
        onOpenChange={setImporting}
        schema={importSchema}
        defaultValues={{ files: [] }}
        fields={[
          {
            name: 'files',
            label: t('customer.importFile'),
            required: true,
            render: (field) => (
              <FileUpload
                value={field.value as FileInfo[]}
                onChange={field.onChange}
                accept=".csv"
                maxCount={1}
              />
            ),
          },
        ]}
        submitText={t('customer.import')}
        onSubmit={({ files }) => importJob.mutateAsync(files[0].id)}
      />
      <ModalForm
        title={t('customer.sendMail')}
        description={mailing ? `${mailing.name} <${mailing.email}>` : undefined}
        open={mailing !== null}
        onOpenChange={(o) => !o && setMailing(null)}
        schema={customerMailSchema}
        defaultValues={{ subject: '', text: '', attachments: [] }}
        fields={[
          { name: 'subject', label: t('customer.mail.subject') },
          { name: 'text', label: t('customer.mail.text'), type: 'textarea' },
          {
            name: 'attachments',
            label: t('customer.mail.attachments'),
            render: (field) => (
              <FileUpload
                value={field.value as FileInfo[]}
                onChange={field.onChange}
                multiple
                maxCount={5}
              />
            ),
          },
        ]}
        submitText={t('customer.mail.send')}
        onSubmit={({ attachments, ...data }) =>
          sendMail.mutateAsync({
            id: mailing!.id,
            data: { ...data, attachmentIds: attachments.map((f) => f.id) },
          })
        }
      />
      {/* 系统内通知示例：对方的顶栏铃铛收到「〇〇 分享了客户…」，点击打开客户一览 */}
      <ModalForm
        title={t('customer.share.title')}
        description={sharing ? `${sharing.name} — ${t('customer.share.description')}` : undefined}
        open={sharing !== null}
        onOpenChange={(o) => !o && setSharing(null)}
        schema={shareSchema}
        defaultValues={{ userId: '', mail: false }}
        fields={[
          {
            name: 'userId',
            label: t('customer.share.user'),
            type: 'combobox',
            remote: userRemoteOptions,
          },
          { name: 'mail', label: t('customer.share.mail'), type: 'switch' },
        ]}
        submitText={t('customer.share.submit')}
        onSubmit={async ({ userId, mail }) => {
          const { notified } = await customersApi.share(sharing!.id, { userIds: [userId], mail })
          toast.success(tr('customer.share.done', { count: notified }))
        }}
      />
      {/* 承认机制的示例：提交后 customer:edit → customer:approve 两步承认，最终承认后更新信用额度 */}
      <CreditLimitApplyDialog customer={applying} onClose={() => setApplying(null)} />
      <Dialog open={historyOf !== null} onOpenChange={(o) => !o && setHistoryOf(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('system.audit.history')}</DialogTitle>
            <DialogDescription>{historyOf?.name}</DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] overflow-y-auto">
            <ChangeHistory entityType="customer" entityId={historyOf?.id} labels={historyLabels} />
          </div>
        </DialogContent>
      </Dialog>
    </PageContainer>
  )
}

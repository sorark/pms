import { useTranslation } from 'react-i18next'
import { mapToOptions, SchemaForm, type FieldConfig } from '@sorark/raku/pro'
import { useAccess } from '@sorark/raku/core'
import {
  CheckboxList,
  SYSTEM_PERMISSIONS,
  usePasswordPolicy,
  useRoles,
  userRemoteOptions,
} from '@sorark/raku/system'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent } from '@sorark/raku/ui/card'
import { supplierRemoteOptions } from '@/services/partners'
import { deptOptions } from '@/types/dept'
import {
  GENDERS,
  employeeFormSchema,
  isInternal,
  toKatakana,
  type EmployeeFormInput,
  type EmployeeFormValues,
} from '@/types/employee'
import { useEmployeeLabels } from './use-employee-labels'

function useFormFields(allowCreateAccount: boolean): FieldConfig<EmployeeFormInput>[] {
  const { t } = useTranslation()
  const { f, typeMap, genderLabel, depts, positionOptions } = useEmployeeLabels()
  // 还没有账号时可同时创建：账号可以分配角色，需要社員编辑和用户编辑两种权限
  const can = useAccess()
  const withAccount = allowCreateAccount && can(['employee:edit', SYSTEM_PERMISSIONS.userEdit])
  const { data: roles = [] } = useRoles({ enabled: withAccount })
  usePasswordPolicy()
  const account = t('employee.sections.account')
  const creating = (v: EmployeeFormInput) => !!v.createAccount
  const basic = t('employee.sections.basic')
  const affiliation = t('employee.sections.affiliation')
  const contact = t('employee.sections.contact')
  const other = t('employee.sections.other')
  return [
    { section: basic, name: 'code', label: f.code, placeholder: 'E0001' },
    {
      section: basic,
      name: 'type',
      label: f.type,
      type: 'select',
      options: mapToOptions(typeMap),
    },
    { section: basic, name: 'name', label: f.name, placeholder: '山田 太郎' },
    {
      section: basic,
      name: 'nameKana',
      label: f.nameKana,
      placeholder: 'ヤマダ タロウ',
      description: t('employee.hints.nameKana'),
      // 离开输入框时转为片假名（保存时 schema 同样转换）
      normalize: toKatakana,
    },
    { section: basic, name: 'nameRomaji', label: f.nameRomaji, placeholder: 'Taro Yamada' },
    {
      section: basic,
      name: 'gender',
      label: f.gender,
      type: 'select',
      emptyLabel: '-',
      options: GENDERS.map((g) => ({ value: g, label: genderLabel(g) })),
    },
    { section: basic, name: 'birthDate', label: f.birthDate, type: 'date' },
    {
      section: affiliation,
      name: 'deptId',
      label: f.dept,
      type: 'combobox',
      emptyLabel: '-',
      options: deptOptions(depts),
    },
    {
      section: affiliation,
      name: 'positionId',
      label: f.position,
      type: 'select',
      emptyLabel: '-',
      options: positionOptions,
    },
    {
      section: affiliation,
      name: 'partnerId',
      label: f.company,
      description: t('employee.hints.company'),
      type: 'combobox',
      emptyLabel: '-',
      // 協力会社（取引中）から選ぶ
      remote: supplierRemoteOptions,
      // 正社員・契約社員は自社所属なので入力しない
      hidden: (v) => isInternal(v.type),
    },
    { section: affiliation, name: 'hireDate', label: f.hireDate, type: 'date' },
    {
      section: affiliation,
      name: 'retireDate',
      label: f.retireDate,
      type: 'date',
      description: t('employee.hints.retireDate'),
    },
    { section: contact, name: 'email', label: f.email, placeholder: 'name@example.com' },
    { section: contact, name: 'phone', label: f.phone, placeholder: '090-1234-5678' },
    { section: contact, name: 'postalCode', label: f.postalCode, placeholder: '123-4567' },
    { section: contact, name: 'nearestStation', label: f.nearestStation },
    { section: contact, name: 'address', label: f.address, span: 2 },
    {
      section: account,
      name: 'createAccount',
      label: t('employee.account.createWith'),
      type: 'switch',
      description: t('employee.account.createWithHint'),
      span: 2,
      hidden: () => !withAccount,
    },
    {
      section: account,
      name: 'userId',
      label: t('employee.account.link'),
      type: 'combobox',
      emptyLabel: '-',
      remote: userRemoteOptions,
      hidden: creating,
    },
    {
      section: account,
      name: 'account.username',
      label: t('employee.account.username'),
      required: true,
      hidden: (v) => !creating(v),
    },
    {
      section: account,
      name: 'account.password',
      label: t('employee.account.password'),
      type: 'password',
      required: true,
      hidden: (v) => !creating(v),
    },
    {
      section: account,
      name: 'account.roleIds',
      label: t('employee.account.roles'),
      span: 2,
      hidden: (v) => !creating(v),
      render: (field) => (
        <CheckboxList
          options={roles.map((r) => ({ value: r.id, label: r.name }))}
          value={(field.value as string[]) ?? []}
          onChange={(v) => field.onChange(v)}
        />
      ),
    },
    { section: other, name: 'note', label: f.note, type: 'textarea', span: 2 },
  ]
}

/** 社員的新建 / 编辑表单（独立页面中使用），底部操作栏随页面滚动固定在下方 */
export function EmployeeForm({
  allowCreateAccount,
  defaultValues,
  onSubmit,
  onCancel,
}: {
  /** 显示「同时创建登录账号」（新建时，或编辑还没有账号的社員时） */
  allowCreateAccount: boolean
  defaultValues: EmployeeFormInput
  onSubmit: (values: EmployeeFormValues) => Promise<unknown>
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const fields = useFormFields(allowCreateAccount)
  return (
    <Card className="max-w-4xl pb-0">
      <CardContent>
        <SchemaForm
          schema={employeeFormSchema}
          columns={2}
          className="space-y-6"
          fields={fields}
          defaultValues={defaultValues}
          onSubmit={onSubmit}
          confirmLeave
          footer={(form) => (
            <div className="sticky bottom-0 -mx-6 grid grid-cols-2 gap-2 rounded-b-xl border-t bg-card px-6 py-3 sm:flex sm:justify-end">
              <Button type="button" variant="outline" onClick={onCancel}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {t('common.save')}
              </Button>
            </div>
          )}
        />
      </CardContent>
    </Card>
  )
}

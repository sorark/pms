import { useTranslation } from 'react-i18next'
import type { FieldValues } from 'react-hook-form'
import { mapToOptions, ModalForm } from '@sorark/raku/pro'
import { employeeRemoteOptions } from '@/services/employees'
import { useDepts } from '@/services/organization'
import { customerRemoteOptions } from '@/services/partners'
import { projectHooks } from '@/services/projects'
import { deptOptions } from '@/types/dept'
import { projectFormSchema, type Project, type ProjectFormInput } from '@/types/project'
import { useProjectLabels } from './use-project-labels'

const internal = (v: FieldValues) => (v as ProjectFormInput).type === 'internal'

const toFormValues = (p: Project): ProjectFormInput => ({
  name: p.name,
  type: p.type,
  status: p.status,
  partnerId: p.partnerId ?? '',
  deptId: p.deptId,
  managerId: p.managerId,
  startDate: p.startDate,
  endDate: p.endDate ?? '',
  note: p.note ?? '',
  version: p.version,
})

const EMPTY: ProjectFormInput = {
  name: '',
  type: 'ses',
  status: 'proposal',
  partnerId: '',
  deptId: '',
  managerId: '',
  startDate: '',
  endDate: '',
  note: '',
}

/** プロジェクトの新建 / 编辑（对话框）。project が undefined なら新建。保存したプロジェクトを onSaved に渡す */
export function ProjectFormDialog({
  open,
  project,
  onOpenChange,
  onSaved,
}: {
  open: boolean
  project?: Project
  onOpenChange: (open: boolean) => void
  onSaved?: (project: Project) => void
}) {
  const { t } = useTranslation()
  const { data: depts = [] } = useDepts()
  const { f, statusMap, typeMap } = useProjectLabels()
  const create = projectHooks.useCreate()
  const update = projectHooks.useUpdate()
  return (
    <ModalForm
      title={project ? t('project.edit') : t('project.create')}
      description={project ? project.number : t('project.hints.number')}
      open={open}
      onOpenChange={onOpenChange}
      schema={projectFormSchema}
      columns={2}
      widthClassName="sm:max-w-2xl"
      fields={[
        { name: 'name', label: f.name, span: 2, placeholder: 'さくらシステムズ 基幹システム' },
        {
          name: 'type',
          label: f.type,
          type: 'select',
          options: mapToOptions(typeMap),
          description: t('project.hints.type'),
        },
        { name: 'status', label: f.status, type: 'select', options: mapToOptions(statusMap) },
        {
          name: 'partnerId',
          label: f.partner,
          type: 'combobox',
          remote: customerRemoteOptions,
          hidden: internal,
          span: 2,
        },
        { name: 'deptId', label: f.dept, type: 'combobox', options: deptOptions(depts) },
        {
          name: 'managerId',
          label: f.manager,
          type: 'combobox',
          remote: employeeRemoteOptions,
        },
        { name: 'startDate', label: f.startDate, type: 'date' },
        { name: 'endDate', label: f.endDate, type: 'date' },
        { name: 'note', label: f.note, type: 'textarea', span: 2 },
      ]}
      defaultValues={project ? toFormValues(project) : EMPTY}
      onSubmit={async (values) => {
        const saved = project
          ? await update.mutateAsync({ id: project.id, data: values })
          : await create.mutateAsync(values)
        onSaved?.(saved)
      }}
    />
  )
}

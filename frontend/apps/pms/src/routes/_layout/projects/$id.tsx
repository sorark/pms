import { createFileRoute, Link } from '@tanstack/react-router'
import { PencilIcon, Trash2Icon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { requirePermission, useAccess } from '@sorark/raku/core'
import {
  Access,
  Amount,
  ConfirmButton,
  Descriptions,
  EnumTag,
  PageContainer,
  SectionTitle,
  type DescriptionItem,
} from '@sorark/raku/pro'
import { ChangeHistory, SYSTEM_PERMISSIONS, type ChangeLabels } from '@sorark/raku/system'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@sorark/raku/ui/card'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@sorark/raku/ui/tabs'
import { ProjectOrders } from '@/components/order/partner-orders'
import { ProjectActualsCards } from '@/components/project/project-actuals'
import { ProjectFormDialog } from '@/components/project/project-form'
import { useProjectLabels } from '@/components/project/use-project-labels'
import { useProfits } from '@/services/profits'
import { projectHooks } from '@/services/projects'
import { partnerLabel } from '@/types/partner'
import type { Project, ProjectStatus, ProjectType } from '@/types/project'

const TABS = ['basic', 'history'] as const

const searchSchema = z.object({
  tab: z.enum(TABS).optional().catch(undefined),
})

export const Route = createFileRoute('/_layout/projects/$id')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  beforeLoad: requirePermission('project:view'),
  component: ProjectDetailPage,
})

/** プロジェクト詳細：基本情報・受注・粗利（profit:view のある人）・修改历史 */
function ProjectDetailPage() {
  const { t } = useTranslation()
  const { id } = Route.useParams()
  const { tab = 'basic' } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { data: project, isPending } = projectHooks.useDetail(id)
  const remove = projectHooks.useRemove()
  const [editing, setEditing] = useState(false)
  const can = useAccess()
  const canViewHistory = can(SYSTEM_PERMISSIONS.auditView)
  const activeTab = tab === 'history' && !canViewHistory ? 'basic' : tab

  if (!project) {
    return isPending ? (
      <Skeleton className="h-96" />
    ) : (
      <div className="flex flex-col items-center gap-4 rounded-xl border py-16 text-center">
        <p className="text-muted-foreground">{t('project.notFound')}</p>
        <Button asChild variant="outline">
          <Link to="/projects">{t('project.backToList')}</Link>
        </Button>
      </div>
    )
  }
  const p = project
  const basic = (
    <div className="space-y-4">
      <BasicInfo project={p} />
      <Access permission="profit:view">
        <ProjectProfit project={p} />
      </Access>
      <Access permission="order:view">
        <ProjectOrders project={p} />
      </Access>
      <ProjectActualsCards project={p} />
    </div>
  )

  return (
    <PageContainer
      title={p.name}
      back="/projects"
      description={`${p.number} · ${p.partner ? partnerLabel(p.partner) : t('project.noPartner')}`}
      extra={
        <Access permission="project:edit">
          <ConfirmButton
            variant="outline"
            danger
            title={t('project.deleteConfirm', { name: p.name })}
            onConfirm={async () => {
              await remove.mutateAsync(p)
              await navigate({ to: '/projects' })
            }}
          >
            <Trash2Icon className="text-destructive" />
            {t('common.delete')}
          </ConfirmButton>
          <Button onClick={() => setEditing(true)}>
            <PencilIcon />
            {t('common.edit')}
          </Button>
        </Access>
      }
    >
      {canViewHistory ? (
        <Tabs
          value={activeTab}
          onValueChange={(v) =>
            navigate({
              search: { tab: v === 'basic' ? undefined : (v as 'history') },
              replace: true,
            })
          }
        >
          <TabsList>
            <TabsTrigger value="basic">{t('project.tabs.basic')}</TabsTrigger>
            <TabsTrigger value="history">{t('system.audit.history')}</TabsTrigger>
          </TabsList>
          <TabsContent value="basic">{basic}</TabsContent>
          <TabsContent value="history">
            <History project={p} />
          </TabsContent>
        </Tabs>
      ) : (
        basic
      )}
      <ProjectFormDialog open={editing} project={p} onOpenChange={setEditing} />
    </PageContainer>
  )
}

function SectionCard({
  title,
  description,
  extra,
  children,
  testId,
}: {
  title: string
  description?: ReactNode
  extra?: ReactNode
  children: ReactNode
  testId?: string
}) {
  return (
    <Card className="gap-4" data-testid={testId}>
      <CardHeader className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1.5">
          <SectionTitle as="h2" className="text-base">
            {title}
          </SectionTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
        {extra}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

function BasicInfo({ project: p }: { project: Project }) {
  const { t } = useTranslation()
  const { f, statusMap, typeMap, periodLabel } = useProjectLabels()
  const items: DescriptionItem[] = [
    { label: f.number, value: p.number },
    { label: f.status, value: <EnumTag value={p.status} map={statusMap} /> },
    { label: f.type, value: <EnumTag value={p.type} map={typeMap} /> },
    {
      label: f.partner,
      value: p.partnerId ? (
        <Link
          to="/partners/$id"
          params={{ id: p.partnerId }}
          className="text-primary hover:underline"
        >
          {partnerLabel(p.partner)}
        </Link>
      ) : (
        t('project.noPartner')
      ),
    },
    { label: f.period, value: periodLabel(p.startDate, p.endDate) },
    { label: f.orderCount, value: p.orderCount },
    { label: f.dept, value: p.dept?.name ?? '-' },
    { label: f.manager, value: p.manager ? `${p.manager.code} ${p.manager.name}` : '-' },
    { label: f.note, value: p.note ?? '-', span: 2 },
  ]
  return (
    <SectionCard title={t('project.sections.basic')}>
      <Descriptions items={items} columns={2} />
    </SectionCard>
  )
}

/** 粗利：直近 12 か月（月度粗利と同じ集計、売上 = 確定請求書、原価 = 確定仕入・経費） */
function ProjectProfit({ project: p }: { project: Project }) {
  const { t } = useTranslation()
  const { data } = useProfits({ projectId: p.id, groupBy: 'order' })
  const keys = ['sales', 'cost', 'profit'] as const
  return (
    <SectionCard
      title={t('project.profit.title')}
      description={data ? t('project.profit.description', { from: data.from, to: data.to }) : ''}
      testId="project-profit"
      extra={
        <Button asChild variant="outline" size="sm">
          <Link to="/profits" search={{ projectId: p.id, groupBy: 'order' }}>
            {t('project.profit.detail')}
          </Link>
        </Button>
      }
    >
      {!data ? (
        <Skeleton className="h-16" />
      ) : data.totals.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('profit.empty')}</p>
      ) : (
        <div className="space-y-3">
          {data.totals.map((x) => (
            <dl key={x.currency} className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {keys.map((k) => (
                <div key={k} className="space-y-1">
                  <dt className="text-xs text-muted-foreground">{t(`profit.fields.${k}`)}</dt>
                  <dd>
                    <Amount
                      value={x.amounts[k]}
                      currency={x.currency}
                      className="text-lg tabular-nums"
                    />
                  </dd>
                </div>
              ))}
              <div className="space-y-1">
                <dt className="text-xs text-muted-foreground">{t('profit.fields.rate')}</dt>
                <dd className="text-lg tabular-nums">
                  {x.amounts.rate == null ? '-' : `${x.amounts.rate}%`}
                </dd>
              </div>
            </dl>
          ))}
        </div>
      )}
    </SectionCard>
  )
}

function History({ project }: { project: Project }) {
  const { f, statusMap, typeMap } = useProjectLabels()
  const labels: ChangeLabels = {
    fields: { ...f, partnerId: f.partner, deptId: f.dept, managerId: f.manager },
    value: (field, value) => {
      if (field === 'status' && typeof value === 'string')
        return statusMap[value.toLowerCase() as ProjectStatus]?.label as string | undefined
      if (field === 'type' && typeof value === 'string')
        return typeMap[value.toLowerCase() as ProjectType]?.label as string | undefined
      return undefined
    },
  }
  return (
    <Card>
      <CardContent>
        <ChangeHistory entityType="project" entityId={project.id} labels={labels} />
      </CardContent>
    </Card>
  )
}

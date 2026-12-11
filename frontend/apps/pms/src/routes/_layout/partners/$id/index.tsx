import { createFileRoute, Link } from '@tanstack/react-router'
import { PencilIcon, Trash2Icon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { cn, requirePermission, useAccess } from '@sorark/raku/core'
import {
  Access,
  ConfirmButton,
  Descriptions,
  EnumTag,
  PageContainer,
  SectionTitle,
  UpdatedInfo,
  type DescriptionItem,
} from '@sorark/raku/pro'
import { ChangeHistory, SYSTEM_PERMISSIONS, type ChangeLabels } from '@sorark/raku/system'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent, CardHeader } from '@sorark/raku/ui/card'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@sorark/raku/ui/tabs'
import { PartnerOrders } from '@/components/order/partner-orders'
import { PartnerPurchases } from '@/components/purchase/partner-purchases'
import { ContactsCard } from '@/components/partner/contacts-card'
import { PartnerBankAccount } from '@/components/partner/partner-bank-account'
import { PartnerEmployees } from '@/components/partner/partner-employees'
import { PartnerNotFound } from '@/components/partner/partner-not-found'
import { usePartnerLabels } from '@/components/partner/use-partner-labels'
import { partnerHooks } from '@/services/partners'
import type { Partner, PartnerStatus } from '@/types/partner'

const TABS = ['basic', 'history'] as const

const searchSchema = z.object({
  tab: z.enum(TABS).optional().catch(undefined),
})

export const Route = createFileRoute('/_layout/partners/$id/')({
  validateSearch: (search: Record<string, unknown>) => searchSchema.parse(search),
  beforeLoad: requirePermission('partner:view'),
  component: PartnerDetailPage,
})

function PartnerDetailPage() {
  const { t } = useTranslation()
  const { id } = Route.useParams()
  const { tab = 'basic' } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { data: partner, isPending } = partnerHooks.useDetail(id)
  const remove = partnerHooks.useRemove()
  const can = useAccess()
  const canViewHistory = can(SYSTEM_PERMISSIONS.auditView)
  const activeTab = tab === 'history' && !canViewHistory ? 'basic' : tab

  if (!partner) {
    return isPending ? <Skeleton className="h-96" /> : <PartnerNotFound />
  }
  const p = partner
  const basic = (
    <div className="space-y-4">
      <BasicInfo partner={p} />
      <ContactsCard partner={p} />
      {/* 顧客の受注 */}
      {p.customer && (
        <Access permission="order:view">
          <PartnerOrders partner={p} />
        </Access>
      )}
      {/* 仕入先への発注 */}
      {p.supplier && (
        <Access permission="purchase:view">
          <PartnerPurchases partner={p} />
        </Access>
      )}
      {/* 振込口座：支払先の口座のため partner:bank の人だけ */}
      <Access permission="partner:bank">
        <PartnerBankAccount partner={p} />
      </Access>
      <Access permission="employee:view">
        <PartnerEmployees partner={p} />
      </Access>
    </div>
  )

  return (
    <PageContainer
      title={p.name}
      back="/partners"
      description={`${p.code} · ${p.nameKana}`}
      extra={
        <Access permission="partner:edit">
          <ConfirmButton
            variant="outline"
            danger
            title={t('partner.deleteConfirm', { name: p.name })}
            onConfirm={async () => {
              await remove.mutateAsync(p)
              await navigate({ to: '/partners' })
            }}
          >
            <Trash2Icon className="text-destructive" />
            {t('common.delete')}
          </ConfirmButton>
          <Button asChild>
            <Link to="/partners/$id/edit" params={{ id }}>
              <PencilIcon />
              {t('common.edit')}
            </Link>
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
            <TabsTrigger value="basic">{t('partner.tabs.basic')}</TabsTrigger>
            <TabsTrigger value="history">{t('system.audit.history')}</TabsTrigger>
          </TabsList>
          <TabsContent value="basic">{basic}</TabsContent>
          <TabsContent value="history">
            <History partner={p} />
          </TabsContent>
        </Tabs>
      ) : (
        basic
      )}
    </PageContainer>
  )
}

/** 基本信息：与表单相同的分组，每组一张卡片 */
function BasicInfo({ partner: p }: { partner: Partner }) {
  const { t } = useTranslation()
  const { f, statusMap, typeMap, typesOf, termsLabel } = usePartnerLabels()
  const sections: { title: string; items: DescriptionItem[]; span?: 2 }[] = [
    {
      title: t('partner.sections.basic'),
      items: [
        { label: f.code, value: p.code },
        {
          label: f.type,
          value: (
            <span className="flex gap-1">
              {typesOf(p).map((k) => (
                <EnumTag key={k} value={k} map={typeMap} />
              ))}
            </span>
          ),
        },
        { label: f.name, value: p.name },
        { label: f.nameKana, value: p.nameKana },
        { label: f.shortName, value: p.shortName ?? '-' },
        { label: f.representative, value: p.representative ?? '-' },
        { label: f.nameEn, value: p.nameEn ?? '-' },
        { label: f.shortNameEn, value: p.shortNameEn ?? '-' },
        { label: f.corporateNumber, value: p.corporateNumber ?? '-' },
        { label: f.invoiceNumber, value: p.invoiceNumber ?? '-' },
      ],
    },
    {
      title: t('partner.sections.contact'),
      items: [
        { label: f.postalCode, value: p.postalCode ?? '-' },
        {
          label: f.url,
          value: p.url ? (
            <a
              href={p.url}
              target="_blank"
              rel="noopener noreferrer"
              className="break-all text-primary hover:underline"
            >
              {p.url}
            </a>
          ) : (
            '-'
          ),
        },
        { label: f.address, value: p.address ?? '-', span: 2 },
        { label: f.phone, value: p.phone ?? '-' },
        { label: f.fax, value: p.fax ?? '-' },
      ],
    },
    {
      title: t('partner.sections.terms'),
      items: [
        { label: f.paymentTerms, value: termsLabel(p) ?? '-', span: p.supplier ? 1 : 2 },
        ...(p.supplier
          ? [
              {
                label: f.transferFeeBearer,
                value: t(`partner.feeBearers.${p.transferFeeBearer}`),
              },
            ]
          : []),
        { label: f.owner, value: p.owner ? `${p.owner.code} ${p.owner.name}` : '-' },
        { label: f.status, value: <EnumTag value={p.status} map={statusMap} /> },
      ],
    },
    {
      title: t('partner.sections.other'),
      items: [
        {
          label: f.note,
          value: <span className="whitespace-pre-wrap">{p.note ?? '-'}</span>,
          span: 2,
        },
        {
          label: t('common.lastUpdated'),
          value: <UpdatedInfo at={p.updatedAt} by={p.updatedByName} />,
        },
      ],
    },
  ]

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {sections.map((s) => (
        <Card key={s.title} className={cn('gap-4', s.span === 2 && 'lg:col-span-2')}>
          <CardHeader>
            <SectionTitle as="h2" className="text-base">
              {s.title}
            </SectionTitle>
          </CardHeader>
          <CardContent>
            <Descriptions items={s.items} columns={2} />
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

/** 修改历史：字段名、状態、日付の表示を現在の言語に */
function History({ partner }: { partner: Partner }) {
  const { t } = useTranslation()
  const { f, statusMap, dayLabel, monthLabel } = usePartnerLabels()
  const labels: ChangeLabels = {
    fields: {
      ...f,
      customer: t('partner.types.customer'),
      supplier: t('partner.types.supplier'),
      ownerId: f.owner,
    },
    value: (field, value) => {
      if (field === 'status' && typeof value === 'string')
        return statusMap[value.toLowerCase() as PartnerStatus]?.label as string | undefined
      if ((field === 'closingDay' || field === 'paymentDay') && typeof value === 'number')
        return dayLabel(value)
      if (field === 'paymentMonth' && typeof value === 'number') return monthLabel(value)
      if (field === 'transferFeeBearer' && typeof value === 'string')
        return t(`partner.feeBearers.${value.toLowerCase() as 'ours' | 'theirs'}`)
      if (typeof value === 'boolean') return t(value ? 'common.yes' : 'common.no')
      return undefined
    },
  }
  return (
    <Card>
      <CardContent>
        <ChangeHistory entityType="partner" entityId={partner.id} labels={labels} />
      </CardContent>
    </Card>
  )
}

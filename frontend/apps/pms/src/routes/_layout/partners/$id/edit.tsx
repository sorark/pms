import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { requirePermission } from '@sorark/raku/core'
import { PageContainer } from '@sorark/raku/pro'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { toFormValues } from '@/components/partner/form-values'
import { PartnerForm } from '@/components/partner/partner-form'
import { PartnerNotFound } from '@/components/partner/partner-not-found'
import { partnerHooks } from '@/services/partners'

export const Route = createFileRoute('/_layout/partners/$id/edit')({
  beforeLoad: requirePermission('partner:edit'),
  component: PartnerEditPage,
})

function PartnerEditPage() {
  const { t } = useTranslation()
  const { id } = Route.useParams()
  const navigate = Route.useNavigate()
  const { data: partner, isPending } = partnerHooks.useDetail(id)
  const update = partnerHooks.useUpdate()
  const toDetail = () => navigate({ to: '/partners/$id', params: { id } })

  if (!partner) {
    return isPending ? <Skeleton className="h-96 max-w-4xl" /> : <PartnerNotFound />
  }
  return (
    <PageContainer
      title={t('partner.edit', { name: partner.name })}
      description={partner.code}
      back={`/partners/${partner.id}`}
    >
      {/* 已被他人修改（409）时框架刷新数据，表单随之重置为最新内容 */}
      <PartnerForm
        defaultValues={toFormValues(partner)}
        onSubmit={async (values) => {
          await update.mutateAsync({ id, data: values })
          await toDetail()
        }}
        onCancel={toDetail}
      />
    </PageContainer>
  )
}

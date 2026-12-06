import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { requirePermission } from '@sorark/raku/core'
import { PageContainer } from '@sorark/raku/pro'
import { emptyFormValues } from '@/components/partner/form-values'
import { PartnerForm } from '@/components/partner/partner-form'
import { partnerHooks } from '@/services/partners'

export const Route = createFileRoute('/_layout/partners/new')({
  beforeLoad: requirePermission('partner:edit'),
  component: PartnerCreatePage,
})

function PartnerCreatePage() {
  const { t } = useTranslation()
  const navigate = Route.useNavigate()
  const create = partnerHooks.useCreate()
  return (
    <PageContainer
      title={t('partner.create')}
      description={t('partner.hints.code')}
      back="/partners"
    >
      <PartnerForm
        defaultValues={emptyFormValues()}
        onSubmit={async (values) => {
          const created = await create.mutateAsync(values)
          // 替换历史：浏览器返回时不再回到空白的新建画面
          await navigate({ to: '/partners/$id', params: { id: created.id }, replace: true })
        }}
        onCancel={() => navigate({ to: '/partners' })}
      />
    </PageContainer>
  )
}

import { useNavigate, useSearch } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { PageContainer } from '../../pro/page-container'
import { Tabs, TabsList, TabsTrigger } from '../../ui/tabs'
import { ApprovalList } from '../approval-list'
import { useApprovalInboxCount, useApprovalTypes } from '../approvals'
import type { ApprovalSearch } from '../search'

/**
 * 承认（路由 /approvals，登录即可使用）：承認待ち / 処理済み；能查看某种申请全部记录的人还有「全部」。
 * 业务系统的路由：validateSearch: (s) => approvalSearchSchema.parse(s)，component: ApprovalsPage
 */
export function ApprovalsPage() {
  const { t } = useTranslation()
  const search = useSearch({ strict: false }) as ApprovalSearch
  const navigate = useNavigate()
  const { data: types = [] } = useApprovalTypes()
  const count = useApprovalInboxCount()
  const canViewAll = types.some((x) => x.viewable)
  const tab = search.tab === 'all' && !canViewAll ? 'inbox' : (search.tab ?? 'inbox')

  const setSearch = (patch: Partial<ApprovalSearch>) =>
    navigate({
      to: '.',
      search: ((prev: ApprovalSearch) => ({ ...prev, ...patch })) as never,
      replace: true,
    })

  return (
    <PageContainer title={t('approval.page.title')} description={t('approval.page.description')}>
      <Tabs
        value={tab}
        onValueChange={(v) =>
          // 切换时清空筛选条件（各标签的条件不同）
          navigate({
            to: '.',
            search: { tab: v === 'inbox' ? undefined : v } as never,
            replace: true,
          })
        }
      >
        <TabsList>
          <TabsTrigger value="inbox">
            {t('approval.tab.inbox')}
            {!!count && (
              <span className="ml-1.5 rounded-full bg-primary px-1.5 text-xs text-primary-foreground">
                {count}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="processed">{t('approval.tab.processed')}</TabsTrigger>
          {canViewAll && <TabsTrigger value="all">{t('approval.tab.all')}</TabsTrigger>}
        </TabsList>
      </Tabs>
      <ApprovalList key={tab} kind={tab} search={search} onSearchChange={setSearch} />
    </PageContainer>
  )
}

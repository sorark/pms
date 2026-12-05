import { useNavigate, useSearch } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { PageContainer } from '../../pro/page-container'
import { ApprovalList } from '../approval-list'
import type { ApprovalSearch } from '../search'

/**
 * 申請一覧（路由 /requests，登录即可使用）：自己提交的申请与进度。点击打开详细，可取下げ、修改再申请。
 * 业务系统的路由：validateSearch: (s) => approvalSearchSchema.parse(s)，component: MyRequestsPage
 */
export function MyRequestsPage() {
  const { t } = useTranslation()
  const search = useSearch({ strict: false }) as ApprovalSearch
  const navigate = useNavigate()
  const setSearch = (patch: Partial<ApprovalSearch>) =>
    navigate({
      to: '.',
      search: ((prev: ApprovalSearch) => ({ ...prev, ...patch })) as never,
      replace: true,
    })
  return (
    <PageContainer title={t('approval.mine.title')} description={t('approval.mine.description')}>
      <ApprovalList kind="mine" search={search} onSearchChange={setSearch} />
    </PageContainer>
  )
}

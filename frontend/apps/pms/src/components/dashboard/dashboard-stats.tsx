import { Link, type LinkProps } from '@tanstack/react-router'
import {
  CalendarHeartIcon,
  ClockIcon,
  FileSignatureIcon,
  ReceiptJapaneseYenIcon,
  ReceiptTextIcon,
  StampIcon,
  WalletIcon,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@sorark/raku/core'
import { Amount, EnumTag } from '@sorark/raku/pro'
import { useApprovalInboxCount } from '@sorark/raku/system'
import { useWorktimeLabels } from '@/components/worktime/use-worktime-labels'
import type { Dashboard } from '@/types/dashboard'

type Tone = 'default' | 'warning' | 'destructive'

const ICON_TONE: Record<Tone, string> = {
  default: 'bg-primary/10 text-primary',
  warning: 'bg-warning/15 text-warning',
  destructive: 'bg-destructive/10 text-destructive',
}

/** 指標タイル：アイコン・ラベル・大きな値・補足。画面へのリンク */
function StatTile({
  icon: Icon,
  label,
  value,
  hint,
  link,
  tone = 'default',
  testId,
}: {
  icon: LucideIcon
  label: string
  value: ReactNode
  hint?: ReactNode
  link: LinkProps
  tone?: Tone
  testId: string
}) {
  return (
    <Link
      {...link}
      data-testid={testId}
      className="group flex min-w-0 flex-col items-start gap-2 rounded-xl border bg-card p-3 shadow-xs transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:flex-row sm:gap-3 sm:p-4"
    >
      <span
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-lg',
          ICON_TONE[tone],
        )}
      >
        <Icon className="size-4.5" aria-hidden />
      </span>
      <span className="w-full min-w-0 space-y-0.5">
        <span className="block truncate text-xs text-muted-foreground">{label}</span>
        <span
          className={cn(
            'block truncate text-xl font-semibold tabular-nums',
            tone === 'destructive' && 'text-destructive',
          )}
        >
          {value}
        </span>
        {hint && (
          <span className="flex min-h-5 items-center gap-1 truncate text-xs text-muted-foreground">
            {hint}
          </span>
        )}
      </span>
    </Link>
  )
}

const isZero = (v: string) => /^0*(\.0*)?$/.test(v)

/** ホーム上部の指標：権限・社員登録の有無に応じて並べる（数値はすべて後台の値） */
export function DashboardStats({ data }: { data: Dashboard }) {
  const { t } = useTranslation()
  // 時間・日数の末尾の 0 を省く（8.00 → 8）
  const { stateMap, hoursText: trim } = useWorktimeLabels()
  const inbox = useApprovalInboxCount() ?? 0
  const { me, orders, billing } = data
  const thisMonth = me?.worktime.at(-1)
  const lastMonth = me && me.worktime.length > 1 ? me.worktime[0] : undefined
  const e = me?.expenses
  // 件数の合計（金額ではない）
  const activeExpenses = e ? e.open + e.returned + e.pending + e.approved + e.confirmed : 0
  const newOrders = orders?.newThisMonth.reduce((n, x) => n + x.count, 0) ?? 0
  const unbilled = billing?.unbilled[0]
  const receivable = billing?.receivables[0]
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" data-testid="dashboard-stats">
      <StatTile
        testId="stat-approvals"
        icon={StampIcon}
        label={t('dashboard.stats.approvals')}
        value={t('dashboard.count', { count: inbox })}
        hint={inbox > 0 ? t('dashboard.stats.approvalsHint') : t('dashboard.stats.allDone')}
        tone={inbox > 0 ? 'warning' : 'default'}
        link={{ to: '/approvals' }}
      />
      {thisMonth && (
        <StatTile
          testId="stat-worktime"
          icon={ClockIcon}
          label={t('dashboard.stats.worktime')}
          value={t('dashboard.my.hours', { hours: trim(thisMonth.totalHours) })}
          hint={
            lastMonth ? (
              <span className="text-warning">
                {t('dashboard.stats.worktimeLastMonth', { month: lastMonth.month })}
              </span>
            ) : (
              <EnumTag value={thisMonth.status} map={stateMap} />
            )
          }
          tone={lastMonth ? 'warning' : 'default'}
          link={{ to: '/worktime', search: { month: (lastMonth ?? thisMonth).month } }}
        />
      )}
      {e && (
        <StatTile
          testId="stat-expenses"
          icon={ReceiptJapaneseYenIcon}
          label={t('dashboard.stats.expenses')}
          value={t('dashboard.count', { count: activeExpenses })}
          hint={
            e.returned > 0 ? (
              <span className="text-warning">
                {t('dashboard.stats.expensesReturned', { count: e.returned })}
              </span>
            ) : (
              t('dashboard.stats.expensesHint')
            )
          }
          tone={e.returned > 0 ? 'warning' : 'default'}
          link={{ to: '/expenses', search: { mine: 'true' } }}
        />
      )}
      {me?.leave && (
        <StatTile
          testId="stat-leave"
          icon={CalendarHeartIcon}
          label={t('dashboard.stats.leave')}
          value={t('dashboard.my.days', { days: trim(me.leave.remaining) })}
          hint={
            me.leave.expireDate ? (
              <span className="text-warning">
                {t('dashboard.stats.leaveExpiring', {
                  days: trim(me.leave.expiring),
                  date: me.leave.expireDate,
                })}
              </span>
            ) : undefined
          }
          link={{ to: '/me' }}
        />
      )}
      {orders && (
        <StatTile
          testId="stat-expiring"
          icon={FileSignatureIcon}
          label={t('dashboard.stats.expiring', { days: 60 })}
          value={t('dashboard.count', { count: orders.expiringCount })}
          hint={t('dashboard.stats.newThisMonth', { count: newOrders })}
          link={{ to: '/orders' }}
        />
      )}
      {unbilled && (
        <StatTile
          testId="stat-unbilled"
          icon={ReceiptTextIcon}
          label={t('dashboard.stats.unbilled')}
          value={t('dashboard.count', { count: unbilled.orders })}
          hint={t('dashboard.stats.unbilledMonth', { month: unbilled.month })}
          tone={unbilled.orders > 0 ? 'warning' : 'default'}
          link={{ to: '/invoices', search: { month: unbilled.month } }}
        />
      )}
      {billing && (
        <StatTile
          testId="stat-overdue"
          icon={WalletIcon}
          label={t('dashboard.stats.overdue')}
          value={
            receivable ? <Amount value={receivable.overdue} currency={receivable.currency} /> : '-'
          }
          hint={
            receivable ? (
              <>
                {t('dashboard.stats.balance')}
                <Amount value={receivable.total} currency={receivable.currency} />
              </>
            ) : (
              t('dashboard.stats.noReceivables')
            )
          }
          tone={receivable && !isZero(receivable.overdue) ? 'destructive' : 'default'}
          link={{ to: '/receivables' }}
        />
      )}
    </div>
  )
}

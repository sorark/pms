import { Link, type LinkProps } from '@tanstack/react-router'
import { differenceInCalendarDays, parseISO } from 'date-fns'
import {
  ChartLineIcon,
  CheckCircle2Icon,
  ChevronRightIcon,
  FileSignatureIcon,
  ListTodoIcon,
  ReceiptTextIcon,
  RefreshCwIcon,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@sorark/raku/core'
import { Amount, EnumTag } from '@sorark/raku/pro'
import { useApprovalInboxCount } from '@sorark/raku/system'
import { Badge } from '@sorark/raku/ui/badge'
import { Button } from '@sorark/raku/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@sorark/raku/ui/card'
import { Skeleton } from '@sorark/raku/ui/skeleton'
import { currentMonth, shiftMonth } from '@/components/invoice/form-values'
import { ProfitTrend, Rate } from '@/components/profit/profit-chart'
import { useWorktimeLabels } from '@/components/worktime/use-worktime-labels'
import { useProfits } from '@/services/profits'
import {
  trimDecimal,
  type BillingSummary,
  type MySummary,
  type OrderSummary,
} from '@/types/dashboard'
import { negative } from '@/types/profit'

/** カード：アイコン付きの見出し・説明・右上のリンク */
function Section({
  icon: Icon,
  title,
  description,
  more,
  children,
  testId,
}: {
  icon: LucideIcon
  title: string
  description?: string
  more?: { label: string; link: LinkProps }
  children: ReactNode
  testId: string
}) {
  return (
    <Card data-testid={testId} aria-label={title} role="region">
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Icon className="size-4" aria-hidden />
          </span>
          <div className="min-w-0 space-y-1 pt-1">
            <CardTitle role="heading" aria-level={2} className="text-base">
              {title}
            </CardTitle>
            {description && <CardDescription>{description}</CardDescription>}
          </div>
        </div>
        {more && (
          <Button variant="ghost" size="sm" className="shrink-0 text-muted-foreground" asChild>
            <Link {...more.link}>
              {more.label}
              <ChevronRightIcon />
            </Link>
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-5">{children}</CardContent>
    </Card>
  )
}

/** 1 行：ラベルと値。リンクがあれば行全体が画面へのリンク */
function Row({ label, value, link }: { label: ReactNode; value: ReactNode; link?: LinkProps }) {
  const body = (
    <>
      <span className="min-w-0 truncate">{label}</span>
      <span className="flex shrink-0 items-center gap-1 tabular-nums">
        {value}
        {link && <ChevronRightIcon className="size-4 text-muted-foreground" />}
      </span>
    </>
  )
  const className = 'flex items-center justify-between gap-3 rounded-md px-2 py-1.5 text-sm'
  return link ? (
    <Link {...link} className={`${className} hover:bg-muted`}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <div className="border-b px-2 pb-1.5 text-xs font-medium text-muted-foreground">{title}</div>
      {children}
    </div>
  )
}

/** 該当なし：対応不要であることが分かるよう、チェックアイコンを添える */
function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-1.5 px-2 py-1.5 text-sm text-muted-foreground">
      <CheckCircle2Icon className="size-4 text-success" aria-hidden />
      {children}
    </p>
  )
}

/** 0 の金額（"0"・"0.00"、文字列で判定） */
const isZero = (v: string) => /^0*(\.0*)?$/.test(v)

const EXPENSE_STATES = ['returned', 'open', 'pending', 'approved', 'confirmed'] as const

/** ① 自分の待ち作業：作業時間・経費・年休・承認待ち（全員） */
export function MyTasks({ me }: { me: MySummary | null }) {
  const { t } = useTranslation()
  const { stateMap } = useWorktimeLabels()
  const inbox = useApprovalInboxCount()
  const expenseRows = me ? EXPENSE_STATES.filter((s) => me.expenses[s] > 0) : []
  return (
    <Section icon={ListTodoIcon} title={t('dashboard.my.title')} testId="dashboard-my">
      {!!inbox && (
        <Row
          label={t('dashboard.my.approvals')}
          value={<Badge>{t('dashboard.count', { count: inbox })}</Badge>}
          link={{ to: '/approvals' }}
        />
      )}
      {!me ? (
        <Empty>{t('dashboard.my.noEmployee')}</Empty>
      ) : (
        <>
          <Group title={t('dashboard.my.worktime')}>
            {me.worktime.map((w) => (
              <Row
                key={w.month}
                label={w.month}
                value={
                  <>
                    <span className="text-muted-foreground">
                      {t('dashboard.my.hours', { hours: trimDecimal(w.totalHours) })}
                    </span>
                    <EnumTag value={w.status} map={stateMap} />
                  </>
                }
                link={{ to: '/worktime', search: { month: w.month } }}
              />
            ))}
          </Group>
          <Group title={t('dashboard.my.expenses')}>
            {expenseRows.length === 0 ? (
              <Empty>{t('dashboard.my.noExpenses')}</Empty>
            ) : (
              expenseRows.map((s) => (
                <Row
                  key={s}
                  label={t(`dashboard.my.expenseStates.${s}`)}
                  value={t('dashboard.count', { count: me.expenses[s] })}
                  link={{ to: '/expenses', search: { mine: 'true' } }}
                />
              ))
            )}
          </Group>
          {me.leave && (
            <Group title={t('dashboard.my.leave')}>
              <Row
                label={t('dashboard.my.leaveRemaining')}
                value={t('dashboard.my.days', { days: trimDecimal(me.leave.remaining) })}
                link={{ to: '/me' }}
              />
              {me.leave.expireDate && (
                <p className="px-2 text-xs text-warning">
                  {t('dashboard.my.leaveExpiring', {
                    days: trimDecimal(me.leave.expiring),
                    date: me.leave.expireDate,
                  })}
                </p>
              )}
            </Group>
          )}
        </>
      )}
    </Section>
  )
}

/** ② 経営：今月・前月の粗利、12 か月の推移、粗利率の低い受注（profit:view） */
export function ProfitSection() {
  const { t } = useTranslation()
  const month = currentMonth()
  const last = shiftMonth(month, -1)
  const { data: trend } = useProfits({ from: shiftMonth(month, -11), to: month })
  const { data: recent } = useProfits({ from: shiftMonth(month, -2), to: month, groupBy: 'order' })
  // 粗利率の低い順（受注なし・売上のない行は除く。並べ替えのみで計算はしない）
  const low = (recent?.rows ?? [])
    .filter((r) => r.id && r.amounts.rate != null)
    .sort((a, b) => Number(a.amounts.rate) - Number(b.amounts.rate))
    .slice(0, 5)
  const currencies = [...new Set(trend?.months.map((m) => m.currency) ?? [])]
  return (
    <Section
      icon={ChartLineIcon}
      title={t('dashboard.profit.title')}
      description={t('dashboard.profit.description')}
      more={{ label: t('dashboard.profit.more'), link: { to: '/profits' } }}
      testId="dashboard-profit"
    >
      {!trend ? (
        <Skeleton className="h-72" />
      ) : (
        currencies.map((currency) => {
          const months = trend.months.filter((m) => m.currency === currency)
          return (
            <div key={currency} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {[month, last].map((m) => {
                  const x = months.find((v) => v.month === m)
                  return (
                    <div key={m} className="space-y-1 rounded-lg bg-muted/50 p-3">
                      <div className="text-xs text-muted-foreground">
                        {t(
                          m === month ? 'dashboard.profit.thisMonth' : 'dashboard.profit.lastMonth',
                          {
                            month: m,
                          },
                        )}
                      </div>
                      <Amount
                        value={x?.amounts.profit ?? '0'}
                        currency={currency}
                        className={cn(
                          'block text-2xl font-semibold tabular-nums',
                          negative(x?.amounts.profit ?? '0') && 'text-destructive',
                        )}
                      />
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>
                          {t('profit.fields.sales')}{' '}
                          <Amount value={x?.amounts.sales ?? '0'} currency={currency} />
                        </span>
                        <Rate value={x?.amounts.rate} />
                      </div>
                    </div>
                  )
                })}
              </div>
              <ProfitTrend
                currency={currency}
                months={months}
                multiple={currencies.length > 1}
                bare
              />
            </div>
          )
        })
      )}
      <Group title={t('dashboard.profit.lowRate')}>
        {low.length === 0 ? (
          <Empty>{t('dashboard.none')}</Empty>
        ) : (
          low.map((r) => (
            <Row
              key={`${r.id}-${r.currency}`}
              label={`${r.code} ${r.name}`}
              value={<Rate value={r.amounts.rate} />}
              link={{ to: '/orders/$id', params: { id: r.id! } }}
            />
          ))
        )}
      </Group>
    </Section>
  )
}

/** ③ 受注：終了が近い受注（契約更新）、今月の受注、見込み（order:view） */
export function OrderSection({ orders }: { orders: OrderSummary }) {
  const { t } = useTranslation()
  return (
    <Section
      icon={FileSignatureIcon}
      title={t('dashboard.orders.title')}
      more={{ label: t('dashboard.orders.more'), link: { to: '/orders' } }}
      testId="dashboard-orders"
    >
      <Group title={t('dashboard.orders.expiring', { count: orders.expiringCount, days: 60 })}>
        {orders.expiring.length === 0 ? (
          <Empty>{t('dashboard.none')}</Empty>
        ) : (
          orders.expiring.map((o) => {
            const left = differenceInCalendarDays(parseISO(o.endDate), new Date())
            return (
              <div
                key={o.id}
                className="flex items-center justify-between gap-3 rounded-md px-2 py-2 text-sm hover:bg-muted/50"
              >
                <Link to="/orders/$id" params={{ id: o.id }} className="min-w-0 space-y-0.5">
                  <span className="block truncate font-medium hover:text-primary hover:underline">
                    {o.title}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {o.number} ・ {o.partnerName} ・{' '}
                    {t('dashboard.orders.endDate', { date: o.endDate })}
                  </span>
                </Link>
                <span className="flex shrink-0 items-center gap-2">
                  {o.renewed ? (
                    <Badge variant="outline" className="border-success text-success">
                      <CheckCircle2Icon />
                      {t('dashboard.orders.renewed')}
                    </Badge>
                  ) : (
                    <>
                      <Badge
                        variant="outline"
                        className={cn(
                          'tabular-nums',
                          left <= 30 ? 'border-warning text-warning' : 'text-muted-foreground',
                        )}
                      >
                        {t('dashboard.orders.daysLeft', { count: Math.max(left, 0) })}
                      </Badge>
                      <Button variant="outline" size="sm" asChild>
                        <Link to="/orders/new" search={{ renewFrom: o.id }}>
                          <RefreshCwIcon />
                          {t('order.renewal.button')}
                        </Link>
                      </Button>
                    </>
                  )}
                </span>
              </div>
            )
          })
        )}
      </Group>
      <Group title={t('dashboard.orders.newThisMonth')}>
        <CountAmounts list={orders.newThisMonth} link={{ to: '/orders' }} />
      </Group>
      <Group title={t('dashboard.orders.prospects')}>
        <CountAmounts
          list={orders.prospects}
          link={{ to: '/orders', search: { status: 'prospect' } }}
        />
      </Group>
    </Section>
  )
}

function CountAmounts({ list, link }: { list: OrderSummary['newThisMonth']; link: LinkProps }) {
  const { t } = useTranslation()
  if (list.length === 0) return <Empty>{t('dashboard.none')}</Empty>
  return list.map((x) => (
    <Row
      key={x.currency}
      label={t('dashboard.count', { count: x.count })}
      value={<Amount value={x.amount} currency={x.currency} />}
      link={link}
    />
  ))
}

/** ④ 請求・入金：請求書を作っていない受注、売掛金の残高と期限超過（invoice:view） */
export function BillingSection({ billing }: { billing: BillingSummary }) {
  const { t } = useTranslation()
  return (
    <Section
      icon={ReceiptTextIcon}
      title={t('dashboard.billing.title')}
      more={{ label: t('dashboard.billing.more'), link: { to: '/receivables' } }}
      testId="dashboard-billing"
    >
      <Group title={t('dashboard.billing.unbilled')}>
        {billing.unbilled.map((u) => (
          <Row
            key={u.month}
            label={u.month}
            value={
              u.orders > 0 ? (
                <Badge variant="outline" className="border-warning text-warning">
                  {t('dashboard.count', { count: u.orders })}
                </Badge>
              ) : (
                t('dashboard.count', { count: 0 })
              )
            }
            link={{ to: '/invoices', search: { month: u.month } }}
          />
        ))}
      </Group>
      <Group title={t('dashboard.billing.receivables')}>
        {billing.receivables.length === 0 ? (
          <Empty>{t('dashboard.none')}</Empty>
        ) : (
          billing.receivables.map((r) => (
            <div key={r.currency} className="space-y-1">
              <Row
                label={t('dashboard.billing.balance', { count: r.invoiceCount })}
                value={<Amount value={r.total} currency={r.currency} />}
                link={{ to: '/receivables' }}
              />
              <Row
                label={t('dashboard.billing.overdue')}
                value={
                  <Amount
                    value={r.overdue}
                    currency={r.currency}
                    className={isZero(r.overdue) ? '' : 'text-destructive'}
                  />
                }
                link={{ to: '/receivables' }}
              />
            </div>
          ))
        )}
      </Group>
    </Section>
  )
}

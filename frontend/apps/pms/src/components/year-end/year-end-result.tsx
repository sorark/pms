import { useTranslation } from 'react-i18next'
import { Amount, Descriptions, SectionTitle, type DescriptionItem } from '@sorark/raku/pro'
import { Card, CardContent } from '@sorark/raku/ui/card'
import type { YearEnd } from '@/types/year-end'

type Result = NonNullable<YearEnd['result']>
type AmountKey = Exclude<
  keyof Result,
  'runId' | 'runMonth' | 'payDate' | 'runConfirmed' | 'stale' | 'excluded' | 'difference'
>

const INCOME: AmountKey[] = [
  'salary',
  'salaryIncome',
  'incomeAdjustment',
  'adjustedIncome',
  'totalIncome',
]
const DEDUCTIONS: AmountKey[] = [
  'socialInsurance',
  'lifeInsurance',
  'earthquakeInsurance',
  'spouseDeduction',
  'specificRelative',
  'dependentDeduction',
  'disabilityDeduction',
  'widowDeduction',
  'workingStudentDeduction',
  'basicDeduction',
  'deductionTotal',
]
const TAX: AmountKey[] = [
  'taxableIncome',
  'computedTax',
  'housingLoanCredit',
  'incomeTax',
  'annualTax',
  'withheldTax',
]

/** 年税額の計算結果（源泉徴収簿の年末調整欄）。12 月に支給する給与の計算で作られる */
export function YearEndResultCard({ data }: { data: YearEnd }) {
  const { t } = useTranslation()
  const r = data.result
  if (!r) return null
  const label = (k: string) => t(`yearEnd.result.${k}` as never)
  const items = (keys: AmountKey[]): DescriptionItem[] =>
    keys.map((k) => ({ label: label(k), value: <Amount value={r[k]} currency={data.currency} /> }))
  const diff = r.difference
  const diffLabel = diff.startsWith('-')
    ? label('refund')
    : diff === '0'
      ? label('even')
      : label('shortage')
  return (
    <Card data-testid="year-end-result">
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <SectionTitle>{label('title')}</SectionTitle>
          <span className="text-sm text-muted-foreground">
            {t('yearEnd.result.source', { month: r.runMonth, payDate: r.payDate })}
            {!r.runConfirmed && `（${label('draft')}）`}
          </span>
        </div>
        {r.stale && (
          <p className="rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm">
            {label('stale')}
          </p>
        )}
        {r.excluded ? (
          <p className="rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm">
            {t(`yearEnd.result.excluded.${r.excluded}`)}
          </p>
        ) : (
          <>
            <div className="flex items-baseline gap-3 rounded-md bg-muted/50 px-4 py-3">
              <span className="text-sm text-muted-foreground">{diffLabel}</span>
              <span className="text-2xl font-semibold tabular-nums">
                <Amount value={diff.replace(/^-/, '')} currency={data.currency} />
              </span>
              <span className="text-sm text-muted-foreground">
                {label('annualTax')} <Amount value={r.annualTax} currency={data.currency} />
              </span>
            </div>
            <section className="space-y-3">
              <SectionTitle>{label('income')}</SectionTitle>
              <Descriptions items={items(INCOME)} columns={3} />
            </section>
            <section className="space-y-3">
              <SectionTitle>{label('deductions')}</SectionTitle>
              <Descriptions items={items(DEDUCTIONS)} columns={3} />
            </section>
            <section className="space-y-3">
              <SectionTitle>{label('tax')}</SectionTitle>
              <Descriptions items={items(TAX)} columns={3} />
            </section>
          </>
        )}
      </CardContent>
    </Card>
  )
}

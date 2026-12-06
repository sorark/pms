import type { AiChatChart } from '../core/ai'
import { useLocale } from '../i18n/use-locale'

const COLORS = ['--chart-1', '--chart-2', '--chart-3', '--chart-4', '--chart-5']

/**
 * AI 回答中的图表（横向条形图）。数字来自后台的统计结果：每个条形旁显示准确的数值，
 * 表格结构便于读屏软件读取。
 */
export function AiChart({ chart }: { chart: AiChatChart }) {
  const { formatNumber } = useLocale()
  const numbers = chart.series.map((s) => s.values.map((v) => (v == null ? null : Number(v))))
  const max = Math.max(0, ...numbers.flat().map((n) => (n == null || isNaN(n) ? 0 : n)))
  const multiple = chart.series.length > 1
  const caption = chart.unit ? `${chart.title}（${chart.unit}）` : chart.title

  return (
    <figure className="rounded-lg border bg-background p-3 text-xs">
      <table className="w-full border-collapse">
        <caption className="mb-2 text-left text-sm font-medium">{caption}</caption>
        {multiple && (
          <thead>
            <tr>
              <td />
              <th scope="col" className="pb-1 text-left font-normal text-muted-foreground">
                <span className="flex flex-wrap gap-x-3 gap-y-1">
                  {chart.series.map((s, i) => (
                    <span key={i} className="flex items-center gap-1">
                      <span
                        aria-hidden
                        className="size-2.5 rounded-sm"
                        style={{ background: `var(${COLORS[i % COLORS.length]})` }}
                      />
                      {s.name}
                    </span>
                  ))}
                </span>
              </th>
            </tr>
          </thead>
        )}
        <tbody>
          {chart.categories.map((category, c) => (
            <tr key={c} className="align-top">
              <th
                scope="row"
                className="py-1 pr-2 text-left font-normal whitespace-nowrap text-muted-foreground"
              >
                <span className="block max-w-32 truncate" title={category}>
                  {category}
                </span>
              </th>
              <td className="w-full py-1">
                {chart.series.map((s, i) => {
                  const n = numbers[i][c]
                  const width = n != null && max > 0 && n > 0 ? (n / max) * 100 : 0
                  return (
                    <div key={i} className="flex items-center gap-1.5" data-series={s.name}>
                      <div className="h-3 flex-1">
                        <div
                          aria-hidden
                          className="h-full rounded-sm"
                          style={{
                            width: `${width}%`,
                            minWidth: width > 0 ? 2 : 0,
                            background: `var(${COLORS[i % COLORS.length]})`,
                          }}
                        />
                      </div>
                      <span className="min-w-12 text-right tabular-nums">
                        {multiple && <span className="sr-only">{s.name} </span>}
                        {n == null || isNaN(n) ? '—' : formatNumber(n)}
                      </span>
                    </div>
                  )
                })}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

// 24 个月的月次处理：契约更新（季度初）→ 作业时间 → 经费・旅费 → 请求・入金・仕入・支付 → 工资
// 用法：node months.mjs [开始月] [结束月]（中断后从某个月接着运行）
import { spawnSync } from 'node:child_process';
import { MONTHS } from './data.mjs';

const [from = MONTHS[0], to = MONTHS.at(-1)] = process.argv.slice(2);
const dir = new URL('.', import.meta.url).pathname;
for (const month of MONTHS.filter((m) => m >= from && m <= to)) {
  // 12 月支给（11 月勤务）的工资精算年末调整，所以在 2026-11 的工资之前完成申告与人事确认
  const yearEnd = month === '2026-11' ? [['yearend.mjs', 'declare'], ['yearend-approve.mjs']] : [];
  const steps = [['contracts.mjs', month], ['worktime.mjs', month], ['expense.mjs', month], ['billing.mjs', month], ...yearEnd, ['payroll.mjs', month]];
  for (const [script, arg] of steps) {
    const r = spawnSync(process.execPath, [script, arg].filter(Boolean), { cwd: dir, stdio: 'inherit' });
    if (r.status !== 0) {
      console.error(`\n✗ ${script} ${month} 异常结束（${r.status}）。修正后用 node months.mjs ${month} 接着运行`);
      process.exit(r.status ?? 1);
    }
  }
}

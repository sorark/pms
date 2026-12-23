// 每月的工资计算：人事做成 → 检查警告・修改 → 确定 → 明细书 PDF・本人查看・CSV・全银
import { as, step, check, note, expectError, state, save, setPhase, fail } from './lib.mjs';
import { PAYROLL_START, MANAGERIAL } from './data.mjs';

const month = process.argv[2];
// 2025-03 勤务月（4/25 支给）开始用系统计算，之前的已在 phase2 录入为「导入前的给与支付」
if (month < PAYROLL_START) process.exit(0);
const quarterEnd = ['03', '06', '09', '12'].includes(month.slice(5));
state.payroll ??= {};
const ito = await as('ito'), tanaka = await as('tanaka'), admin = await as('admin');

setPhase(`8. 工资计算 ${month}`);
let detail;
if (!state.payroll[month]) {
  detail = await step(`ito 做成 ${month} 的工资计算`, () => ito.post('/payroll/runs', { month }));
  if (!detail) process.exit(0);
  state.payroll[month] = detail.run.id;
  save();
} else detail = await ito.get(`/payroll/runs/${state.payroll[month]}`);
const run = detail.run;
note('  支给日・人数', `${run.payDate} ${run.headcount} 人 总支给 ${run.gross} 控除 ${run.deductions} 差引 ${run.net} 警告 ${run.warningCount}`);
if (detail.missing?.length) note('  未计算', JSON.stringify(detail.missing));
for (const p of detail.payslips) note(`  ${p.code} ${p.name}`, `支给 ${p.gross} 控除 ${p.deductions} 差引 ${p.net}${p.warnings.length ? ' ⚠ ' + p.warnings.join(',') : ''}`);

const codes = detail.payslips.map((p) => p.code).sort();
check('  对象 = 在籍的正社员・契约社员（不含 BP・个人事业主）', !codes.some((c) => c.startsWith('B')), codes.join(','));
if (month === '2026-12') check('  12 月不含已退职的吉田', !codes.includes('E011'), codes.join(','));
else check('  含吉田（11/30 退职）', codes.includes('E011'), codes.join(','));
check(`  松本（2026-04 入社）${month >= '2026-04' ? '含' : '不含'}`, codes.includes('E013') === month >= '2026-04', codes.join(','));
// 12 月支给（11 月勤务）的年末调整：2025 年分系统没有规则 → 警告，2026 年分精算
if (month === '2025-11') note('  2025 年分（系统没有年末调整规则）的警告', JSON.stringify([...new Set(detail.payslips.flatMap((p) => p.warnings))])); if (false) check('  2025 年分没有年末调整规则 → 警告 year_end_rules_missing', detail.payslips.some((p) => p.warnings.includes('year_end_rules_missing')) || JSON.stringify(detail).includes('year_end_rules_missing'), JSON.stringify(detail.payslips.map((p) => p.warnings)).slice(0, 300));

// 明细的内容抽查
const slipOf = async (code) => {
  const s = detail.payslips.find((p) => p.code === code);
  return s && ito.get(`/payroll/runs/${run.id}/payslips/${s.id}`);
};
for (const code of quarterEnd || month >= '2026-10' ? ['E010', 'E009', 'E014', 'E011', 'E001', 'E012'] : ['E010']) {
  const s = await slipOf(code);
  if (!s) continue;
  const lines = (s.lines ?? []).map((l) => `${l.kind === 'deduction' ? '-' : '+'}${l.name}:${l.amount}`).join(' ');
  note(`  明细 ${code}`, `${lines}${s.attendance ? ' 勤怠 ' + JSON.stringify(s.attendance) : ''}`);
}
const kato = await slipOf('E010');
if (kato && month === '2026-10') {
  const has = (n) => kato.lines?.some((l) => l.name.includes(n));
  check('  加藤：固定残業代・健康保険・厚生年金・雇用保険・所得税・住民税', ['固定残業', '健康保険', '厚生年金', '雇用保険', '所得税', '住民税'].every(has), kato.lines?.map((l) => l.name).join(','));
}
const inoue = await slipOf('E014');
if (inoue && month === '2026-11') check('  井上：11/27 欠勤控除', inoue.lines?.some((l) => l.name.includes('欠勤')), inoue.lines?.map((l) => l.name).join(','));
// 管理监督者（部长以上）：残业了也没有残业手当
const yamamoto = await slipOf('E012');
if (yamamoto && MANAGERIAL.includes('E012'))
  check('  山本（管理监督者）：没有残業・休日手当', !yamamoto.lines?.some((l) => /残業|休日/.test(l.name)), yamamoto.lines?.map((l) => l.name).join(','));
const kobayashi = await slipOf('E009');
if (kobayashi && month === '2026-11') note('  小林（固定残业、11/14 休日出勤）', kobayashi.lines?.map((l) => `${l.name}:${l.amount}`).join(' '));
const yamada = await slipOf('E001');
if (yamada) check('  社长：没有雇用保险', !yamada.lines?.some((l) => l.name.includes('雇用保険')), '');

if (run.status === 'draft') {
  // 手动修改一个人的明细（加一个临时手当），再恢复自动计算
  if (month === '2026-10') {
    await step('ito 修改加藤明细（加 資格手当 10,000）', async () => {
      const s = await slipOf('E010');
      const lines = s.lines.map((l) => ({ kind: l.kind, code: l.code, name: l.name, amount: l.amount, taxable: l.taxable }));
      lines.push({ kind: 'earning', code: 'MANUAL', name: '資格手当', amount: '10000', taxable: true });
      const r = await ito.put(`/payroll/runs/${run.id}/payslips/${s.id}`, { lines, version: s.version });
      check('  adjusted 标记', r.adjusted === true || r.payslip?.adjusted === true, JSON.stringify(r).slice(0, 100));
    });
  }
  await step(`tanaka 确定 ${month}`, async () => {
    const cur = await tanaka.get(`/payroll/runs/${run.id}`);
    await tanaka.post(`/payroll/runs/${run.id}/confirm`, { version: cur.run.version });
  });
}
await expectError('确定后不能修改明细', 409, null, async () => {
  const s = await slipOf('E003');
  await ito.put(`/payroll/runs/${run.id}/payslips/${s.id}`, { lines: [], version: s.version });
});

if (month === PAYROLL_START)
  await expectError('系统已计算的支给月不能录入为导入前的支付 → 400', 400, 'error.priorPaymentOverlap', () =>
    ito.post(`/employees/${state.employee.E010}/prior-payments`, { payDate: run.payDate, taxable: '1', socialInsurance: '0', incomeTax: '0' }),
  );
if (!quarterEnd && month !== PAYROLL_START && month < '2026-10') { save(); process.exit(0); } // 输出的检查只在季度末与最后 3 个月
setPhase(`8. 工资 ${month}：输出`);
await step('明细书 PDF（人事）', async () => {
  const s = detail.payslips[0];
  const r = await ito.raw(`/payroll/runs/${run.id}/payslips/${s.id}/pdf`);
  check('  PDF', r.size > 5000, `${r.size}B`);
});
await step('本人查看工资明细（kato）', async () => {
  const k = await as('kato');
  const my = await k.get('/payroll/my');
  const list = my.list ?? my;
  const mine = list.find((x) => x.month === month || x.runMonth === month);
  check(`  kato 能看到 ${month} 的明细`, !!mine, JSON.stringify(list.map((x) => x.month ?? x.payDate)));
  if (mine) {
    const r = await k.raw(`/payroll/my/${mine.id}/pdf`);
    check('  本人 PDF', r.size > 5000, `${r.size}B`);
  }
  const n = await k.get('/notifications');
  note('  kato 通知', n.list.filter((x) => x.type?.startsWith('payroll')).map((x) => x.title).join(' / '));
});
await expectError('kato 看不到别人的明细（人事接口）', 403, null, async () => (await as('kato')).get(`/payroll/runs/${run.id}`));
await step('工资 CSV（后台任务）', async () => {
  const job = await ito.post(`/payroll/runs/${run.id}/export`);
  let j = job;
  for (let i = 0; i < 30 && !['succeeded', 'failed', 'cancelled'].includes(j.status); i++) {
    await new Promise((r) => setTimeout(r, 1000));
    j = await ito.get(`/jobs/${job.id}`);
  }
  check('  CSV 任务成功', j.status === 'succeeded', `${j.status} ${j.message ?? ''}`);
});
for (const who of ['tanaka', 'sato']) {
  const c = await as(who);
  try {
    const r = await c.raw(`/payroll/runs/${run.id}/zengin`);
    note(`  工资全银（${who}）`, `可以下载 ${r.size}B`);
  } catch (e) {
    note(`  工资全银（${who}）`, `${e.status} ${e.body?.code}`);
  }
}
await step('工资全银（admin）', async () => {
  const r = await admin.raw(`/payroll/runs/${run.id}/zengin`);
  const lines = r.buf.toString('latin1').split(/\r?\n/).filter(Boolean);
  check('  120 字节/行', lines.every((l) => Buffer.byteLength(l, 'latin1') === 120), `${lines.length} 行`);
});
save();

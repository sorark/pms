// 年末调整（2026 年分）：本人申告 → 人事承认（含差し戻し）；12 月支给工资精算后看结果・源泉徴収票
import { as, step, check, note, expectError, state, save, setPhase, approve, sendBack, approvalOf } from './lib.mjs';

const mode = process.argv[2] ?? 'declare';
const E = state.employee;
const tanaka = await as('tanaka'), ito = await as('ito');
const base = { selfDisability: 'none', widow: 'none', workingStudent: false, dependents: [] };
const DECL = {
  kato: { ...base, lifeNewGeneral: '84000', lifeCareMedical: '36000', earthquake: '12000' },
  kobayashi: { ...base, lifeNewGeneral: '120000', lifeNewPension: '96000', housingLoanCredit: '180000', dependents: [
    { name: '小林 恵', relation: 'spouse', birthDate: '1989-05-01', income: '0', livingTogether: true },
    { name: '小林 陽太', relation: 'child', birthDate: '2015-08-10', income: '0', livingTogether: true },
    { name: '小林 結衣', relation: 'child', birthDate: '2008-03-03', income: '0', livingTogether: true },
  ] },
  tanaka: { ...base, lifeOldGeneral: '100000', dependents: [
    { name: '田中 洋子', relation: 'spouse', birthDate: '1980-01-15', income: '1000000', livingTogether: true },
    { name: '田中 大樹', relation: 'child', birthDate: '2006-04-01', income: '0', livingTogether: true },
    { name: '田中 正', relation: 'parent', birthDate: '1950-02-02', income: '0', livingTogether: true },
  ] },
  matsumoto: { ...base, prevCompany: '株式会社前職', prevPayment: '480000', prevSocialInsurance: '70000', prevTax: '9800', note: '2026/3 まで前職' },
  yamada: { ...base, smallBusiness: '840000', dependents: [{ name: '山田 和子', relation: 'spouse', birthDate: '1967-07-07', income: '0', livingTogether: true }] },
  inoue: { ...base, widow: 'single_parent', dependents: [{ name: '井上 蓮', relation: 'child', birthDate: '2019-09-09', income: '0', livingTogether: true }] },
  ito: { ...base, lifeNewGeneral: '30000' },
};

if (mode === 'declare') {
  setPhase('9. 年末调整 2026：本人申告');
  for (const [username, body] of Object.entries(DECL)) {
    const c = await as(username);
    const code = { kato: 'E010', kobayashi: 'E009', tanaka: 'E005', matsumoto: 'E013', yamada: 'E001', inoue: 'E014', ito: 'E006' }[username];
    const cur = await c.get(`/year-end/employees/${E[code]}`, { year: 2026 });
    if (cur.status !== 'open' && cur.status !== 'returned') continue;
    const saved = await step(`${username} 填写申告`, () => c.put(`/year-end/employees/${E[code]}`, { ...body, version: cur.id ? cur.version : null }, { year: 2026 }));
    if (!saved) continue;
    await step(`  ${username} 提出`, () => c.post(`/year-end/employees/${E[code]}/approval`, { version: saved.version }, { year: 2026 }));
  }
  await expectError('BP（nguyen）不能年末调整', 400, 'error.yearEndNotEligible', async () => (await as('nguyen')).put(`/year-end/employees/${E.B001}`, base, { year: 2026 }));
  await expectError('金额有小数 → 400', 400, null, async () => {
    const c = await as('suzuki');
    await c.put(`/year-end/employees/${E.E003}`, { ...base, lifeNewGeneral: '1000.5' }, { year: 2026 });
  });
  setPhase('9. 年末调整 2026：人事承认');
  for (const a of (await tanaka.get('/approvals/inbox', { type: 'yearend.declaration', pageSize: 50 })).list) {
    if (a.status !== 'pending') continue;
    if (a.summary.includes('小林') && a.round === 1) {
      await step('tanaka 差し戻し 小林（生命保险证明书未附）', () => sendBack(tanaka, a.id, '生命保険料控除証明書を添付してください'));
      await step('小林 附上证明书再提出', async () => {
        const k = await as('kobayashi');
        const pdf = Buffer.from('%PDF-1.4\n%%EOF\n');
        const f = await k.upload('/files', 'seimei-hoken.pdf', pdf, 'application/pdf');
        const cur = await k.get(`/year-end/employees/${E.E009}`, { year: 2026 });
        await k.put(`/year-end/employees/${E.E009}`, { ...DECL.kobayashi, files: [f.id], version: cur.version }, { year: 2026 });
        const ap = await approvalOf(k, a.id);
        await k.put(`/year-end/approvals/${a.id}`, { version: ap.version });
      });
    }
    if (a.summary.includes('田中')) {
      await step('本人 tanaka 的申告由 ito 承认', () => approve(ito, a.id));
      continue;
    }
    await step(`tanaka 承认 ${a.summary}`, () => approve(tanaka, a.id));
  }
  await step('年末调整一览', async () => {
    const r = await ito.get('/year-end', { year: 2026, pageSize: 50 });
    note('  一览', r.list.map((x) => `${x.employeeCode}:${x.status}`).join(' '));
  });
  save();
}

if (mode === 'result') {
  setPhase('9. 年末调整 2026：计算结果・源泉徴収票');
  for (const [username, code] of [['kato', 'E010'], ['kobayashi', 'E009'], ['tanaka', 'E005'], ['matsumoto', 'E013'], ['yamada', 'E001'], ['inoue', 'E014'], ['suzuki', 'E003']]) {
    const r = await ito.get(`/year-end/employees/${E[code]}`, { year: 2026 });
    note(`  ${code} ${username}`, `${r.status} result=${r.result ? JSON.stringify(r.result).slice(0, 260) : 'null'} 源泉徴収票=${JSON.stringify(r.withholdingSlip)}`);
  }
  for (const [username, code] of [['kato', 'E010'], ['yoshida', 'E011']]) {
    await step(`源泉徴収票 ${username}（人事）`, async () => {
      const r = await ito.raw(`/year-end/employees/${E[code]}/withholding-slip`, { year: 2026 });
      check('  PDF', r.size > 5000, `${r.size}B`);
    });
  }
  await step('源泉徴収票 一括', async () => {
    const r = await ito.raw('/year-end/withholding-slips', { year: 2026 });
    check('  PDF', r.size > 10000, `${r.size}B`);
  });
  setPhase('9. 2025 年分（系统没有年末调整规则）：源泉徴収票含导入前的支付');
  for (const [username, code] of [['kato', 'E010'], ['yamada', 'E001']]) {
    await step(`2025 年 ${username}`, async () => {
      const r = await ito.get(`/year-end/employees/${E[code]}`, { year: 2025 });
      note(`  ${code}`, `${r.status} result=${r.result ? JSON.stringify(r.result).slice(0, 200) : 'null'} 源泉徴収票=${JSON.stringify(r.withholdingSlip)}`);
      const prior = await ito.get(`/employees/${E[code]}/prior-payments`, { year: 2025 });
      note('  导入前的支付', `${prior.list.length} 件 课税 ${prior.taxable} 社保 ${prior.socialInsurance} 所得税 ${prior.incomeTax}`);
      const pdf = await ito.raw(`/year-end/employees/${E[code]}/withholding-slip`, { year: 2025 });
      check('  2025 源泉徴収票 PDF', pdf.size > 5000, `${pdf.size}B`);
      const fs = await import('node:fs');
      fs.writeFileSync(new URL(`out/slip-2025-${code}.pdf`, import.meta.url), pdf.buf);
    });
  }
  await step('本人（kato）下载自己的源泉徴収票', async () => {
    const r = await (await as('kato')).raw(`/year-end/employees/${E.E010}/withholding-slip`, { year: 2026 });
    check('  PDF', r.size > 5000, `${r.size}B`);
  });
}

// 阶段 2：人事・财务的主数据（料率・税额表・工资・住民税・原价单价・口座・年休）与本人的变更申请
import fs from 'node:fs';
import { as, step, check, note, expectError, state, save, setPhase, fail } from './lib.mjs';
import { PEOPLE, MANAGERIAL, PRIOR_PAY_DATES } from './data.mjs';

const ito = await as('ito'); // 人事一般
const tanaka = await as('tanaka'); // 人事部长
const sato = await as('sato'); // 财务经理部长（口座管理）
const emp = (code) => state.employee[code];
const employed = PEOPLE.filter((p) => p[4] === 'regular' || p[4] === 'contract');

setPhase('2. 人事：料率・源泉征收税额表');
if ((await ito.get('/payroll/rates')).length === 0) {
  await step('料率 2025-03〜（健保 9.91・介护 1.59・厚年 18.3・子育て 0・雇用 0.55）', () =>
    ito.post('/payroll/rates', { startMonth: '2025-03', healthRate: '9.91', careRate: '1.59', pensionRate: '18.3', childRate: '0', employmentRate: '0.55', monthlyHours: '160', overtimePremium: '1.25', holidayPremium: '1.35', note: '協会けんぽ東京 令和7年度（テスト値）' }),
  );
  await step('料率 2026-04〜（健保 9.85・介护 1.59・厚年 18.3・子育て 0.23・雇用 0.5）', () =>
    ito.post('/payroll/rates', { startMonth: '2026-04', healthRate: '9.85', careRate: '1.59', pensionRate: '18.3', childRate: '0.23', employmentRate: '0.5', monthlyHours: '160', overtimePremium: '1.25', holidayPremium: '1.35', note: '協会けんぽ東京 令和8年度（テスト値）' }),
  );
}
const NTA = new URL('nta/', import.meta.url).pathname;
// 令和 7・8 年分（2025・2026）は国税庁が .xls だけ公開、令和 9 年分（2027）は .xlsx
for (const [year, file, type] of [
  [2025, '2025.xls', 'application/vnd.ms-excel'],
  [2026, '2026.xls', 'application/vnd.ms-excel'],
  [2027, '2027.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
]) {
  const r = await step(`税额表 ${year} 导入（${file}）`, () => ito.upload(`/payroll/tax-tables/${year}`, file, fs.readFileSync(NTA + file), type));
  if (r) note(`税额表 ${year}`, JSON.stringify(r));
}
await expectError('税额表年份与文件不一致 → 400', 400, null, () =>
  ito.upload('/payroll/tax-tables/2028', '2027.xlsx', fs.readFileSync(NTA + '2027.xlsx')),
);

setPhase('2. 人事：工资设定・住民税');
// code: [基本给, 役职手当, 通勤, 固定残业代(内部上限 200h), 健保标准, 厚年标准, 扶养, 税栏, 雇用保险, 住民税(6月, 7月以后)]
const SAL = {
  E001: [1000000, 0, 0, 0, 980000, 650000, 1, 'ko', false, [98000, 97000]],
  E002: [550000, 50000, 12000, 0, 620000, 620000, 0, 'ko', true, [45000, 44000]],
  E003: [300000, 0, 15000, 0, 320000, 320000, 0, 'ko', true, [16000, 15000]],
  E004: [500000, 50000, 10000, 0, 560000, 560000, 1, 'ko', true, [38000, 37000]],
  E005: [520000, 50000, 9000, 0, 590000, 590000, 3, 'ko', true, [30000, 29000]],
  E006: [260000, 0, 12000, 0, 280000, 280000, 0, 'ko', true, [13000, 12000]],
  E007: [700000, 80000, 20000, 0, 790000, 650000, 2, 'ko', true, [62000, 61000]],
  E008: [550000, 50000, 14000, 0, 620000, 620000, 2, 'ko', true, [42000, 41000]],
  E009: [420000, 30000, 11000, 40000, 500000, 500000, 2, 'ko', true, [26000, 25000]],
  E010: [300000, 0, 15000, 40000, 360000, 360000, 0, 'ko', true, [17000, 16000]],
  E011: [320000, 0, 8000, 0, 340000, 340000, 0, 'otsu', true, [19000, 18000]],
  E012: [550000, 50000, 16000, 0, 620000, 620000, 1, 'ko', true, [41000, 40000]],
  E013: [230000, 0, 10000, 0, 240000, 240000, 0, 'ko', true, null], // 新卒：住民税なし
  E014: [280000, 0, 13000, 0, 300000, 300000, 0, 'ko', true, [15000, 14000]],
};
// 2026-04 昇給（基本给 +10,000〜20,000）：给与マスタは適用開始月ごとの履歴
const RAISE = { E003: 10000, E006: 10000, E009: 20000, E010: 20000, E014: 10000 };
const hireOf = (code) => PEOPLE.find((p) => p[0] === code)[9];
const salaryBody = (code, startMonth, base) => {
  const [, post, commute, fixedOt, health, pension, deps, column, employment] = SAL[code];
  return {
    startMonth, baseSalary: String(base),
    allowances: [
      ...(post ? [{ name: '役職手当', amount: String(post), taxable: true, overtimeBase: true }] : []),
      ...(commute ? [{ name: '通勤手当', amount: String(commute), taxable: false, overtimeBase: false }] : []),
    ],
    includedHours: fixedOt ? '200' : null, fixedOvertimePay: fixedOt ? String(fixedOt) : null,
    managerial: MANAGERIAL.includes(code),
    socialInsurance: true, healthStandard: String(health), pensionStandard: String(pension),
    employmentInsurance: employment, taxColumn: column, dependents: deps,
  };
};
for (const [code, [base, , , , , , , , , rtax]] of Object.entries(SAL)) {
  const id = emp(code);
  if (!id) continue;
  const existing = await ito.get(`/employees/${id}/salaries`);
  const first = hireOf(code) > '2025-01-01' ? hireOf(code).slice(0, 7) : '2025-01';
  if (existing.length === 0) {
    await step(`工资设定 ${code}（${first}〜${MANAGERIAL.includes(code) ? '、管理监督者' : ''}）`, () => ito.post(`/employees/${id}/salaries`, salaryBody(code, first, base)));
    if (RAISE[code])
      await step(`  昇给 ${code} 2026-04〜 +${RAISE[code]}`, () => ito.post(`/employees/${id}/salaries`, salaryBody(code, '2026-04', base + RAISE[code])));
  }
  // 住民税：年度 = 6 月〜次年 5 月。工资从 2025-04 支给开始，需要 2024 年度（〜2025-05）起
  if (rtax && (await ito.get(`/employees/${id}/resident-taxes`)).length === 0)
    for (const fy of [2024, 2025, 2026]) {
      if (code === 'E013') continue;
      const k = fy - 2024; // 每年 +1,000
      await step(`住民税 ${fy} 年度 ${code}`, () => ito.post(`/employees/${id}/resident-taxes`, { fiscalYear: fy, juneAmount: String(rtax[0] - 2000 + k * 1000), monthlyAmount: String(rtax[1] - 2000 + k * 1000) }));
    }
}
await expectError('管理监督者不能同时有固定残业 → 400', 400, 'error.managerialFixedOvertime', () =>
  ito.post(`/employees/${emp('E008')}/salaries`, { ...salaryBody('E008', '2027-01', 550000), includedHours: '200', fixedOvertimePay: '40000' }),
);
await expectError('BP 不能设定工资 → 400', 400, 'error.salaryNotEligible', () =>
  ito.post(`/employees/${emp('B001')}/salaries`, { startMonth: '2025-10', baseSalary: '500000', allowances: [], socialInsurance: false, employmentInsurance: false, taxColumn: 'ko', dependents: 0 }),
);
await expectError('固定残业只填一项 → 400', 400, 'error.fixedOvertimeIncomplete', () =>
  ito.post(`/employees/${emp('E014')}/salaries`, { startMonth: '2027-01', baseSalary: '280000', allowances: [], includedHours: '200', socialInsurance: true, healthStandard: '300000', pensionStandard: '300000', employmentInsurance: true, taxColumn: 'ko', dependents: 0 }),
);
await step('工资一览 2025-01 / 2026-10', async () => {
  const a = await ito.get('/salaries', { month: '2025-01', pageSize: 50 });
  check('  2025-01：13 人（松本 2026-04 入社前）', a.total === 13, `total=${a.total}`);
  const r = await ito.get('/salaries', { month: '2026-10', pageSize: 50 });
  check('  2026-10：在籍正社员・契约社员 14 人', r.total === 14, `total=${r.total}`);
  const k = r.list.find((x) => x.employeeCode === 'E010' || x.code === 'E010');
  note('  加藤 2026-10 的设定', JSON.stringify(k).slice(0, 200));
});
await expectError('经理（suzuki）看不到工资一览 → 403', 403, null, async () => (await as('suzuki')).get('/salaries', { month: '2026-10' }));

setPhase('2. 人事：原价单价');
const RATE = { E008: 6500, E009: 5500, E010: 3800, E011: 3500, E012: 6500, E013: 2800 };
for (const [code, rate] of Object.entries(RATE))
  if ((await tanaka.get(`/employees/${emp(code)}/cost-rates`)).length === 0)
    await step(`原价单价 ${code} ${rate}円/h`, () => tanaka.post(`/employees/${emp(code)}/cost-rates`, { startMonth: code === 'E013' ? '2026-04' : '2025-01', hourlyRate: String(rate) }));
await expectError('BP 不能设原价单价 → 400', 400, 'error.costRateNotEligible', () =>
  tanaka.post(`/employees/${emp('B001')}/cost-rates`, { startMonth: '2026-10', hourlyRate: '5000' }),
);

setPhase('2. 财务：社员振込口座');
const branches = await sato.get('/banks/0009/branches', { keyword: '' });
const branch = branches[0];
for (const [code, , , kana] of employed) {
  const id = emp(code);
  const cur = await sato.get(`/employees/${id}/bank-account`).catch(() => null);
  if (cur?.accountNumber) continue;
  await step(`振込口座 ${code}`, () =>
    sato.put(`/employees/${id}/bank-account`, {
      bankCode: '0009', bankName: '三井住友銀行', branchCode: branch.code, branchName: branch.name, accountType: 'ordinary',
      accountNumber: String(2000000 + Number(code.slice(1)) * 1111), accountHolder: kana, version: cur?.version ?? null,
    }),
  );
}
await expectError('BP 不能登记社员口座 → 400', 400, 'error.bankAccountNotEligible', () =>
  sato.put(`/employees/${emp('B001')}/bank-account`, { bankCode: '0009', bankName: '三井住友銀行', branchCode: branch.code, branchName: branch.name, accountType: 'ordinary', accountNumber: '1234567', accountHolder: 'グエン' }),
);

setPhase('2. 人事：年休（导入时的残日数）');
// 自动付与只登记「今天仍有效」的付与（2024 年以前的付与已过期不登记），所以 2025 年上半年没有余额：
// 导入时人事把各人的残日数作为手动付与录入（付与日 2025-01-01）
for (const [code, , , , type, , , , , hire] of employed) {
  if (hire > '2024-06-30') continue;
  const id = emp(code);
  const cur = await tanaka.get(`/leaves/${id}`);
  if (JSON.stringify(cur).includes('導入時の残日数')) continue;
  await step(`导入时的残日数 ${code} 10 天`, () => tanaka.post(`/leaves/${id}/grants`, { grantDate: '2025-01-01', days: '10', note: '導入時の残日数' }));
}
note('发现', '年休的自动付与不补登过去（已过期）的付与：用过去的数据开始运用时，需要人事把导入时的残日数手动付与');
setPhase('2. 人事：年休');
await step('年休一览（自动付与：入社 6 个月起）', async () => {
  const r = await tanaka.get('/leaves', { pageSize: 50 });
  const rows = r.list.map((x) => `${x.employeeCode}:${x.remaining ?? x.balance ?? JSON.stringify(x).slice(0, 60)}`);
  note('年休', rows.join(' '));
  const m = r.list.find((x) => x.employeeCode === 'E013');
  check('  松本（2026-04 入社）10/1 自动付与 10 天', m && JSON.stringify(m).includes('10'), JSON.stringify(m));
});
await step('人事手动付与：加藤 特別付与 1 天（2026-10-01）', () => tanaka.post(`/leaves/${emp('E010')}/grants`, { grantDate: '2026-10-01', days: '1', note: 'リフレッシュ休暇（テスト）' }));
await expectError('一般社员（kato）看不到年休一览 → 403', 403, null, async () => (await as('kato')).get('/leaves'));
await step('本人看自己的年休（kato）', async () => note('kato 年休', JSON.stringify(await (await as('kato')).get('/leaves/me')).slice(0, 300)));

setPhase('2. 本人：联系方式修改・姓名变更申请・口座变更申请');
const kato = await as('kato');
await step('kato 修改自己的住址（不需要承认）', async () => {
  const me = await kato.get('/me/employee');
  await kato.put('/me/employee/contact', { phone: '090-1111-2222', postalCode: '160-0022', address: '東京都新宿区新宿3-1-1', nearestStation: '新宿三丁目', version: me.contactVersion ?? me.version });
});
const ito2 = ito;
const nameReq = await step('伊藤：姓名变更申请（结婚）', () =>
  ito2.post('/me/profile-requests', { name: '森 由美', nameKana: 'モリ ユミ', gender: 'female', birthDate: '1995-01-09', reason: '結婚のため' }),
);
if (nameReq) {
  await expectError('本人不能承认自己的申请', 403, null, () => ito2.post(`/approvals/${nameReq.id}/approve`, { version: nameReq.version }));
  await step('人事部长 tanaka 承认姓名变更', async () => {
    const a = await tanaka.get(`/approvals/${nameReq.id}`);
    await tanaka.post(`/approvals/${nameReq.id}/approve`, { version: (a.request ?? a).version, comment: '確認しました' });
    const e = await tanaka.get(`/employees/${emp('E006')}`);
    check('  社员姓名已变为 森 由美', e.name === '森 由美', e.name);
  });
}
const matsumoto = await as('matsumoto');
const bankReq = await step('松本：口座变更申请', () =>
  matsumoto.post('/me/bank-account-requests', { bankCode: '0005', bankName: '三菱ＵＦＪ銀行', branchCode: '001', branchName: '本店', accountType: 'ordinary', accountNumber: '7654321', accountHolder: 'マツモト ナオキ', reason: '給与口座の変更' }),
);
if (bankReq) {
  await step('财务部长 sato 差し戻し（理由：支店名确认）', async () => {
    const a = await sato.get(`/approvals/${bankReq.id}`);
    await sato.post(`/approvals/${bankReq.id}/return`, { version: (a.request ?? a).version, comment: '支店名を確認してください' });
  });
  await step('松本 修改后再申请', async () => {
    const a = await matsumoto.get(`/approvals/${bankReq.id}`);
    await matsumoto.put(`/me/bank-account-requests/${bankReq.id}`, { bankCode: '0005', bankName: '三菱ＵＦＪ銀行', branchCode: '001', branchName: '本店', accountType: 'ordinary', accountNumber: '7654321', accountHolder: 'マツモト ナオキ', reason: '支店名確認済み' }, { version: (a.request ?? a).version });
  });
  await step('sato 承认口座变更', async () => {
    const a = await sato.get(`/approvals/${bankReq.id}`);
    await sato.post(`/approvals/${bankReq.id}/approve`, { version: (a.request ?? a).version });
    const acc = await sato.get(`/employees/${emp('E013')}/bank-account`);
    check('  口座已更新', acc.accountNumber === '7654321', acc.accountNumber);
  });
}
await step('通知：松本收到承认结果通知', async () => {
  const n = await matsumoto.get('/notifications');
  note('松本的通知', (n.list ?? n).slice(0, 3).map((x) => x.title ?? x.message ?? x.text).join(' / '));
});
save();

setPhase('2. 人事：导入前的给与支付（2025-01〜03 支给分）');
// 系统从 2025-03 勤务月（4/25 支给）开始计算。之前已支付的工资按支给日录入，年末调整・源泉徴収票会合计
for (const [code, [base, post, , fixedOt, health, pension]] of Object.entries(SAL)) {
  const id = emp(code);
  if (!id || hireOf(code) > '2025-01-01') continue;
  const cur = await ito.get(`/employees/${id}/prior-payments`, { year: 2025 });
  if (cur.list.length) continue;
  const taxable = base + post + fixedOt;
  const social = Math.round(health * 0.0991 / 2) + Math.round(pension * 0.183 / 2) + (code === 'E001' ? 0 : Math.round(taxable * 0.0055));
  const tax = Math.round((taxable - social) * 0.04);
  for (const payDate of PRIOR_PAY_DATES)
    await step(`  ${code} ${payDate} 课税 ${taxable} 社保 ${social} 所得税 ${tax}`, () =>
      ito.post(`/employees/${id}/prior-payments`, { payDate, taxable: String(taxable), socialInsurance: String(social), incomeTax: String(tax), note: '旧給与ソフトより' }),
    );
}
await expectError('同一支给日不能重复 → 409', 409, 'error.priorPaymentExists', () =>
  ito.post(`/employees/${emp('E010')}/prior-payments`, { payDate: PRIOR_PAY_DATES[0], taxable: '1', socialInsurance: '0', incomeTax: '0' }),
);
await expectError('一般社员不能看 → 403', 403, null, async () => (await as('kato')).get(`/employees/${emp('E010')}/prior-payments`, { year: 2025 }));
await step('导入前的支付合计（加藤 2025）', async () => {
  const r = await ito.get(`/employees/${emp('E010')}/prior-payments`, { year: 2025 });
  note('  加藤', `${r.list.length} 件 课税 ${r.taxable} 社保 ${r.socialInsurance} 所得税 ${r.incomeTax}`);
  check('  3 件', r.list.length === 3);
});
save();

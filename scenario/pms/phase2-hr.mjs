// 阶段 2：人事・财务的主数据（料率・税额表・工资・住民税・原价单价・口座・年休）与本人的变更申请
import fs from 'node:fs';
import { as, step, check, note, expectError, state, save, setPhase, fail } from './lib.mjs';
import { PEOPLE } from './data.mjs';

const ito = await as('ito'); // 人事一般
const tanaka = await as('tanaka'); // 人事部长
const sato = await as('sato'); // 财务经理部长（口座管理）
const emp = (code) => state.employee[code];
const employed = PEOPLE.filter((p) => p[4] === 'regular' || p[4] === 'contract');

setPhase('2. 人事：料率・源泉征收税额表');
if ((await ito.get('/payroll/rates')).length === 0)
  await step('料率 2026-04〜（健保 9.85・介护 1.59・厚年 18.3・子育て 0.23・雇用 0.55）', () =>
    ito.post('/payroll/rates', { startMonth: '2026-04', healthRate: '9.85', careRate: '1.59', pensionRate: '18.3', childRate: '0.23', employmentRate: '0.55', monthlyHours: '160', overtimePremium: '1.25', holidayPremium: '1.35', note: '協会けんぽ東京（テスト値）' }),
  );
await expectError('税额表：国税庁 2026 年的 .xls 直接上传 → 400（只支持 xlsx）', 400, 'error.taxTableXls', () =>
  ito.upload('/payroll/tax-tables/2026', '01-07.xls', fs.readFileSync(new URL('nta/', import.meta.url).pathname + '01-07.xls')),
);
for (const year of [2026, 2027]) {
  const r = await step(`税额表 ${year} 导入（xlsx）`, () =>
    ito.upload(`/payroll/tax-tables/${year}`, `${year}.xlsx`, fs.readFileSync(`${new URL('nta/', import.meta.url).pathname}${year}.xlsx`), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
  );
  if (r) note(`税额表 ${year}`, JSON.stringify(r));
}
await expectError('税额表年份与文件不一致 → 400', 400, null, () =>
  ito.upload('/payroll/tax-tables/2028', '2027.xlsx', fs.readFileSync(new URL('nta/', import.meta.url).pathname + '2027.xlsx')),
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
for (const [code, [base, post, commute, fixedOt, health, pension, deps, column, employment, rtax]] of Object.entries(SAL)) {
  const id = emp(code);
  if (!id) continue;
  const existing = await ito.get(`/employees/${id}/salaries`);
  if (existing.length === 0)
    await step(`工资设定 ${code}`, () =>
      ito.post(`/employees/${id}/salaries`, {
        startMonth: '2026-10', baseSalary: String(base),
        allowances: [
          ...(post ? [{ name: '役職手当', amount: String(post), taxable: true, overtimeBase: true }] : []),
          ...(commute ? [{ name: '通勤手当', amount: String(commute), taxable: false, overtimeBase: false }] : []),
        ],
        includedHours: fixedOt ? '200' : null, fixedOvertimePay: fixedOt ? String(fixedOt) : null,
        socialInsurance: true, healthStandard: String(health), pensionStandard: String(pension),
        employmentInsurance: employment, taxColumn: column, dependents: deps,
      }),
    );
  if (rtax && (await ito.get(`/employees/${id}/resident-taxes`)).length === 0)
    await step(`住民税 2026 ${code}`, () => ito.post(`/employees/${id}/resident-taxes`, { fiscalYear: 2026, juneAmount: String(rtax[0]), monthlyAmount: String(rtax[1]) }));
}
await expectError('BP 不能设定工资 → 400', 400, 'error.salaryNotEligible', () =>
  ito.post(`/employees/${emp('B001')}/salaries`, { startMonth: '2026-10', baseSalary: '500000', allowances: [], socialInsurance: false, employmentInsurance: false, taxColumn: 'ko', dependents: 0 }),
);
await expectError('固定残业只填一项 → 400', 400, 'error.fixedOvertimeIncomplete', () =>
  ito.post(`/employees/${emp('E014')}/salaries`, { startMonth: '2027-01', baseSalary: '280000', allowances: [], includedHours: '200', socialInsurance: true, healthStandard: '300000', pensionStandard: '300000', employmentInsurance: true, taxColumn: 'ko', dependents: 0 }),
);
await step('工资一览 2026-10', async () => {
  const r = await ito.get('/salaries', { month: '2026-10', pageSize: 50 });
  check('  工资一览的人数 = 在籍正社员・契约社员 14 人', r.total === 14, `total=${r.total}`);
});
await expectError('经理（suzuki）看不到工资一览 → 403', 403, null, async () => (await as('suzuki')).get('/salaries', { month: '2026-10' }));

setPhase('2. 人事：原价单价');
const RATE = { E008: 6500, E009: 5500, E010: 3800, E011: 3500, E012: 6500, E013: 2800 };
for (const [code, rate] of Object.entries(RATE))
  if ((await tanaka.get(`/employees/${emp(code)}/cost-rates`)).length === 0)
    await step(`原价单价 ${code} ${rate}円/h`, () => tanaka.post(`/employees/${emp(code)}/cost-rates`, { startMonth: '2026-10', hourlyRate: String(rate) }));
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
    await tanaka.post(`/approvals/${nameReq.id}/approve`, { version: a.version, comment: '確認しました' });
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
    await sato.post(`/approvals/${bankReq.id}/return`, { version: a.version, comment: '支店名を確認してください' });
  });
  await step('松本 修改后再申请', async () => {
    const a = await matsumoto.get(`/approvals/${bankReq.id}`);
    await matsumoto.put(`/me/bank-account-requests/${bankReq.id}`, { bankCode: '0005', bankName: '三菱ＵＦＪ銀行', branchCode: '001', branchName: '本店', accountType: 'ordinary', accountNumber: '7654321', accountHolder: 'マツモト ナオキ', reason: '支店名確認済み' }, { version: a.version });
  });
  await step('sato 承认口座变更', async () => {
    const a = await sato.get(`/approvals/${bankReq.id}`);
    await sato.post(`/approvals/${bankReq.id}/approve`, { version: a.version });
    const acc = await sato.get(`/employees/${emp('E013')}/bank-account`);
    check('  口座已更新', acc.accountNumber === '7654321', acc.accountNumber);
  });
}
await step('通知：松本收到承认结果通知', async () => {
  const n = await matsumoto.get('/notifications');
  note('松本的通知', (n.list ?? n).slice(0, 3).map((x) => x.title ?? x.message ?? x.text).join(' / '));
});
save();

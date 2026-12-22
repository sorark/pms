// 阶段 3：项目・受注・发注（营业与事业部）
import { as, step, check, note, expectError, state, save, setPhase, approve, sendBack, approvalOf } from './lib.mjs';

const inoue = await as('inoue'); // 事业推进部（营业）
const nakamura = await as('nakamura'); // 第一开发部长
const yamamoto = await as('yamamoto'); // 第二开发部长
const watanabe = await as('watanabe'); // 事业本部长
const yamada = await as('yamada'); // 社长
const E = state.employee, D = state.dept, P = state.partner;
state.project ??= {};
state.order ??= {};
state.line ??= {};
state.po ??= {};

if (!state.salesDone) {
setPhase('3. 项目');
const PROJECTS = [
  ['P1', inoue, { name: 'サクラ商事 基幹システム保守・追加開発', type: 'maintenance', status: 'active', partnerId: P.SAKURA, deptId: D.SS1, managerId: E.E008, startDate: '2026-10-01', endDate: '2027-03-31' }],
  ['P2', inoue, { name: '東都銀行 勘定系更改支援', type: 'ses', status: 'active', partnerId: P.TOTO, deptId: D.SS2, managerId: E.E012, startDate: '2026-10-01', endDate: '2027-09-30' }],
  ['P3', nakamura, { name: '社内 勤怠・工数システム刷新', type: 'internal', status: 'active', deptId: D.SS1, managerId: E.E008, startDate: '2026-10-01', endDate: '2027-03-31' }],
  ['P4', yamamoto, { name: '東都銀行 生成AI活用 提案', type: 'development', status: 'proposal', partnerId: P.TOTO, deptId: D.SS2, managerId: E.E012, startDate: '2026-11-01' }],
];
for (const [key, who, body] of PROJECTS) {
  if (state.project[key]) continue;
  const p = await step(`项目 ${key} ${body.name}（${who.username}）`, () => who.post('/projects', body));
  if (p) state.project[key] = p.id;
}
await expectError('社内项目指定顾客 → 400', 400, null, () =>
  nakamura.post('/projects', { name: 'x', type: 'internal', status: 'active', partnerId: P.SAKURA, deptId: D.SS1, managerId: E.E008, startDate: '2026-10-01' }),
);
await expectError('一般社员 kato 不能建项目 → 403', 403, null, async () => (await as('kato')).post('/projects', PROJECTS[2][2]));
save();

setPhase('3. 受注');
// 人月的数量 = 期间合计（10〜12 月为 3、11 月结束为 2）
const month = (unitPrice, employeeId, item, range = true, extra = {}) => ({
  item, employeeId, unit: 'month', unitPrice: String(unitPrice), quantity: extra.endDate === '2026-11-30' ? '2' : '3', startDate: '2026-10-01', endDate: '2026-12-31',
  settlement: range ? 'range' : 'none', lowerHours: range ? '140' : null, upperHours: range ? '180' : null,
  excessRate: range ? String(Math.round(unitPrice / 180)) : null, deductionRate: range ? String(Math.round(unitPrice / 140)) : null, ...extra,
});
const ORDERS = [
  ['O1', inoue, {
    projectId: state.project.P1, partnerId: P.SAKURA, title: '基幹システム保守（2026年10月〜12月）', contractType: 'quasi_mandate', status: 'ordered',
    orderDate: '2026-09-20', startDate: '2026-10-01', endDate: '2026-12-31', deptId: D.SS1, ownerId: E.E014, customerOrderNo: 'SKR-2026-0915',
    lines: [
      month(900000, E.E009, '保守リーダー 小林'),
      month(800000, E.E010, '保守担当 加藤'),
      month(750000, E.B001, '保守担当 グエン'),
      month(700000, E.E011, '保守担当 吉田', true, { endDate: '2026-11-30' }),
      { item: '追加開発（帳票改修）一式', unit: 'lot', unitPrice: '1500000', quantity: '1', startDate: '2026-10-01', endDate: '2026-11-30', settlement: 'none' },
    ],
  }],
  ['O2', inoue, {
    projectId: state.project.P2, partnerId: P.TOTO, title: '勘定系更改支援 第3四半期', contractType: 'quasi_mandate', status: 'ordered',
    orderDate: '2026-09-25', startDate: '2026-10-01', endDate: '2026-12-31', deptId: D.SS2, ownerId: E.E012,
    lines: [
      { item: '開発支援 松本（時間精算）', employeeId: E.E013, unit: 'hour', unitPrice: '5000', quantity: '480', startDate: '2026-10-01', endDate: '2026-12-31', settlement: 'none' },
      month(850000, E.B002, 'PMO支援 木村'),
      month(950000, E.E012, '技術リーダー 山本'),
    ],
  }],
  ['O3', yamamoto, {
    projectId: state.project.P2, partnerId: P.TOTO, title: '勘定系更改 テスト要員派遣', contractType: 'dispatch', status: 'ordered',
    orderDate: '2026-09-25', startDate: '2026-10-01', endDate: '2026-12-31', deptId: D.SS2, ownerId: E.E012,
    lines: [month(600000, E.B003, 'テスト要員 林', false)],
  }],
];
for (const [key, who, body] of ORDERS) {
  if (state.order[key]) continue;
  const o = await step(`受注 ${key} ${body.title}（${who.username}）`, () => who.post('/orders', body));
  if (!o) continue;
  state.order[key] = o.id;
  for (const l of o.lines) state.line[`${key}:${l.item}`] = l.id;
  note(`  ${key} 番号`, `${o.number} 合计 ${o.totalAmount ?? o.amount ?? ''}`);
}
await expectError('受注的顾客与项目不同 → 400', 400, 'error.orderProjectPartner', () =>
  inoue.post('/orders', { ...ORDERS[0][2], partnerId: P.TOTO }),
);
await expectError('社内项目不能有受注 → 400', 400, 'error.orderProjectInternal', () =>
  inoue.post('/orders', { ...ORDERS[0][2], projectId: state.project.P3, partnerId: P.SAKURA }),
);
await step('受注一览按项目筛选', async () => {
  const r = await inoue.get('/orders', { projectId: state.project.P2 });
  check('  P2 的受注 2 件', r.total === 2, `total=${r.total}`);
});
save();

setPhase('3. 项目预算');
const BUDGET = { P1: ['8700000', '5200000', '1800'], P2: ['7200000', '5000000', '1500'], P3: [null, '1200000', '300'] };
for (const [key, [sales, cost, hours]] of Object.entries(BUDGET))
  await step(`预算 ${key}（watanabe：project:edit + profit:view）`, async () => {
    const p = await watanabe.get(`/projects/${state.project[key]}`);
    await watanabe.put(`/projects/${state.project[key]}/budget`, { sales, cost, hours, version: p.version });
  });
await expectError('inoue（没有 profit:view）不能设预算 → 403', 403, null, async () => {
  const p = await inoue.get(`/projects/${state.project.P1}`);
  await inoue.put(`/projects/${state.project.P1}/budget`, { sales: '1', version: p.version });
});

}
state.salesDone = true;
setPhase('3. 发注 + 承认');
const line = (k) => state.line[Object.keys(state.line).find((x) => x.startsWith(k))];
const poMonth = (price, employeeId, item, salesLineId, range = true) => ({
  item, employeeId, unit: 'month', unitPrice: String(price), quantity: '3', startDate: '2026-10-01', endDate: '2026-12-31',
  settlement: range ? 'range' : 'none', lowerHours: range ? '140' : null, upperHours: range ? '180' : null,
  excessRate: range ? String(Math.round(price / 180)) : null, deductionRate: range ? String(Math.round(price / 140)) : null, salesLineId,
});
const POS = [
  ['PO1', nakamura, { partnerId: P.TECH, salesOrderId: state.order.O1, title: 'サクラ商事保守 要員（グエン）', contractType: 'quasi_mandate', status: 'draft', startDate: '2026-10-01', endDate: '2026-12-31', deptId: D.SS1, ownerId: E.E008, lines: [poMonth(650000, E.B001, '保守担当 グエン', line('O1:保守担当 グエン'))] }],
  ['PO2', yamamoto, { partnerId: P.KIMURA, salesOrderId: state.order.O2, title: '東都銀行 PMO支援（木村）', contractType: 'quasi_mandate', status: 'draft', startDate: '2026-10-01', endDate: '2026-12-31', deptId: D.SS2, ownerId: E.E012, lines: [poMonth(700000, E.B002, 'PMO支援 木村', line('O2:PMO支援 木村'))] }],
  ['PO3', yamamoto, { partnerId: P.STAFF, salesOrderId: state.order.O3, title: 'テスト要員派遣（林）', contractType: 'dispatch', status: 'draft', startDate: '2026-10-01', endDate: '2026-12-31', deptId: D.SS2, ownerId: E.E012, lines: [poMonth(480000, E.B003, 'テスト要員 林', line('O3:テスト要員 林'), false)] }],
];
for (const [key, who, body] of POS) {
  if (state.po[key]) continue;
  const po = await step(`发注 ${key} ${body.title}（${who.username}，下書き）`, () => who.post('/purchase-orders', body));
  if (!po) continue;
  state.po[key] = po.id;
  note(`  ${key}`, `${po.number} 支付条件 ${po.closingDay}/${po.paymentMonth}/${po.paymentDay} warning=${po.paymentWarning ?? '-'} 粗利 ${po.lines.map((l) => l.margin + '(' + l.marginRate + '%)').join(',')}`);
}
save();
const submitPo = async (who, key) => {
  const po = await who.get(`/purchase-orders/${state.po[key]}`);
  return who.post(`/purchase-orders/${po.id}/approval`, { version: po.version });
};
const fresh = (k) => !state.poApproved?.[k];
const a1 = fresh("PO1") && await step('PO1 申请（nakamura）', () => submitPo(nakamura, 'PO1'));
await expectError('申请中的发注不能修改 → 409', 409, null, async () => {
  const po = await nakamura.get(`/purchase-orders/${state.po.PO1}`);
  await nakamura.put(`/purchase-orders/${po.id}`, { ...POS[0][2], title: '変更', version: po.version, lines: po.lines.map((l) => ({ ...POS[0][2].lines[0], id: l.id })) });
});
if (a1) await step('PO1 承认（watanabe）→ 発注済み', async () => {
  await approve(watanabe, a1.id, 'OK');
  const po = await nakamura.get(`/purchase-orders/${state.po.PO1}`);
  check('  状态 ordered、发注日 = 承认日', po.status === 'ordered' && !!po.orderDate, `${po.status} ${po.orderDate}`);
});
const a2 = fresh("PO2") && await step('PO2 申请（yamamoto）', () => submitPo(yamamoto, 'PO2'));
if (a2) {
  await step('PO2 差し戻し（watanabe：支付期限超过 60 天）', () => sendBack(watanabe, a2.id, '支払サイトが60日を超えています'));
  await step('PO2 修改支付条件（月末締め翌月末払い）后再申请', async () => {
    const po = await yamamoto.get(`/purchase-orders/${state.po.PO2}`);
    const r = await yamamoto.put(`/purchase-orders/${po.id}`, { ...POS[1][2], closingDay: 31, paymentMonth: 1, paymentDay: 31, version: po.version, lines: po.lines.map((l, i) => ({ ...POS[1][2].lines[i], id: l.id })) });
    check('  修改后没有 60 天警告', !r.paymentWarning, r.paymentWarning);
    const a = await approvalOf(yamamoto, a2.id);
    await yamamoto.put(`/purchase-orders/approvals/${a2.id}`, { version: a.version });
  });
  await step('PO2 承认（watanabe）', () => approve(watanabe, a2.id));
}
const a3 = fresh("PO3") && await step('PO3 申请（yamamoto）', () => submitPo(yamamoto, 'PO3'));
if (a3) await expectError('申请人 yamamoto 不能承认自己的 PO3', 403, null, () => approve(yamamoto, a3.id));
if (a3) await step('PO3 承认（社长 yamada）', () => approve(yamada, a3.id));

await step('注文書 PDF', async () => {
  const r = await nakamura.raw(`/purchase-orders/${state.po.PO1}/pdf`);
  check('  PDF', r.type?.includes('pdf') && r.size > 5000, `${r.type} ${r.size}B`);
});
await step('注文書邮件发送（Mailpit）', async () => {
  const d = await nakamura.get(`/purchase-orders/${state.po.PO1}/mail-draft`);
  await nakamura.post(`/purchase-orders/${state.po.PO1}/mail`, { to: d.to?.length ? d.to : ['tech@partner.test'], subject: d.subject, text: d.text });
});
await step('注文書邮寄记录（PO3）', () => yamamoto.post(`/purchase-orders/${state.po.PO3}/deliveries`, { method: 'post', deliveredOn: '2026-09-28', note: '原本郵送' }));
await step('受注粗利（O1）', async () => {
  const m = await nakamura.get('/purchase-orders/margin', { salesOrderId: state.order.O1 });
  note('  O1 粗利', JSON.stringify(m).slice(0, 300));
});
await expectError('有受注的项目不能删除 → 409', 409, null, async () => {
  const p = await inoue.get(`/projects/${state.project.P1}`);
  await inoue.del(`/projects/${p.id}`, { version: p.version });
});
await expectError('有项目的取引先不能删除 → 409', 409, null, async () => {
  const p = await (await as('admin')).get(`/partners/${P.SAKURA}`);
  await (await as('admin')).del(`/partners/${p.id}`, { version: p.version });
});
save();

state.poApproved = { PO1: true, PO2: true, PO3: true };
save();

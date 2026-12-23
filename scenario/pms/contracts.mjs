// 每个季度初：受注的契约更新（一期一个受注）与对应的发注（过去的发注：下書きに実際の発注日を入れて承認）
import { as, step, check, note, expectError, state, save, setPhase, approve, sendBack, approvalOf } from './lib.mjs';
import { contracts, quarterOf, addDays, today } from './data.mjs';

const month = process.argv[2];
if (!month) throw new Error('usage: node contracts.mjs 2025-01');
const q = quarterOf(month);
const c = contracts(q);
if (month !== c.start.slice(0, 7)) process.exit(0); // 季度初以外は何もしない
const first = q === '2025Q1';

const inoue = await as('inoue'), nakamura = await as('nakamura'), yamamoto = await as('yamamoto'), watanabe = await as('watanabe');
const E = state.employee, D = state.dept, P = state.partner, PJ = state.project;
state.order ??= {};
state.line ??= {};
state.po ??= {};
state.order[q] ??= {};
state.po[q] ??= {};
const label = `${c.start.slice(0, 4)}年${Number(c.start.slice(5, 7))}月〜${Number(c.end.slice(5, 7))}月`;

setPhase(`3. 受注 ${q}（契约更新）`);
const monthLine = ([item, code, price, range, endDate]) => {
  const end = endDate ?? c.end;
  return {
    item, employeeId: E[code], unit: 'month', unitPrice: String(price), quantity: String(c.months(c.start, end)), startDate: c.start, endDate: end,
    settlement: range ? 'range' : 'none', lowerHours: range ? '140' : null, upperHours: range ? '180' : null,
    excessRate: range ? String(Math.round(price / 180)) : null, deductionRate: range ? String(Math.round(price / 140)) : null,
  };
};
const lineOf = (row) =>
  row[3] === 'hour'
    ? { item: row[0], employeeId: E[row[1]], unit: 'hour', unitPrice: String(row[2]), quantity: '480', startDate: c.start, endDate: c.end, settlement: 'none' }
    : monthLine(row);
const orderDate = addDays(c.start, -10);
const ORDERS = [
  ['O1', inoue, {
    projectId: PJ.P1, partnerId: P.SAKURA, title: `基幹システム保守（${label}）`, contractType: 'quasi_mandate', status: 'ordered',
    orderDate, startDate: c.start, endDate: c.end, deptId: D.SS1, ownerId: E.E014, customerOrderNo: `SKR-${q}`,
    lines: [
      ...c.O1.map(lineOf),
      ...(c.lot ? [{ item: c.lot[0], unit: 'lot', unitPrice: String(c.lot[1]), quantity: '1', startDate: c.lot[2], endDate: c.lot[3], settlement: 'none' }] : []),
    ],
  }],
  ['O2', inoue, {
    projectId: PJ.P2, partnerId: P.TOTO, title: `勘定系更改支援（${label}）`, contractType: 'quasi_mandate', status: 'ordered',
    orderDate, startDate: c.start, endDate: c.end, deptId: D.SS2, ownerId: E.E012, lines: c.O2.map(lineOf),
  }],
  ['O3', yamamoto, {
    projectId: PJ.P2, partnerId: P.TOTO, title: `勘定系更改 テスト要員派遣（${label}）`, contractType: 'dispatch', status: 'ordered',
    orderDate, startDate: c.start, endDate: c.end, deptId: D.SS2, ownerId: E.E012, lines: c.O3.map(lineOf),
  }],
];
for (const [key, who, body] of ORDERS) {
  if (state.order[q][key]) continue;
  const o = await step(`受注 ${key} ${body.title}（${who.username}）`, () => who.post('/orders', body));
  if (!o) continue;
  state.order[q][key] = o.id;
  for (const l of o.lines) state.line[`${q}:${key}:${l.item}`] = l.id;
  note(`  ${key}`, `${o.number} 合计 ${o.amount} 明细 ${o.lines.map((l) => `${l.item}:${l.quantity}${l.unit}`).join(' | ')}`);
}
save();
if (first) {
  await expectError('受注的顾客与项目不同 → 400', 400, 'error.orderProjectPartner', () => inoue.post('/orders', { ...ORDERS[0][2], partnerId: P.TOTO }));
  await expectError('社内项目不能有受注 → 400', 400, 'error.orderProjectInternal', () =>
    inoue.post('/orders', { ...ORDERS[0][2], projectId: PJ.P3, partnerId: P.SAKURA }),
  );
}
await step('受注一览按项目筛选（P2）', async () => {
  const r = await inoue.get('/orders', { projectId: PJ.P2, pageSize: 100 });
  note('  P2 的受注', `${r.total} 件`);
});

setPhase(`3. 发注 ${q}（过去的发注：下書きに発注日を入れて承認）`);
const poLine = (salesKey) => ([item, code, price, range]) => ({
  ...monthLine([item, code, price, range]),
  salesLineId: state.line[`${q}:${salesKey}:${item}`],
});
const poDate = addDays(c.start, -7);
const terms = first ? {} : { closingDay: 31, paymentMonth: 1, paymentDay: 31 };
const POS = [
  ['PO1', nakamura, { partnerId: P.TECH, salesOrderId: state.order[q].O1, title: `サクラ商事保守 要員（グエン）${label}`, contractType: 'quasi_mandate', status: 'draft', orderDate: poDate, startDate: c.start, endDate: c.end, deptId: D.SS1, ownerId: E.E008, lines: c.PO1.map(poLine('O1')) }],
  ['PO2', yamamoto, { partnerId: P.KIMURA, salesOrderId: state.order[q].O2, title: `東都銀行 PMO支援（木村）${label}`, contractType: 'quasi_mandate', status: 'draft', orderDate: poDate, startDate: c.start, endDate: c.end, deptId: D.SS2, ownerId: E.E012, lines: c.PO2.map(poLine('O2')), ...terms }],
  ['PO3', yamamoto, { partnerId: P.STAFF, salesOrderId: state.order[q].O3, title: `テスト要員派遣（林）${label}`, contractType: 'dispatch', status: 'draft', orderDate: poDate, startDate: c.start, endDate: c.end, deptId: D.SS2, ownerId: E.E012, lines: c.PO3.map(poLine('O3')) }],
];
if (first)
  await expectError('发注日不能晚于今天 → 400', 400, 'error.purchaseOrderDateFuture', () =>
    nakamura.post('/purchase-orders', { ...POS[0][2], orderDate: addDays(today(), 1) }),
  );
for (const [key, who, body] of POS) {
  if (state.po[q][key]) continue;
  const po = await step(`发注 ${key} ${body.title}（${who.username}，下書き・発注日 ${poDate}）`, () => who.post('/purchase-orders', body));
  if (!po) continue;
  state.po[q][key] = po.id;
  note(`  ${key}`, `${po.number} 支付条件 ${po.closingDay}/${po.paymentMonth}/${po.paymentDay} warning=${po.paymentWarning ?? '-'} 粗利 ${po.lines.map((l) => l.margin + '(' + l.marginRate + '%)').join(',')}`);
}
save();

const submitPo = async (who, key) => {
  const po = await who.get(`/purchase-orders/${state.po[q][key]}`);
  if (po.status !== 'draft' || po.approval) return null;
  return who.post(`/purchase-orders/${po.id}/approval`, { version: po.version });
};
const approved = async (who, key) => {
  const po = await who.get(`/purchase-orders/${state.po[q][key]}`);
  check(`  ${key} 発注済み、発注日 = 下書きで入力した ${poDate}`, po.status === 'ordered' && po.orderDate === poDate, `${po.status} ${po.orderDate}`);
};
const a1 = await step('PO1 申请（nakamura）', () => submitPo(nakamura, 'PO1'));
if (a1 && first) {
  await expectError('申请中的发注不能修改 → 409', 409, null, async () => {
    const po = await nakamura.get(`/purchase-orders/${state.po[q].PO1}`);
    await nakamura.put(`/purchase-orders/${po.id}`, { ...POS[0][2], title: '変更', version: po.version, lines: po.lines.map((l, i) => ({ ...POS[0][2].lines[i], id: l.id })) });
  });
  await expectError('社长 yamada 不是所属部门的承认人 → 403', 403, null, async () => approve(await as('yamada'), a1.id));
}
if (a1) await step('PO1 承认（事业本部长 watanabe）', async () => { await approve(watanabe, a1.id); await approved(nakamura, 'PO1'); });

const a2 = await step('PO2 申请（yamamoto）', () => submitPo(yamamoto, 'PO2'));
if (a2 && first) {
  await step('PO2 差し戻し（watanabe：支付期限超过 60 天）', () => sendBack(watanabe, a2.id, '支払サイトが60日を超えています'));
  await step('PO2 修改支付条件（月末締め翌月末払い）后再申请', async () => {
    const po = await yamamoto.get(`/purchase-orders/${state.po[q].PO2}`);
    const r = await yamamoto.put(`/purchase-orders/${po.id}`, { ...POS[1][2], closingDay: 31, paymentMonth: 1, paymentDay: 31, version: po.version, lines: po.lines.map((l, i) => ({ ...POS[1][2].lines[i], id: l.id })) });
    check('  修改后没有 60 天警告', !r.paymentWarning, r.paymentWarning);
    check('  発注日は下書きのまま', r.orderDate === poDate, r.orderDate);
    const a = await approvalOf(yamamoto, a2.id);
    await yamamoto.put(`/purchase-orders/approvals/${a2.id}`, { version: a.version });
  });
}
if (a2) await step('PO2 承认（watanabe）', async () => { await approve(watanabe, a2.id); await approved(yamamoto, 'PO2'); });

const a3 = await step('PO3 申请（yamamoto）', () => submitPo(yamamoto, 'PO3'));
if (a3 && first) await expectError('申请人 yamamoto 不能承认自己的 PO3', 403, null, () => approve(yamamoto, a3.id));
if (a3) await step('PO3 承认（watanabe）', async () => { await approve(watanabe, a3.id); await approved(yamamoto, 'PO3'); });

if (first) {
  await step('注文書 PDF', async () => {
    const r = await nakamura.raw(`/purchase-orders/${state.po[q].PO1}/pdf`);
    check('  PDF', r.type?.includes('pdf') && r.size > 5000, `${r.type} ${r.size}B`);
  });
  await step('注文書邮件发送（Mailpit）', async () => {
    const d = await nakamura.get(`/purchase-orders/${state.po[q].PO1}/mail-draft`);
    await nakamura.post(`/purchase-orders/${state.po[q].PO1}/mail`, { to: d.to?.length ? d.to : ['tech@partner.test'], subject: d.subject, text: d.text });
  });
  await step('注文書邮寄记录（PO3）', () => yamamoto.post(`/purchase-orders/${state.po[q].PO3}/deliveries`, { method: 'post', deliveredOn: addDays(c.start, -5), note: '原本郵送' }));
  await expectError('有受注的项目不能删除 → 409', 409, null, async () => {
    const p = await inoue.get(`/projects/${PJ.P1}`);
    await inoue.del(`/projects/${p.id}`, { version: p.version });
  });
  await expectError('有项目的取引先不能删除 → 409', 409, null, async () => {
    const admin = await as('admin');
    const p = await admin.get(`/partners/${P.SAKURA}`);
    await admin.del(`/partners/${p.id}`, { version: p.version });
  });
}
await step(`受注粗利（O1 ${q}）`, async () => {
  const m = await nakamura.get('/purchase-orders/margin', { salesOrderId: state.order[q].O1 });
  note('  O1 粗利', JSON.stringify(m).slice(0, 200));
});
save();

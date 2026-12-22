// 每月的请求书（生成 → 确定申请 → 承认 → PDF・邮件・送付记录）、入金消込、仕入（生成 → 确定）、支付・全银
import { as, step, check, note, expectError, state, save, setPhase, approve, fail } from './lib.mjs';

const month = process.argv[2];
const O = state.order, P = state.partner, PO = state.po;
state.invoice ??= {};
state.bill ??= {};
state.invoice[month] ??= {};
state.bill[month] ??= {};
const inoue = await as('inoue'); // 请求书草稿・确定申请
const suzuki = await as('suzuki'); // 经理：确定承认・入金・仕入确定・支付
const sato = await as('sato'); // 全银（partner:bank）
const nakamura = await as('nakamura'), yamamoto = await as('yamamoto');
const invoiceDate = { '2026-10': '2026-10-31', '2026-11': '2026-11-30', '2026-12': '2026-12-28' }[month];

setPhase(`6. 请求 ${month}`);
const cand = await step('请求候补', async () => {
  const c = await inoue.get('/invoices/candidates', { month });
  note('  候补', c.map((x) => `${x.orderNumber ?? x.number}:${x.status ?? x.invoiced ?? ''}`).join(' '));
  return c;
});
if (Object.keys(state.invoice[month]).length === 0) {
  const gen = await step(`从受注生成请求书 ${month}（O1・O2・O3）`, () => inoue.post('/invoices/generate', { month, orderIds: [O.O1, O.O2, O.O3] }));
  for (const inv of gen ?? []) {
    const key = Object.entries(O).find(([, id]) => id === inv.orderId)?.[0];
    state.invoice[month][key] = inv.id;
    note(`  ${key} 草稿`, `税抜 ${inv.subtotal} 税 ${inv.tax} 合计 ${inv.total} 明细 ${inv.lines.map((l) => `${l.item}:${l.quantity}${l.unit}×${l.unitPrice}${l.workHours ? '(' + l.workHours + 'h)' : ''}=${l.amount}`).join(' | ')}`);
  }
}
save();
await expectError('同月再生成 → 已有请求书', 409, null, () => inoue.post('/invoices/generate', { month, orderIds: [O.O1] }));

// 检查精算：10 月加藤 182.5h > 上限 180h → 超过 2.5h；松本按时间 175h
if (month === '2026-10') {
  await step('精算检查（加藤超过上限、松本时间单价）', async () => {
    const o1 = await inoue.get(`/invoices/${state.invoice[month].O1}`);
    const kato = o1.lines.filter((l) => l.item.includes('加藤'));
    note('  加藤', JSON.stringify(kato.map((l) => [l.item, l.quantity, l.unitPrice, l.workHours, l.amount, l.approvedHours])));
    const o2 = await inoue.get(`/invoices/${state.invoice[month].O2}`);
    const m = o2.lines.find((l) => l.item.includes('松本'));
    check('  松本的数量 = 已承认的受注作业时间 175h', m && Number(m.quantity) === 175, `${m?.quantity}`);
    check('  加藤超过上限的精算额 2.5h×4444=11110', kato[0].settlementAmount === '11110', kato[0].settlementAmount);
  });
}

for (const [key, id] of Object.entries(state.invoice[month])) {
  let inv = await inoue.get(`/invoices/${id}`);
  if (inv.status === 'draft' && !inv.approval) {
    await step(`${key} 确定申请（inoue）`, async () => {
      await inoue.post('/invoices/issue-requests', { invoiceId: id, version: inv.version });
    });
    await expectError(`${key} 申请人 inoue 不能自己确定`, 403, null, async () => {
      const a = (await inoue.get('/approvals/mine', { type: 'invoice.issue' })).list.find((x) => x.status === 'pending');
      await approve(inoue, a.id);
    });
    await step(`${key} 经理 suzuki 承认 → 确定`, async () => {
      inv = await suzuki.get(`/invoices/${id}`);
      await approve(suzuki, inv.approval.id);
      inv = await suzuki.get(`/invoices/${id}`);
      check(`  ${key} 已确定 ${inv.number}`, inv.status === 'issued', inv.status);
    });
  }
  if (inv.status === 'issued' && !inv.deliveredOn) {
    await step(`${key} PDF`, async () => {
      const r = await inoue.raw(`/invoices/${id}/pdf`);
      check('  PDF', r.size > 5000, `${r.size}B`);
    });
    if (key === 'O1')
      await step(`${key} 邮件送付（Mailpit）`, async () => {
        const d = await suzuki.get(`/invoices/${id}/mail-draft`);
        await suzuki.post(`/invoices/${id}/mail`, { to: d.to?.length ? d.to : ['sakura@partner.test'], subject: d.subject, text: d.text });
      });
    else await step(`${key} 邮寄记录`, () => suzuki.post(`/invoices/${id}/deliveries`, { method: 'post', deliveredOn: invoiceDate, note: '郵送' }));
  }
}
await expectError('确定后的请求书不能修改', 409, null, async () => {
  const inv = await inoue.get(`/invoices/${state.invoice[month].O3}`);
  await inoue.put(`/invoices/${inv.id}`, { partnerId: inv.partnerId, orderId: inv.orderId, title: 'x', billingMonth: inv.billingMonth, invoiceDate: inv.invoiceDate, lines: inv.lines.map((l) => ({ item: l.item, unit: l.unit, unitPrice: l.unitPrice, quantity: l.quantity, taxCategory: l.taxCategory })), version: inv.version });
});

if (month === '2026-11') {
  await step('11 月 O3 请求书取消（单价有误）→ 重新生成 → 确定', async () => {
    const inv = await suzuki.get(`/invoices/${state.invoice[month].O3}`);
    await suzuki.post(`/invoices/${inv.id}/cancel`, { version: inv.version, reason: '派遣単価の誤り（再発行）' });
    const [n] = await inoue.post('/invoices/generate', { month, orderIds: [O.O3] });
    await inoue.post('/invoices/issue-requests', { invoiceId: n.id, version: n.version });
    const d = await suzuki.get(`/invoices/${n.id}`);
    await approve(suzuki, d.approval.id);
    state.invoice[month].O3 = n.id;
    note('  再发行', (await suzuki.get(`/invoices/${n.id}`)).number);
  });
}
save();

setPhase(`6. 入金 ${month}`);
const pay = async (label, partner, date, invoices, fee = 0) => {
  const invs = await Promise.all(invoices.map((id) => suzuki.get(`/invoices/${id}`)));
  if (invs.every((i) => i.paymentStatus === 'paid')) return;
  const total = invs.reduce((s, i) => s + Number(i.balance), 0);
  await step(`${label} 入金 ${date} ${total - fee}円${fee ? `（振込手数料 ${fee} 先方差引）` : ''}`, async () => {
    const open = await suzuki.get('/payments/open-invoices', { partnerId: partner });
    check('  消込候补里有这些请求书', invoices.every((id) => open.some((o) => (o.id ?? o.invoiceId) === id)), `${open.length} 件`);
    const allocations = invs.map((i, k) => ({ invoiceId: i.id, amount: String(Number(i.balance) - (k === invs.length - 1 ? fee : 0)), fee: k === invs.length - 1 && fee ? String(fee) : null }));
    await suzuki.post('/payments', { partnerId: partner, paymentDate: date, amount: String(total - fee), method: 'transfer', allocations });
  });
};
if (month === '2026-11') await pay('サクラ商事 10 月分', P.SAKURA, '2026-11-30', [state.invoice['2026-10'].O1]);
if (month === '2026-12') {
  await pay('サクラ商事 11 月分', P.SAKURA, '2026-12-21', [state.invoice['2026-11'].O1]);
  await pay('東都銀行 10 月分（2 张合并）', P.TOTO, '2026-12-10', [state.invoice['2026-10'].O2, state.invoice['2026-10'].O3], 660);
  await step('一部入金：東都 11 月 O2 先付一半', async () => {
    const i = await suzuki.get(`/invoices/${state.invoice['2026-11'].O2}`);
    if (i.paymentStatus !== 'unpaid') return;
    const half = String(Math.floor(Number(i.total) / 2));
    await suzuki.post('/payments', { partnerId: P.TOTO, paymentDate: '2026-12-21', amount: half, method: 'transfer', allocations: [{ invoiceId: i.id, amount: half }] });
    check('  状态 partial', (await suzuki.get(`/invoices/${i.id}`)).paymentStatus === 'partial');
  });
  await step('売掛金', async () => note('  売掛金', JSON.stringify(await suzuki.get('/receivables')).slice(0, 500)));
}

setPhase(`7. 仕入 ${month}`);
const billDate = { '2026-10': '2026-10-31', '2026-11': '2026-11-30', '2026-12': '2026-12-28' }[month];
for (const [key, who] of [['PO1', nakamura], ['PO2', yamamoto], ['PO3', yamamoto]]) {
  if (state.bill[month][key]) continue;
  const b = await step(`${who.username} 从发注生成仕入 ${key} ${month}`, () => who.post('/supplier-bills/generate', { purchaseOrderId: PO[key], month }));
  if (!b) continue;
  state.bill[month][key] = b.id;
  note(`  ${key}`, `${b.number} 合计 ${b.total} 明细 ${b.lines.map((l) => `${l.item}:${l.quantity}${l.unit}${l.workHours ? '(' + l.workHours + 'h)' : ''}=${l.amount}`).join(' | ')}`);
  await step(`  填写对方请求书番号`, async () => {
    const cur = await who.get(`/supplier-bills/${b.id}`);
    await who.put(`/supplier-bills/${b.id}`, { purchaseOrderId: cur.purchaseOrderId, billingMonth: cur.billingMonth, billDate, supplierInvoiceNo: `INV-${key}-${month}`, dueDate: cur.dueDate, taxRounding: cur.taxRounding, lines: cur.lines.map((l) => ({ id: l.id, purchaseLineId: l.purchaseLineId, item: l.item, unit: l.unit, unitPrice: l.unitPrice, quantity: l.quantity, taxCategory: l.taxCategory, workHours: l.workHours, note: l.note })), version: cur.version });
  });
}
save();
await expectError('事业部（nakamura）不能确定仕入 → 403', 403, null, async () => {
  const b = await nakamura.get(`/supplier-bills/${state.bill[month].PO1}`);
  await nakamura.post(`/supplier-bills/${b.id}/confirm`, { version: b.version });
});
for (const [key, id] of Object.entries(state.bill[month])) {
  const b = await suzuki.get(`/supplier-bills/${id}`);
  if (b.status !== 'draft') continue;
  await step(`suzuki 确定仕入 ${key}`, () => suzuki.post(`/supplier-bills/${id}/confirm`, { version: b.version }));
}
if (month === '2026-11') {
  await step('仕入 PO2 退回下書き（金额确认）→ yamamoto 修改 → 再确定', async () => {
    let b = await suzuki.get(`/supplier-bills/${state.bill[month].PO2}`);
    await suzuki.post(`/supplier-bills/${b.id}/reopen`, { version: b.version, reason: '請求書の消費税端数を確認してください' });
    b = await yamamoto.get(`/supplier-bills/${b.id}`);
    b = await yamamoto.put(`/supplier-bills/${b.id}`, { purchaseOrderId: b.purchaseOrderId, billingMonth: b.billingMonth, billDate: b.billDate, supplierInvoiceNo: b.supplierInvoiceNo, dueDate: b.dueDate, taxRounding: 'half_up', lines: b.lines.map((l) => ({ id: l.id, purchaseLineId: l.purchaseLineId, item: l.item, unit: l.unit, unitPrice: l.unitPrice, quantity: l.quantity, taxCategory: l.taxCategory, workHours: l.workHours, note: l.note })), version: b.version });
    await suzuki.post(`/supplier-bills/${b.id}/confirm`, { version: b.version });
  });
}

setPhase(`7. 支付 ${month}`);
// 前月的仕入在本月末支付
const prev = { '2026-11': '2026-10', '2026-12': '2026-11' }[month];
if (prev) {
  const date = { '2026-11': '2026-11-30', '2026-12': '2026-12-30' }[month];
  const billIds = Object.values(state.bill[prev]);
  const bills = await Promise.all(billIds.map((id) => suzuki.get(`/supplier-bills/${id}`)));
  if (bills.some((b) => b.paymentStatus !== 'paid')) {
    const payments = await step(`仕入 ${prev} 分一括支付（${date}）`, () => suzuki.post('/supplier-payments/batch', { paymentDate: date, billIds }));
    if (payments) {
      note('  支付', payments.map((p) => `${p.partner?.name ?? p.partnerId}:${p.amount ?? p.total}${p.fee ? ' 手数料' + p.fee : ''}`).join(' / '));
      await step('全银数据（仕入支付）', async () => {
        const r = await sato.raw('/supplier-payments/zengin', { ids: payments.map((p) => p.id) });
        const lines = r.buf.toString('latin1').split(/\r?\n/).filter(Boolean);
        check('  120 字节/行', lines.every((l) => Buffer.byteLength(l, 'latin1') === 120), `${lines.length} 行`);
      });
      const kimura = (await suzuki.get(`/supplier-bills/${state.bill[prev].PO2}`));
      note('  木村（先方負担）', `total ${kimura.total} paid ${kimura.paidAmount} balance ${kimura.balance} ${kimura.paymentStatus}`);
    }
  }
  await step('買掛金', async () => note('  買掛金', JSON.stringify(await suzuki.get('/payables')).slice(0, 400)));
}
save();

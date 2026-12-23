// 每月的经费精算・旅费交通费：申请 → 部长承认 → 经理确认 → 支付・全银（含差し戻し・却下・退回）
import { as, step, check, note, expectError, state, save, setPhase, approve, sendBack, reject, approvalOf, daysOf, dow } from './lib.mjs';
import { MONTHS, quarterOf, shiftMonth } from './data.mjs';

const month = process.argv[2];
const E = state.employee, PJ = state.project, O = state.order[quarterOf(month)];
state.expense ??= {};
state.expense[month] ??= {};
const S = state.expense[month];
const suzuki = await as('suzuki'); // 经理（expense:pay）

async function file(c, name) {
  const pdf = Buffer.from(`%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n${name}`);
  return (await c.upload('/files', name, pdf, 'application/pdf')).id;
}
async function submitExpense(c, id) {
  const e = await c.get(`/expenses/${id}`);
  return c.post(`/expenses/${id}/approval`, { version: e.version });
}
async function create(key, username, approverName, body, travel = false) {
  if (S[key]) return S[key];
  const c = await as(username);
  const e = await step(`${username} ${travel ? '旅费' : '经费'}申请「${body.title ?? body.month}」`, async () => {
    const r = await c.post(travel ? '/expenses/travel' : '/expenses', body);
    await submitExpense(c, r.id);
    return r;
  });
  if (!e) return;
  S[key] = { id: e.id, username, approverName };
  note(`  ${key}`, `${e.number} 合计 ${e.totalAmount}`);
  return S[key];
}

setPhase(`5. 经费・旅费 ${month}：申请`);
const d = (day) => `${month}-${String(day).padStart(2, '0')}`;
const kato = await as('kato');
if (month === '2026-10') {
  await create('kato-books', 'kato', 'nakamura', { title: '技術書籍・消耗品', lines: [
    { expenseDate: d(6), category: 'books', description: 'Spring Boot 実践入門', payee: '紀伊國屋書店', amount: '3960', projectId: PJ.P1, orderId: O.O1 },
    { expenseDate: d(14), category: 'supplies', description: 'USB メモリ（検証用）', payee: 'ヨドバシカメラ', amount: '1980', projectId: PJ.P1 },
  ], files: [await file(kato, 'receipt-kato.pdf')] });
  await create('inoue-ent', 'inoue', 'watanabe', { title: 'サクラ商事 接待', lines: [
    { expenseDate: d(22), category: 'entertainment', description: 'サクラ商事 部長様 会食（2名）', payee: '銀座 和食 さくら', amount: '28600', orderId: O.O1, projectId: PJ.P1 },
  ] });
  await create('matsumoto-travel', 'matsumoto', 'yamamoto', { month, lines: [
    { lineDate: d(7), type: 'transport', transport: 'train', fromPlace: '新宿', toPlace: '大手町', roundTrip: true, amount: '210', purpose: '東都銀行 打合せ', projectId: PJ.P2, orderId: O.O2 },
    { lineDate: d(21), type: 'transport', transport: 'train', fromPlace: '新宿', toPlace: '大手町', roundTrip: true, amount: '210', purpose: '東都銀行 打合せ', projectId: PJ.P2 },
    { lineDate: d(28), type: 'transport', transport: 'taxi', fromPlace: '大手町', toPlace: '新宿', roundTrip: false, amount: '3200', purpose: '終電後の帰宅（障害対応）', projectId: PJ.P2 },
  ] }, true);
  await expectError('同一个月不能有第二张旅费 → 409', 409, 'error.travelMonthExists', () =>
    (async () => (await as('matsumoto')).post('/expenses/travel', { month, lines: [{ lineDate: d(8), type: 'transport', transport: 'bus', fromPlace: 'A', toPlace: 'B', amount: '220', purpose: 'x' }] }))(),
  );
  await expectError('经费不能选交通费区分 → 400', 400, 'error.expenseCategoryTravel', () =>
    kato.post('/expenses', { title: 'x', lines: [{ expenseDate: d(8), category: 'transport', description: 'x', amount: '100' }] }),
  );
  await expectError('BP 不能申请经费 → 400/403', 400, null, async () =>
    (await as('nguyen')).post('/expenses', { title: 'x', lines: [{ expenseDate: d(8), category: 'books', description: 'x', amount: '100' }] }),
  );
}
if (month === '2026-11') {
  await create('kobayashi-travel', 'kobayashi', 'nakamura', { month, lines: [
    { lineDate: d(10), type: 'transport', transport: 'shinkansen', fromPlace: '東京', toPlace: '新大阪', roundTrip: true, amount: '14720', purpose: 'サクラ商事 大阪支店 リリース立会い', projectId: PJ.P1, orderId: O.O1 },
    { lineDate: d(10), type: 'lodging', amount: '12000', purpose: '大阪 宿泊（1泊）', projectId: PJ.P1, orderId: O.O1 },
  ] }, true);
  await create('yamamoto-meeting', 'yamamoto', 'watanabe', { title: '提案打合せ 会議費', lines: [
    { expenseDate: d(18), category: 'meeting', description: '東都銀行 提案打合せ 飲料・軽食', payee: 'スターバックス', amount: '4180', projectId: PJ.P4 },
  ] });
  await create('kato-nov', 'kato', 'nakamura', { title: '検証用クラウド利用料', lines: [
    { expenseDate: d(30), category: 'other', description: 'AWS 検証環境（11月分）', payee: 'Amazon Web Services', amount: '6820', projectId: PJ.P3 },
  ] });
}
if (month === '2026-12') {
  await create('kato-private', 'kato', 'nakamura', { title: '私物購入', lines: [
    { expenseDate: d(5), category: 'supplies', description: 'ゲーミングマウス', payee: 'Amazon', amount: '12800' },
  ] });
  await create('matsumoto-travel', 'matsumoto', 'yamamoto', { month, lines: [
    { lineDate: d(3), type: 'transport', transport: 'train', fromPlace: '新宿', toPlace: '大手町', roundTrip: true, amount: '210', purpose: '東都銀行 定例', projectId: PJ.P2 },
  ] }, true);
  await create('nakamura-books', 'nakamura', 'watanabe', { title: '社内勉強会 書籍', lines: [
    { expenseDate: d(10), category: 'books', description: '設計に関する書籍 3冊', payee: '丸善', amount: '10560', projectId: PJ.P3 },
  ] });
}
// 每月的例行：加藤去サクラ商事的交通费、井上每季度的接待、松本（2026-04 入社后）去東都銀行的交通费
const workday = (n) => daysOf(month).filter((x) => dow(x) !== 0 && dow(x) !== 6)[n];
await create('kato-travel', 'kato', 'nakamura', { month, lines: [
  { lineDate: workday(3), type: 'transport', transport: 'train', fromPlace: '新宿', toPlace: '品川', roundTrip: true, amount: '200', purpose: 'サクラ商事 定例', projectId: PJ.P1, orderId: O.O1 },
  { lineDate: workday(12), type: 'transport', transport: 'train', fromPlace: '新宿', toPlace: '品川', roundTrip: true, amount: '200', purpose: 'サクラ商事 障害対応', projectId: PJ.P1, orderId: O.O1 },
] }, true);
if (Number(month.slice(5)) % 3 === 0 && !S['inoue-ent'])
  await create('inoue-q', 'inoue', 'watanabe', { title: `${month} 顧客接待`, lines: [
    { expenseDate: workday(8), category: 'entertainment', description: '東都銀行 ご担当者様 会食', payee: '丸の内 割烹', amount: '18700', projectId: PJ.P2, orderId: O.O2 },
  ] });
if (month >= '2026-04' && !S['matsumoto-travel'])
  await create('matsumoto-travel', 'matsumoto', 'yamamoto', { month, lines: [
    { lineDate: workday(2), type: 'transport', transport: 'train', fromPlace: '新宿', toPlace: '大手町', roundTrip: true, amount: '210', purpose: '東都銀行 打合せ', projectId: PJ.P2, orderId: O.O2 },
  ] }, true);
if (month === MONTHS[0])
  await expectError('BP 不能申请经费 → 400', 400, null, async () =>
    (await as('nguyen')).post('/expenses', { title: 'x', lines: [{ expenseDate: workday(1), category: 'books', description: 'x', amount: '100' }] }),
  );
save();

setPhase(`5. 经费・旅费 ${month}：承认・确认`);
for (const [key, x] of Object.entries(S)) {
  const approver = await as(x.approverName);
  const e = await approver.get(`/expenses/${x.id}`);
  if (e.status !== 'pending') continue;
  if (key === 'kato-private') {
    await step('nakamura 却下 kato 的私物购入', () => reject(approver, e.approval.id, '業務と関係のない私物は精算できません'));
    continue;
  }
  if (key === 'inoue-ent') {
    // 部长承认后，经理在确认时发现缺领收书 → 退回 → 本人补附件再申请 → 承认 → 确认
    await step('watanabe 承认 inoue 接待费', () => approve(approver, e.approval.id));
    await step('经理 suzuki 退回（缺领收书）', async () => {
      const cur = await suzuki.get(`/expenses/${x.id}`);
      await suzuki.post(`/expenses/${x.id}/return`, { version: cur.version, reason: '領収書を添付してください' });
    });
    await step('inoue 补附件后再申请 → watanabe 再承认', async () => {
      const inoue = await as('inoue');
      const cur = await inoue.get(`/expenses/${x.id}`);
      const body = { version: cur.version, title: cur.title, lines: cur.lines.map((l) => ({ expenseDate: l.expenseDate, category: l.category, description: l.description, payee: l.payee, amount: l.amount, orderId: l.orderId, projectId: l.projectId })), files: [await file(inoue, 'receipt-inoue.pdf')] };
      const u = await inoue.put(`/expenses/${x.id}`, body);
      const a = await inoue.post(`/expenses/${x.id}/approval`, { version: u.version });
      await approve(approver, a.id);
    });
  } else {
    await step(`${x.approverName} 承认 ${key}`, () => approve(approver, e.approval.id));
  }
  await step(`  suzuki 确认 ${key}`, async () => {
    const cur = await suzuki.get(`/expenses/${x.id}`);
    await suzuki.post(`/expenses/${x.id}/confirm`, { version: cur.version });
  });
}
save();

setPhase(`5. 经费・旅费 ${month}：支付・全银`);
const paidOn = `${shiftMonth(month, 1)}-10`;
const ids = [];
for (const x of Object.values(S)) {
  const e = await suzuki.get(`/expenses/${x.id}`);
  if (e.status === 'confirmed') ids.push(e.id);
}
if (ids.length) {
  await step(`精算支付 ${ids.length} 件（支付日 ${paidOn}）`, async () => note('  支付', JSON.stringify(await suzuki.post('/expenses/pay', { ids, paidOn }))));
  await step('全银数据（经费）', async () => {
    const r = await (await as('sato')).raw('/expenses/zengin', { ids });
    const text = r.buf.toString('latin1');
    check('  全银 120 字节/行', text.split(/\r?\n/).filter(Boolean).every((l) => Buffer.byteLength(l, 'latin1') === 120), `${r.size}B 行数 ${text.split(/\r?\n/).filter(Boolean).length}`);
  });
}
if (month === '2026-10') {
  await expectError('一般社员 kato 不能下载全银 → 403', 403, null, () => kato.raw('/expenses/zengin', { ids }));
  await step('取消支付 → 再支付', async () => {
    const e = await suzuki.get(`/expenses/${S['kato-books'].id}`);
    await suzuki.post(`/expenses/${e.id}/cancel-payment`, { version: e.version });
    const n = (await kato.get('/notifications')).list[0];
    check('  本人收到「支付已取消」的通知', n?.type === 'expense.paymentCancelled', `${n?.type} ${n?.title}`);
    await suzuki.post('/expenses/pay', { ids: [e.id], paidOn });
  });
}
await step('本人看到支付通知（kato）', async () => note('  kato 通知', (await kato.get('/notifications')).list.slice(0, 3).map((n) => n.title).join(' / ')));
save();

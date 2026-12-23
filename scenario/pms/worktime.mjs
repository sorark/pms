// 每月的作业时间：全员录入 → 提出 → 承认（含差し戻し・退回修改・代理录入・提醒）
import { as, step, check, note, expectError, state, save, setPhase, approve, sendBack, approvalOf, daysOf, dow, fail } from './lib.mjs';
import { PEOPLE, MONTHS, quarterOf, shiftMonth, employedIn } from './data.mjs';

const month = process.argv[2];
if (!month) throw new Error('usage: node worktime.mjs 2026-10');
const q = quarterOf(month);
const E = state.employee, PJ = state.project;
const admin = await as('admin');
const holidays = new Set((await admin.get('/holidays', { year: Number(month.slice(0, 4)) })).map((h) => h.date));
const workdays = daysOf(month).filter((d) => dow(d) !== 0 && dow(d) !== 6 && !holidays.has(d));
note(`${month} 营业日`, `${workdays.length} 天（休日 ${[...holidays].filter((d) => d.startsWith(month)).join(',')}）`);

// 每人：用户名、社员编码、承认者、作业内容的规则
// 当季度的受注明细（键：季度:受注:品目）
const lineOf = (key, quarter = q) => state.line[Object.keys(state.line).find((x) => x.startsWith(`${quarter}:${key}`))];
// 承认人 = 所属部署（没有承认者时往上位）的部长：第一开发部・第二开发部的部长自己的申请由事业本部长承认
const PLAN = {
  yamada: ['E001', 'watanabe', () => ({ category: 'other', note: '経営会議・全社管理' })],
  sato: ['E002', 'yamada', () => ({ category: 'other', note: '経理業務・月次決算' })],
  suzuki: ['E003', 'sato', () => ({ category: 'other', note: '請求・支払業務' })],
  takahashi: ['E004', 'yamada', () => ({ category: 'other', note: '総務業務' })],
  tanaka: ['E005', 'yamada', () => ({ category: 'other', note: '人事・労務' })],
  ito: ['E006', 'tanaka', () => ({ category: 'other', note: '給与計算・社会保険' })],
  watanabe: ['E007', 'yamada', (d) => (dow(d) === 3 && month >= '2026-11' ? { category: 'proposal', projectId: PJ.P4, note: '生成AI提案書作成' } : { category: 'other', note: '事業本部管理' })],
  nakamura: ['E008', 'watanabe', (d) => (dow(d) === 5 ? { category: 'project', projectId: PJ.P1, note: 'サクラ商事 定例・品質管理' } : { category: 'internal', projectId: PJ.P3, note: '勤怠システム 設計' })],
  kobayashi: ['E009', 'nakamura', () => ({ category: 'order', orderLineId: lineOf('O1:保守リーダー'), note: '保守リーダー業務' })],
  kato: ['E010', 'nakamura', () => ({ category: 'order', orderLineId: lineOf('O1:保守担当 加藤'), note: '障害対応・帳票改修' })],
  yoshida: ['E011', 'nakamura', () => ({ category: 'order', orderLineId: lineOf('O1:保守担当 吉田'), note: '問合せ対応' })],
  yamamoto: ['E012', 'watanabe', () => ({ category: 'order', orderLineId: lineOf('O2:技術リーダー'), note: '技術リード' })],
  matsumoto: ['E013', 'yamamoto', (d) => (d === '2026-10-05' || (month === '2026-04' && d < '2026-04-15') ? { category: 'training', note: '新人フォロー研修' } : { category: 'order', orderLineId: lineOf('O2:開発支援'), note: '単体テスト・実装' })],
  inoue: ['E014', 'watanabe', (d) => (dow(d) === 2 && month >= '2026-11' ? { category: 'proposal', projectId: PJ.P4, note: '提案資料' } : dow(d) === 4 ? { category: 'project', projectId: PJ.P1, note: 'サクラ商事 営業定例' } : { category: 'other', note: '営業活動' })],
  nguyen: ['B001', 'nakamura', () => ({ category: 'order', orderLineId: lineOf('O1:保守担当 グエン'), note: '保守運用' })],
  kimura: ['B002', 'yamamoto', () => ({ category: 'order', orderLineId: lineOf('O2:PMO支援'), note: 'PMO' })],
  hayashi: ['B003', 'yamamoto', () => ({ category: 'order', orderLineId: lineOf('O3:テスト要員'), note: '結合テスト' })],
};

// 例外：残業・休暇・休日出勤（每月不同）
const SPECIAL_LEAVE = {
  '2026-10': { kato: { '2026-10-16': 'paid_leave' }, yoshida: { '2026-10-30': 'special_leave' }, tanaka: { '2026-10-09': 'paid_leave' } },
  '2026-11': { matsumoto: { '2026-11-20': 'half_paid_leave' }, inoue: { '2026-11-27': 'absence' }, kato: { '2026-11-13': 'half_paid_leave' } },
  '2026-12': { tanaka: { '2026-12-25': 'paid_leave' }, kobayashi: { '2026-12-24': 'paid_leave' }, yamamoto: { '2026-12-28': 'paid_leave' } },
}[month];
// 特别的月以外：每人每 5 个月左右取 1 天年休（有余额的正社员・契约社员）
const mi = MONTHS.indexOf(month);
const LEAVE = SPECIAL_LEAVE ?? Object.fromEntries(
  ['sato', 'suzuki', 'takahashi', 'tanaka', 'ito', 'nakamura', 'kobayashi', 'kato', 'yoshida', 'yamamoto', 'inoue', 'matsumoto']
    .map((u, i) => [u, i])
    .filter(([u, i]) => (mi + i) % 5 === 0 && !(u === 'matsumoto' && month < '2026-10'))
    .map(([u, i]) => [u, { [workdays[(i * 3 + 2) % workdays.length]]: i % 4 === 0 ? 'half_paid_leave' : 'paid_leave' }]),
);
const HOLIDAY_WORK = { '2026-11': { kobayashi: ['2026-11-14', '10:00', '15:00', 0] }, '2026-12': { kato: ['2026-12-19', '09:00', '13:00', 0] } }[month] ?? {};
const OVERTIME = { kato: [2, 4], kobayashi: [3], matsumoto: [1, 3], yamamoto: [2], sato: [] }; // 曜日に 2.5h 残業
const lastWorkday = workdays.at(-1);

function entriesFor(username) {
  const [, , rule] = PLAN[username];
  const out = [];
  for (const d of workdays) {
    const leave = LEAVE[username]?.[d];
    if (leave) out.push({ date: d, category: leave, note: leave === 'absence' ? '体調不良' : null });
    if (leave === 'paid_leave' || leave === 'special_leave' || leave === 'absence') continue;
    const w = rule(d);
    const ot = (OVERTIME[username] ?? []).includes(dow(d)) || (month === '2026-12' && d === lastWorkday && username === 'kato');
    if (leave === 'half_paid_leave') out.push({ date: d, ...w, startTime: '14:00', endTime: '18:00', breakMinutes: 0 });
    else out.push({ date: d, ...w, startTime: '09:00', endTime: ot ? '20:30' : '18:00', breakMinutes: 60 });
  }
  const hw = HOLIDAY_WORK[username];
  if (hw) out.push({ date: hw[0], ...rule(hw[0]), startTime: hw[1], endTime: hw[2], breakMinutes: hw[3], note: '休日出勤：リリース作業' });
  return out;
}

const monthIds = (state.workMonth ??= {});
monthIds[month] ??= {};

setPhase(`4. 作业时间 ${month}：录入・提出`);
const person = (code) => PEOPLE.find((p) => p[0] === code);
const active = (code) => employedIn(person(code), month);
for (const [username, [code, , ]] of Object.entries(PLAN)) {
  if (username === 'yoshida' && month === '2026-12') {
    await expectError('退职后（12 月）吉田不能录入作业时间', 400, null, async () => {
      const c = await as('yoshida');
      await c.put(`/work-months/employees/${E[code]}`, { entries: [{ date: workdays[0], category: 'other', startTime: '09:00', endTime: '18:00', breakMinutes: 60 }] }, { month });
    });
    continue;
  }
  if (!active(code)) continue;
  // 12 月：林（派遣）由课长 kobayashi 代理录入
  const writer = username === 'hayashi' && month === '2026-12' ? 'kobayashi' : username;
  const c = await as(writer);
  const cur = await c.get(`/work-months/employees/${E[code]}`, { month });
  if (cur.status === 'approved' || cur.status === 'pending') continue;
  const saved = await step(`${username} 录入 ${month}${writer !== username ? `（${writer} 代理）` : ''}`, () =>
    c.put(`/work-months/employees/${E[code]}`, { version: cur.id ? cur.version : null, entries: entriesFor(username) }, { month }),
  );
  if (!saved) continue;
  monthIds[month][username] = saved.id;
  note(`  ${username}`, `合计 ${saved.totalHours}h 勤務 ${saved.regularHours} 残業 ${saved.overtimeHours} 休日 ${saved.holidayHours} 休暇 ${saved.leaveDays}日 稼働率 ${saved.utilization ?? '-'}%${saved.paidLeave ? ` 年休残 ${saved.paidLeave.remaining ?? JSON.stringify(saved.paidLeave)}` : ''}`);
  // 12 月：松本在提出前被提醒，所以先不提出
  if (month === '2026-12' && username === 'matsumoto') continue;
  await step(`  ${username} 提出`, () => c.post(`/work-months/employees/${E[code]}/approval`, { version: saved.version }, { month }));
}
save();

if (month === MONTHS[0]) {
  // 下个月（还没录入）的第一个工作日上检查
  const next = shiftMonth(month, 1);
  const day = daysOf(next).find((d) => dow(d) !== 0 && dow(d) !== 6);
  await expectError('BP（nguyen）不能录入休暇', 400, null, async () => {
    const c = await as('nguyen');
    await c.put(`/work-months/employees/${E.B001}`, { entries: [{ date: day, category: 'paid_leave' }] }, { month: next });
  });
  await expectError('不能选别人的受注明细（kato 选小林的）', 400, null, async () => {
    const c = await as('kato');
    await c.put(`/work-months/employees/${E.E010}`, { entries: [{ date: day, category: 'order', orderLineId: lineOf('O1:保守リーダー', quarterOf(next)), startTime: '09:00', endTime: '18:00', breakMinutes: 60 }] }, { month: next });
  });
  await expectError('时间不是 15 分单位 → 400', 400, null, async () => {
    const c = await as('kato');
    await c.put(`/work-months/employees/${E.E010}`, { entries: [{ date: day, category: 'other', startTime: '09:10', endTime: '18:00', breakMinutes: 60 }] }, { month: next });
  });
  await expectError('入社前（松本 2026-04 入社）不能录入', 400, 'error.worktimeNotEmployed', async () => {
    const c = await as('matsumoto');
    await c.put(`/work-months/employees/${E.E013}`, { entries: [{ date: day, category: 'other', startTime: '09:00', endTime: '18:00', breakMinutes: 60 }] }, { month: next });
  });
  await expectError('一般社员 kato 看不到别人的作业时间 → 403', 403, null, async () => (await as('kato')).get(`/work-months/employees/${E.E009}`, { month }));
}

if (month === '2026-12') {
  await step('提醒未提出者（nakamura：第二开发部 → 只有松本未提出）', async () => {
    const r = await (await as('yamamoto')).post('/work-months/remind', { month, deptId: state.dept.SS2 });
    note('  提醒', JSON.stringify(r));
  });
  const m = await as('matsumoto');
  await step('松本 收到提醒后提出', async () => {
    const n = await m.get('/notifications');
    note('  松本的通知', n.list[0]?.text ?? JSON.stringify(n.list[0]));
    const cur = await m.get(`/work-months/employees/${E.E013}`, { month });
    const a = await m.post(`/work-months/employees/${E.E013}/approval`, { version: cur.version }, { month });
    await m.post(`/approvals/${a.id}/withdraw`, { version: a.version });
    note('  松本', '提出后取下げ，再次提出');
    const cur2 = await m.get(`/work-months/employees/${E.E013}`, { month });
    await m.post(`/work-months/employees/${E.E013}/approval`, { version: cur2.version }, { month });
  });
}

setPhase(`4. 作业时间 ${month}：承认`);
for (const [username, [code, approverName]] of Object.entries(PLAN)) {
  if (!active(code)) continue;
  const approver = await as(approverName);
  const wm = await approver.get(`/work-months/employees/${E[code]}`, { month });
  if (wm.status !== 'pending') { if (wm.status !== 'approved') fail(`${username} ${month} 状态 ${wm.status}`); continue; }
  const aid = wm.approval.id;
  // 10 月：加藤被差し戻し
  if (month === '2026-10' && username === 'kato') {
    await step('nakamura 差し戻し kato（作業内容を具体的に）', () => sendBack(approver, aid, '10/16 前後の作業内容を具体的に記入してください'));
    const kato = await as('kato');
    await step('kato 修改作业内容后再提出', async () => {
      const cur = await kato.get(`/work-months/employees/${E.E010}`, { month });
      const entries = entriesFor('kato').map((e) => (e.date === '2026-10-15' ? { ...e, note: '帳票改修：請求書レイアウト変更、単体テスト' } : e));
      const s = await kato.put(`/work-months/employees/${E.E010}`, { version: cur.version, entries }, { month });
      const a = await approvalOf(kato, aid);
      await kato.put(`/work-months/approvals/${aid}`, { version: a.version });
      void s;
    });
  }
  await step(`${approverName} 承认 ${username}`, () => approve(approver, aid));
}
await expectError('承认后本人不能再修改', 409, null, async () => {
  const k = await as('kato');
  const cur = await k.get(`/work-months/employees/${E.E010}`, { month });
  await k.put(`/work-months/employees/${E.E010}`, { version: cur.version, entries: entriesFor('kato') }, { month });
});

if (month === '2026-11') {
  const nakamura = await as('nakamura');
  await step('nakamura 退回修改已承认的小林 11 月（休日出勤时间订正）', async () => {
    const wm = await nakamura.get(`/work-months/employees/${E.E009}`, { month });
    await nakamura.post(`/work-months/${wm.id}/reopen`, { version: wm.version, reason: '11/14 の休日出勤の終了時刻を訂正してください' });
  });
  await step('kobayashi 订正（10:00-16:00）→ 再提出 → 承认', async () => {
    const k = await as('kobayashi');
    const cur = await k.get(`/work-months/employees/${E.E009}`, { month });
    const entries = entriesFor('kobayashi').map((e) => (e.date === '2026-11-14' ? { ...e, endTime: '16:00' } : e));
    const s = await k.put(`/work-months/employees/${E.E009}`, { version: cur.version, entries }, { month });
    const a = await k.post(`/work-months/employees/${E.E009}/approval`, { version: s.version }, { month });
    await approve(nakamura, a.id);
  });
}

setPhase(`4. 作业时间 ${month}：一览・报告书・实绩`);
const nakamura = await as('nakamura');
await step('作业时间一览（nakamura）', async () => {
  const r = await nakamura.get('/work-months', { month, pageSize: 50 });
  const rows = r.list.map((x) => `${x.employeeCode}:${x.status}:${x.totalHours}h${x.projects?.length ? '[' + x.projects.map((p) => p.number + ' ' + p.hours).join(',') + ']' : ''}`);
  note('  一览', rows.join(' '));
  check('  全员已承认（吉田 12 月除外）', r.list.filter((x) => x.status !== 'approved').every((x) => x.employeeCode === 'E011' && month === '2026-12'), rows.filter((x) => !x.includes('approved')).join(' '));
});
await step('作業報告書 PDF（客户用：グエン、社内用：加藤）', async () => {
  const g = await nakamura.get(`/work-months/employees/${E.B001}`, { month });
  const r1 = await nakamura.raw(`/work-months/${g.id}/report`, { orderLineId: lineOf('O1:保守担当 グエン') });
  const k = await nakamura.get(`/work-months/employees/${E.E010}`, { month });
  const r2 = await nakamura.raw(`/work-months/${k.id}/report`);
  check('  PDF 2 件', r1.size > 5000 && r2.size > 5000, `${r1.size}B ${r2.size}B`);
});
await step('受注 O1 作业实绩', async () => {
  const r = await nakamura.get('/work-months/order-actuals', { orderId: state.order[q].O1 });
  note('  O1 实绩', JSON.stringify(r).slice(0, 400));
});
save();

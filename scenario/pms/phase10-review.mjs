// 阶段 10：2 年后的汇总・分析・管理画面
import { BASE, as, step, check, note, expectError, state, setPhase, approve } from './lib.mjs';
const MAILPIT = process.env.PMS_MAILPIT ?? BASE.replace(/(:\d+)?$/, ':8025');

const P = state.project;
const watanabe = await as('watanabe'), sato = await as('sato'), kato = await as('kato'), takahashi = await as('takahashi'), admin = await as('admin');

async function job(c, created) {
  let j = created;
  for (let i = 0; i < 30 && !['succeeded', 'failed', 'cancelled'].includes(j.status); i++) {
    await new Promise((r) => setTimeout(r, 1000));
    j = await c.get(`/jobs/${created.id}`);
  }
  return j;
}

setPhase('10. 月度粗利・项目（2 年间）');
await step('月度粗利（部署别，2025-01〜2026-12）', async () => {
  const r = await sato.get('/profits', { from: '2025-01', to: '2026-12', groupBy: 'dept' });
  note('  合计', JSON.stringify(r.totals ?? r.summary ?? r).slice(0, 400));
  note('  部署别', JSON.stringify(r.rows ?? r.groups ?? []).slice(0, 500));
});
await step('月度粗利（项目别）', async () => note('  项目别', JSON.stringify((await sato.get('/profits', { from: '2025-01', to: '2026-12', groupBy: 'project' })).rows ?? {}).slice(0, 600)));
await step('月度粗利（受注别，第二开发部）', async () => note('  受注别', JSON.stringify((await sato.get('/profits', { from: '2025-01', to: '2026-12', groupBy: 'order', deptId: state.dept.SS2 })).rows ?? {}).slice(0, 500)));
await expectError('一般社员 kato 看不到月度粗利', 403, null, () => kato.get('/profits', { from: '2025-01', to: '2026-12' }));
for (const k of ['P1', 'P2', 'P3']) {
  await step(`项目 ${k} 预算实绩`, async () => note(`  ${k}`, JSON.stringify(await watanabe.get(`/projects/${P[k]}/budget`)).slice(0, 500)));
}
await step('项目 P1 实绩（作业时间・经费）', async () => {
  const r = await watanabe.get(`/projects/${P.P1}/actuals`);
  note('  P1 actuals', JSON.stringify(r).slice(0, 500));
});

setPhase('10. 导出任务');
for (const [label, c, url, query] of [['月度粗利 CSV', sato, '/profits/export', { from: '2025-01', to: '2026-12', groupBy: 'dept' }], ['売掛金 CSV', sato, '/receivables/export']]) {
  await step(label, async () => {
    const j = await job(c, await c.post(url, {}, query));
    check(`  ${label} 任务`, j.status === 'succeeded', `${j.status} ${j.message ?? ''}`);
  });
}

setPhase('10. 首页（ダッシュボード）');
for (const u of ['kato', 'nakamura', 'yamada', 'nguyen', 'admin']) {
  await step(`首页 ${u}`, async () => {
    const d = await (await as(u)).get('/dashboard');
    note(`  ${u}`, JSON.stringify(d).slice(0, 350));
  });
}

setPhase('10. 承认待办・通知・年休');
for (const u of ['yamada', 'nakamura', 'yamamoto', 'watanabe', 'suzuki', 'tanaka', 'sato']) {
  const c = await as(u);
  const n = await c.get('/approvals/inbox/count');
  check(`${u} 的承认待办为 0`, (n.count ?? n) === 0, JSON.stringify(n));
}
await step('kato 的未读通知数', async () => note('  kato', JSON.stringify(await kato.get('/notifications/unread-count'))));
await step('年休余额（2 年后）', async () => {
  const r = await (await as('tanaka')).get('/leaves', { pageSize: 50 });
  note('  年休', r.list.map((x) => `${x.employeeCode}:残${x.balance.remaining}/使用${x.balance.used}/申请中${x.balance.pending}`).join(' '));
});

setPhase('10. 系统管理（总务 takahashi）');
await step('操作日志', async () => {
  const r = await takahashi.get('/system/audit-logs', { pageSize: 5 });
  note('  操作日志', `${r.total} 件，最新：${r.list.map((x) => x.action).join(',')}`);
});
await step('后台任务一览', async () => {
  const r = await takahashi.get('/jobs', { pageSize: 20 });
  note('  任务', r.list.map((x) => `${x.type}:${x.status}`).join(' '));
});
await step('会社カレンダー：2027 年夏季休业（takahashi）', () => takahashi.post('/holidays', { date: '2027-08-13', name: '夏季休業' }));
await step('变更部署后权限立即生效：加藤 → 财务经理部', async () => {
  const e = await admin.get(`/employees/${state.employee.E010}`);
  const body = { code: e.code, type: e.type, name: e.name, nameKana: e.nameKana, gender: e.gender, birthDate: e.birthDate, deptId: state.dept.FIN, positionId: e.positionId ?? e.position?.id, hireDate: e.hireDate, email: e.email, phone: e.phone, postalCode: e.postalCode, address: e.address, nearestStation: e.nearestStation, userId: e.userId, version: e.version };
  await admin.put(`/employees/${e.id}`, body);
  const me = await kato.get('/auth/me');
  check('  kato 立刻有 invoice:issue', me.permissions.includes('invoice:issue'), me.permissions.join(','));
  const e2 = await admin.get(`/employees/${e.id}`);
  await admin.put(`/employees/${e.id}`, { ...body, deptId: state.dept.SS1, version: e2.version });
  const me2 = await kato.get('/auth/me');
  check('  调回后权限立刻消失', !me2.permissions.includes('invoice:issue'));
});
await step('停用用户后不能登录（hayashi）', async () => {
  const u = await admin.get(`/system/users/${state.user.hayashi}`);
  await admin.put(`/system/users/${u.id}`, { name: u.name, email: u.email, phone: u.phone, roleIds: u.roleIds, status: 'disabled', version: u.version });
  let blocked = false;
  try { await (await import('./lib.mjs')).Client.login('hayashi'); } catch (e) { blocked = e.status === 401 || e.status === 403; }
  check('  停用后登录被拒绝', blocked);
  const u2 = await admin.get(`/system/users/${u.id}`);
  await admin.put(`/system/users/${u.id}`, { name: u.name, email: u.email, phone: u.phone, roleIds: u.roleIds, status: 'active', version: u2.version });
});
await step('Mailpit 收到的邮件', async () => {
  const r = await (await fetch(`${MAILPIT}/api/v1/messages?limit=200`)).json();
  const subjects = {};
  for (const m of r.messages) subjects[m.Subject.replace(/[0-9A-Z-]{6,}|\d{4}-\d{2}/g, '…').slice(0, 40)] = (subjects[m.Subject.replace(/[0-9A-Z-]{6,}|\d{4}-\d{2}/g, '…').slice(0, 40)] ?? 0) + 1;
  note('  邮件', `${r.total} 封 ${JSON.stringify(subjects)}`);
});

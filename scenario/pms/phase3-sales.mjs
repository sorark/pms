// 阶段 3：项目・预算（受注・发注按季度在 contracts.mjs 中登记）
import { as, step, check, expectError, state, save, setPhase } from './lib.mjs';

const inoue = await as('inoue'); // 事业推进部（营业）
const nakamura = await as('nakamura'); // 第一开发部长
const yamamoto = await as('yamamoto'); // 第二开发部长
const watanabe = await as('watanabe'); // 事业本部长
const E = state.employee, D = state.dept, P = state.partner;
state.project ??= {};

setPhase('3. 项目');
const PROJECTS = [
  ['P1', inoue, { name: 'サクラ商事 基幹システム保守・追加開発', type: 'maintenance', status: 'active', partnerId: P.SAKURA, deptId: D.SS1, managerId: E.E008, startDate: '2025-01-01', endDate: '2027-03-31' }],
  ['P2', inoue, { name: '東都銀行 勘定系更改支援', type: 'ses', status: 'active', partnerId: P.TOTO, deptId: D.SS2, managerId: E.E012, startDate: '2025-01-01', endDate: '2027-09-30' }],
  ['P3', nakamura, { name: '社内 勤怠・工数システム刷新', type: 'internal', status: 'active', deptId: D.SS1, managerId: E.E008, startDate: '2025-01-01', endDate: '2027-03-31' }],
  ['P4', yamamoto, { name: '東都銀行 生成AI活用 提案', type: 'development', status: 'proposal', partnerId: P.TOTO, deptId: D.SS2, managerId: E.E012, startDate: '2026-11-01' }],
];
for (const [key, who, body] of PROJECTS) {
  if (state.project[key]) continue;
  const p = await step(`项目 ${key} ${body.name}（${who.username}）`, () => who.post('/projects', body));
  if (p) state.project[key] = p.id;
}
await step('社内项目即使指定顾客也不保存顾客（社内没有顾客）', async () => {
  const p = await nakamura.post('/projects', { name: '確認用', type: 'internal', status: 'active', partnerId: P.SAKURA, deptId: D.SS1, managerId: E.E008, startDate: '2025-01-01' });
  check('  partnerId 为空', p.partnerId == null, p.partnerId);
  await nakamura.del(`/projects/${p.id}`, { version: p.version });
});
await expectError('一般社员 kato 不能建项目 → 403', 403, null, async () => (await as('kato')).post('/projects', PROJECTS[2][2]));
save();

setPhase('3. 项目预算（2 年间）');
const BUDGET = { P1: ['70000000', '42000000', '14000'], P2: ['58000000', '40000000', '12000'], P3: [null, '9000000', '2400'] };
for (const [key, [sales, cost, hours]] of Object.entries(BUDGET))
  await step(`预算 ${key}（watanabe：project:edit + profit:view）`, async () => {
    const p = await watanabe.get(`/projects/${state.project[key]}`);
    await watanabe.put(`/projects/${state.project[key]}/budget`, { sales, cost, hours, version: p.version });
  });
await expectError('inoue（没有 profit:view）不能设预算 → 403', 403, null, async () => {
  const p = await inoue.get(`/projects/${state.project.P1}`);
  await inoue.put(`/projects/${state.project.P1}/budget`, { sales: '1', version: p.version });
});
check('项目 4 件', Object.keys(state.project).length === 4);
save();

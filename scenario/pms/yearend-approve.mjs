import { as, step, state, approve, note } from './lib.mjs';
const ito = await as('ito'), tanaka = await as('tanaka');
for (const a of (await ito.get('/approvals/inbox', { type: 'yearend.declaration' })).list.filter((x) => x.status === 'pending'))
  await step(`ito 承认 ${a.summary}`, () => approve(ito, a.id));
for (const [u, code] of [['suzuki', 'E003'], ['nakamura', 'E008']]) {
  const c = await as(u);
  await step(`${u} 申告（无扶养）→ 提出 → tanaka 承认`, async () => {
    const s = await c.put(`/year-end/employees/${state.employee[code]}`, { selfDisability: 'none', widow: 'none', workingStudent: false, dependents: [], lifeNewGeneral: '60000' }, { year: 2026 });
    const a = await c.post(`/year-end/employees/${state.employee[code]}/approval`, { version: s.version }, { year: 2026 });
    await approve(tanaka, a.id);
  });
}
note('未提出', (await ito.get('/year-end', { year: 2026, pageSize: 50 })).list.filter((x) => x.status !== 'confirmed').map((x) => x.employeeCode + ':' + x.status).join(' '));

// 阶段 1〜3：管理员创建基础数据、员工与账号、分配权限
import { as, step, check, note, expectError, state, save, setPhase, Client, USER_PASSWORD, BASE, fail, pass } from './lib.mjs';
import { DEPTS, POSITIONS, ROLES, RULES, PEOPLE, PARTNERS, HOLIDAYS_2025 } from './data.mjs';

const admin = await as('admin');
state.dept ??= {};
state.position ??= {};
state.role ??= {};
state.partner ??= {};
state.employee ??= {};
state.user ??= {};

setPhase('1. 管理员：自社情报・会社カレンダー');
await step('自社情报（含振込元、收款账户）', async () => {
  const cur = await admin.get('/company');
  await admin.put('/company', {
    name: '株式会社ソラーク',
    invoiceNumber: 'T1234567890123',
    postalCode: '100-0005',
    address: '東京都千代田区丸の内1-1-1',
    phone: '03-1234-5678',
    bankAccounts: [{ bankName: 'みずほ銀行', branchName: '丸の内支店', accountType: 'ordinary', accountNumber: '1234567', accountHolder: 'カ）ソラーク' }],
    payer: { clientCode: '1234567890', clientName: 'カ）ソラーク', bankCode: '0001', bankName: 'みずほ銀行', branchCode: '110', branchName: '丸の内支店', accountType: 'ordinary', accountNumber: '1234567' },
    transferFee: '660',
    version: cur.version,
  });
});
await step('会社カレンダー：创立纪念日 2026-11-02', () => admin.post('/holidays', { date: '2026-11-02', name: '創立記念日' }));
await step('会社カレンダー：年末年始确认', async () => {
  const list = await admin.get('/holidays', { year: 2026 });
  const yearEnd = list.filter((h) => h.date >= '2026-12-29');
  if (yearEnd.length < 3) throw new Error(`年末休日只有 ${yearEnd.map((h) => h.date).join(',')}`);
});
await step('过去的年份（2025）的祝日由管理员登记', async () => {
  const have = new Set((await admin.get('/holidays', { year: 2025 })).map((h) => h.date));
  note('  2025 年已有的休日', [...have].join(','));
  for (const [date, name] of HOLIDAYS_2025) if (!have.has(date)) await admin.post('/holidays', { date, name });
});
await step('祝日导入（服务器从内阁府下载）', async () => {
  const r = await admin.post('/holidays/import', { yearEnd: true });
  note('祝日导入结果', JSON.stringify(r));
});

setPhase('1. 管理员：部署・役职');
for (const [code, name, parent, sort] of DEPTS) {
  if (state.dept[code]) continue;
  const d = await step(`部署 ${code} ${name}`, () => admin.post('/depts', { code, name, parentId: parent ? state.dept[parent] : null, sort }));
  if (d) state.dept[code] = d.id;
}
for (const [code, name, sort] of POSITIONS) {
  if (state.position[code]) continue;
  const p = await step(`役职 ${code} ${name}`, () => admin.post('/positions', { code, name, sort }));
  if (p) state.position[code] = p.id;
}
save();

setPhase('1. 管理员：取引先');
for (const [key, name, kana, customer, supplier, closingDay, paymentMonth, paymentDay, feeBearer] of PARTNERS) {
  if (state.partner[key]) continue;
  const p = await step(`取引先 ${name}`, () =>
    admin.post('/partners', {
      name, nameKana: kana, customer, supplier, closingDay, paymentMonth, paymentDay,
      transferFeeBearer: supplier ? feeBearer : null,
      invoiceNumber: key === 'KIMURA' ? null : `T${String(Math.abs(hash(key))).padEnd(13, '7').slice(0, 13)}`,
      address: '東京都港区芝公園4-2-8', phone: '03-5555-0000', status: 'active',
    }),
  );
  if (!p) continue;
  state.partner[key] = p.id;
  await step(`  先方担当者 ${name}`, () =>
    admin.post(`/partners/${p.id}/contacts`, { name: `${key.toLowerCase()} 担当`, department: '経理部', email: `${key.toLowerCase()}@partner.test`, primary: true }),
  );
  if (supplier)
    await step(`  振込口座 ${name}`, async () => {
      const cur = await admin.get(`/partners/${p.id}/bank-account`).catch(() => null);
      await admin.put(`/partners/${p.id}/bank-account`, {
        bankCode: '0005', bankName: '三菱ＵＦＪ銀行', branchCode: '001', branchName: '本店', accountType: 'ordinary',
        accountNumber: String(1000000 + Math.abs(hash(key)) % 8999999), accountHolder: kana.replace(' ', '　'), version: cur?.version ?? null,
      });
    });
}
save();

setPhase('3. 管理员：角色・权限规则');
const roles = await admin.get('/system/roles');
for (const [code, name, description, permissions] of ROLES) {
  const existing = roles.find((r) => r.code === code);
  if (existing) { state.role[code] = existing.id; continue; }
  const r = await step(`角色 ${name}`, () => admin.post('/system/roles', { code, name, description, permissions }));
  if (r) state.role[code] = r.id;
}
save();
const rules = await admin.get('/role-rules');
if ((rules.list ?? rules).length === 0)
  for (const [dept, inc, pos, above, types, role, noteText] of RULES)
    await step(`权限规则 ${dept ?? '全社'}${pos ? ' ' + pos + (above ? '以上' : '') : ''}${types ? ' ' + types : ''} → ${role}`, () =>
      admin.post('/role-rules', { deptId: dept ? state.dept[dept] : null, includeChildren: inc, positionId: pos ? state.position[pos] : null, positionAndAbove: above, employeeTypes: types, roleId: state.role[role], note: noteText ?? null }),
    );
await step('权限规则预览：部长以上的人数（尚无社员 → 0）', async () => {
  const r = await admin.post('/role-rules/preview', { includeChildren: false, positionId: state.position.P50, positionAndAbove: true });
  note('preview', JSON.stringify(r).slice(0, 200));
});

setPhase('2. 管理员：社员登记 + 创建账号');
for (const [code, username, name, kana, type, dept, pos, birth, gender, hire, partner, retire] of PEOPLE) {
  if (state.employee[code]) continue;
  const roleIds = username === 'inoue' ? [state.role.viewer] : []; // 手动角色：井上に社員閲覧
  const e = await step(`社员 ${code} ${name}（${type}）+ 账号 ${username}`, () =>
    admin.post('/employees', {
      code, type, name, nameKana: kana, gender, birthDate: birth, deptId: state.dept[dept], positionId: pos ? state.position[pos] : null,
      partnerId: partner ? state.partner[partner] : null, hireDate: hire, retireDate: retire ?? null,
      email: `${username}@sorark.test`, phone: '090-0000-0000', postalCode: '150-0001', address: '東京都渋谷区神宮前1-1-1', nearestStation: '原宿',
      account: { username, roleIds },
    }),
  );
  if (!e) continue;
  state.employee[code] = e.id;
  state.user[username] = e.userId ?? e.user?.id;
}
save();
await expectError('社员编码重复 → 409', 409, null, () =>
  admin.post('/employees', { code: 'E001', type: 'regular', name: 'x', nameKana: 'エツクス', hireDate: '2026-01-01' }),
);

setPhase('2. 设置密码链接 → 本人设置密码');
const users = (await admin.get('/system/users', { pageSize: 100 })).list;
for (const [, username] of PEOPLE) {
  const u = users.find((x) => x.username === username);
  if (!u) { fail(`用户 ${username} 不存在`); continue; }
  state.user[username] = u.id;
  if (u.passwordSet) continue;
  if (username === 'yamada') {
    // 邮件方式：从 Mailpit 取链接
    await step('设置密码链接（邮件）yamada', async () => {
      const r = await admin.post(`/system/users/${u.id}/password-link`, { delivery: 'mail' });
      let token;
      for (let i = 0; i < 20 && !token; i++) {
        await new Promise((res) => setTimeout(res, 1500));
        const msgs = await (await fetch(BASE.replace(/:\d+$/, '') + ':8025/api/v1/search?query=to:yamada@sorark.test')).json();
        if (msgs.messages?.length) {
          const m = await (await fetch(BASE + ':8025/api/v1/message/' + msgs.messages[0].ID)).json();
          token = (m.Text.match(/token=([\w-]+)/) ?? [])[1];
        }
      }
      if (!token) throw new Error('Mailpit 中没有收到设置密码邮件: ' + JSON.stringify(r));
      await new Client().post('/auth/password-link/verify', { token });
      await new Client().post('/auth/password-link', { token, password: USER_PASSWORD });
    });
    continue;
  }
  await step(`设置密码链接（画面显示）→ ${username} 设置密码`, async () => {
    const r = await admin.post(`/system/users/${u.id}/password-link`, { delivery: 'link' });
    const token = new URL(r.url).searchParams.get('token');
    await new Client().post('/auth/password-link', { token, password: USER_PASSWORD });
  });
}
save();
await expectError('用过的链接不能再用', 400, null, async () => {
  const u = users.find((x) => x.username === 'kato');
  // 新发一个链接、用掉之后再用一次
  const r = await admin.post(`/system/users/${u.id}/password-link`, { delivery: 'link' });
  const token = new URL(r.url).searchParams.get('token');
  await new Client().post('/auth/password-link', { token, password: USER_PASSWORD });
  await new Client().post('/auth/password-link', { token, password: USER_PASSWORD });
});

setPhase('3. 各用户登录，确认权限');
const expect = {
  yamada: ['worktime:approve', 'profit:view', 'partner:edit', 'order:view'],
  sato: ['invoice:issue', 'payable:edit', 'expense:pay', 'employee:bank', 'worktime:approve', 'profit:view'],
  suzuki: ['invoice:issue', 'payable:edit', 'expense:pay', 'company:edit', 'partner:edit'],
  takahashi: ['system:user:edit', 'calendar:edit', 'worktime:approve'],
  tanaka: ['payroll:edit', 'leave:edit', 'employee:edit', 'worktime:approve'],
  ito: ['payroll:edit', 'leave:edit', 'employee:cost'],
  watanabe: ['order:edit', 'partner:edit', 'worktime:approve', 'profit:view'],
  nakamura: ['order:edit', 'worktime:approve', 'purchase:approve'],
  kobayashi: ['order:edit', 'worktime:edit'],
  kato: ['order:view', 'partner:view'],
  yoshida: [], // 2026-11-30 退职：今天已不在籍，权限规则不给角色
  yamamoto: ['order:edit', 'worktime:approve'],
  matsumoto: ['order:view'],
  inoue: ['order:edit', 'partner:edit', 'employee:view'],
  nguyen: [],
  kimura: [],
  hayashi: [],
};
const deny = {
  kato: ['worktime:approve', 'order:edit', 'profit:view', 'payroll:view'],
  nguyen: ['order:view', 'partner:view', 'employee:view'],
  suzuki: ['payroll:view', 'worktime:approve'],
  ito: ['invoice:view', 'profit:view'],
  inoue: ['invoice:issue', 'worktime:approve'],
};
for (const [username, perms] of Object.entries(expect)) {
  try {
    const c = await as(username);
    const me = await c.get('/auth/me');
    const have = new Set(me.permissions);
    const missing = perms.filter((p) => !have.has(p));
    const extra = (deny[username] ?? []).filter((p) => have.has(p));
    check(`${username} 的权限`, missing.length === 0 && extra.length === 0, missing.length || extra.length ? `缺少 ${missing} / 多余 ${extra}` : `${me.permissions.length} 项`);
  } catch (e) {
    fail(`${username} 登录`, e.message);
  }
}
await step('BP（nguyen）看不到受注一览 → 403', async () => {
  const c = await as('nguyen');
  try { await c.get('/orders'); throw new Error('能看到受注'); } catch (e) { if (e.status !== 403) throw e; }
});
await step('权限规则成员：部长以上', async () => {
  const all = (await admin.get('/role-rules')).list ?? (await admin.get('/role-rules'));
  const r = all.find((x) => x.roleId === state.role.approver);
  const m = await admin.get(`/role-rules/${r.id}/members`);
  note('部長以上', (m.list ?? m).map((x) => x.name ?? x.employeeName).join(','));
});
save();

function hash(s) {
  let h = 7;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return h;
}

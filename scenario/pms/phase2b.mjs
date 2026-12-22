import { as, step, check, note, expectError, state, setPhase, approve, sendBack, approvalOf } from './lib.mjs';
const tanaka = await as('tanaka'), sato = await as('sato'), ito = await as('ito'), matsumoto = await as('matsumoto');
setPhase('2. 本人申请的承认（重试）');
const name = (await ito.get('/approvals/mine')).list.find((a) => a.type.startsWith('employee.profile'));
await step('人事部长 tanaka 承认姓名变更', async () => {
  await approve(tanaka, name.id, '確認しました');
  const e = await tanaka.get(`/employees/${state.employee.E006}`);
  check('  社员姓名已变为 森 由美', e.name === '森 由美', e.name);
  const u = await (await as('admin')).get(`/system/users/${state.user.ito}`);
  check('  登录用户的姓名也同步', u.name === '森 由美', u.name);
});
const bank = (await matsumoto.get('/approvals/mine')).list.find((a) => a.type === 'employee.bankAccount');
await step('sato 差し戻し', () => sendBack(sato, bank.id, '支店名を確認してください'));
const body = { bankCode: '0005', bankName: '三菱ＵＦＪ銀行', branchCode: '001', branchName: '本店', accountType: 'ordinary', accountNumber: '7654321', accountHolder: 'マツモト ナオキ', reason: '支店名確認済み' };
await step('松本 修改后再申请', async () => matsumoto.put(`/me/bank-account-requests/${bank.id}`, body, { version: (await approvalOf(matsumoto, bank.id)).version }));
await step('sato 承认口座变更', async () => {
  await approve(sato, bank.id);
  const acc = await sato.get(`/employees/${state.employee.E013}/bank-account`);
  check('  口座已更新', acc.accountNumber === '7654321', acc.accountNumber);
});
await step('松本的通知', async () => note('通知', (await matsumoto.get('/notifications')).list.slice(0, 4).map((x) => x.text ?? x.message ?? x.title).join(' / ')));

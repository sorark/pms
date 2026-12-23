// 各角色登录实际画面，逐页打开：记录 JS 错误、接口错误（4xx/5xx）、错误提示，并截图
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(new URL('../../frontend/apps/pms/package.json', import.meta.url));
const { chromium } = require('@playwright/test');
const state = JSON.parse(fs.readFileSync(new URL('out/state.json', import.meta.url), 'utf8'));
const BASE = process.env.PMS_BASE ?? 'http://192.168.3.66';
const ROUTES = {
  kato: ['/dashboard', '/worktime?month=2026-11', '/expenses', '/travel-expenses', '/payslips', '/year-end', `/leaves/${state.employee.E010}`, '/orders', `/projects/${state.project.P1}`, '/notifications'],
  nakamura: ['/dashboard', '/worktimes?month=2026-11', `/worktimes/${state.employee.E010}?month=2026-11`, '/approvals', '/purchase-orders', `/purchase-orders/${state.po['2026Q4'].PO1}`, '/supplier-bills', `/orders/${state.order['2026Q4'].O1}`, `/projects/${state.project.P1}`, '/profits'],
  suzuki: ['/invoices', `/invoices/${state.invoice['2026-10'].O1}`, '/payments', '/receivables', '/supplier-payments', '/payables', '/expense-payments', '/company', '/partners'],
  ito: ['/payroll', `/payroll/${state.payroll['2026-11']}`, '/payroll-settings', '/salaries', '/year-ends?year=2026', `/year-ends/${state.employee.E009}?year=2026`, `/year-ends/${state.employee.E010}?year=2025`, `/employees/${state.employee.E008}`, '/leaves', '/employees', `/employees/${state.employee.E010}`],
  takahashi: ['/calendar', '/system/users', '/system/roles', '/system/audit-logs', '/jobs'],
  yamada: ['/dashboard', '/profits', '/projects', '/approvals/processed'],
  nguyen: ['/dashboard', '/worktime?month=2026-12'],
};
const browser = await chromium.launch();
const report = [];
const OUT = new URL('out/', import.meta.url).pathname;
fs.mkdirSync(`${OUT}shots`, { recursive: true });
for (const [user, routes] of Object.entries(ROUTES)) {
  const ctx = await browser.newContext({ locale: 'ja-JP', viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  let current = '';
  const errors = [];
  page.on('pageerror', (e) => errors.push(`[${current}] JS: ${e.message}`));
  page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 400) errors.push(`[${current}] ${r.status()} ${r.request().method()} ${r.url().replace(BASE, '')}`); });
  await page.goto(`${BASE}/login`);
  await page.locator('input[autocomplete="username"], input[name="username"]').first().fill(user);
  await page.locator('input[type="password"]').first().fill('Pms-Test-2026');
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 15000 }).catch(() => errors.push('登录失败'));
  for (const r of routes) {
    current = r;
    await page.goto(BASE + r);
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(600);
    const path = new URL(page.url()).pathname;
    if (path === '/403' || path === '/login') errors.push(`[${r}] 跳转到 ${path}`);
    const toast = await page.locator('[data-sonner-toast][data-type="error"]').allInnerTexts().catch(() => []);
    if (toast.length) errors.push(`[${r}] 错误提示: ${toast.join(' | ')}`);
    await page.screenshot({ path: `${OUT}shots/${user}${r.replace(/[/?=]/g, '_')}.png` });
  }
  report.push({ user, pages: routes.length, errors });
  console.log(`${user}: ${routes.length} 页, 问题 ${errors.length}`);
  errors.forEach((e) => console.log('   ' + e));
  await ctx.close();
}
await browser.close();
fs.writeFileSync(`${OUT}ui-report.json`, JSON.stringify(report, null, 2));

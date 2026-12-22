// PMS 业务流程测试的公共部分：HTTP 客户端、登录、结果记录、状态保存
import fs from 'node:fs';
import path from 'node:path';

export const BASE = process.env.PMS_BASE ?? 'http://192.168.3.66';
const DIR = path.join(path.dirname(new URL(import.meta.url).pathname), 'out');
fs.mkdirSync(DIR, { recursive: true });
const STATE = path.join(DIR, 'state.json');
const LOG = path.join(DIR, 'results.jsonl');

function adminPassword() {
  const pw = process.env.PMS_ADMIN_PASSWORD;
  if (!pw) throw new Error('环境变量 PMS_ADMIN_PASSWORD（管理员 admin 的密码）未设置');
  return pw;
}

export const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : {};
export function save() {
  fs.writeFileSync(STATE, JSON.stringify(state, null, 2));
}

export const USER_PASSWORD = 'Pms-Test-2026';
let phase = '';
export function setPhase(p) {
  phase = p;
  console.log(`\n=== ${p}`);
}

function record(ok, name, detail) {
  fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), phase, ok, name, detail }) + '\n');
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 400) : ''}`);
}
export const pass = (name, detail) => record(true, name, detail);
export const fail = (name, detail) => record(false, name, detail);
/** 业务上值得注意、但不算失败的发现 */
export const note = (name, detail) => {
  fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), phase, ok: 'note', name, detail }) + '\n');
  console.log(`△ ${name}  ${detail ?? ''}`);
};

export class ApiError extends Error {
  constructor(status, body, method, url) {
    super(`${method} ${url} → ${status} ${typeof body === 'string' ? body.slice(0, 300) : JSON.stringify(body)}`);
    this.status = status;
    this.body = body;
  }
}

export class Client {
  constructor(username, token) {
    this.username = username;
    this.token = token;
  }
  static async login(username, password = USER_PASSWORD) {
    const res = await fetch(`${BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept-Language': 'ja' },
      body: JSON.stringify({ username, password }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new ApiError(res.status, body, 'POST', '/api/auth/login');
    const c = new Client(username, body.token);
    c.user = body.user;
    return c;
  }
  async req(method, url, body, { query, raw, form } = {}) {
    const u = new URL(`${BASE}/api${url}`);
    for (const [k, v] of Object.entries(query ?? {})) {
      if (v === undefined || v === null) continue;
      if (Array.isArray(v)) v.forEach((x) => u.searchParams.append(k, x));
      else u.searchParams.set(k, v);
    }
    const headers = { 'Accept-Language': 'ja' };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    let payload;
    if (form) payload = form;
    else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(u, { method, headers, body: payload });
    if (raw && res.ok) {
      const buf = Buffer.from(await res.arrayBuffer());
      return { status: res.status, type: res.headers.get('content-type'), size: buf.length, buf };
    }
    const text = await res.text();
    let data = text;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {}
    if (!res.ok) throw new ApiError(res.status, data, method, u.pathname + u.search);
    return data;
  }
  get = (url, query) => this.req('GET', url, undefined, { query });
  post = (url, body, query) => this.req('POST', url, body ?? {}, { query });
  put = (url, body, query) => this.req('PUT', url, body, { query });
  del = (url, query) => this.req('DELETE', url, undefined, { query });
  raw = (url, query) => this.req('GET', url, undefined, { query, raw: true });
  upload(url, filename, bytes, type = 'application/octet-stream', query) {
    const form = new FormData();
    form.append('file', new Blob([bytes], { type }), filename);
    return this.req('POST', url, undefined, { form, query });
  }
}

/** 一个步骤：成功记 ✓，失败记 ✗ 并返回 undefined（不中断整个流程） */
export async function step(name, fn) {
  try {
    const r = await fn();
    pass(name);
    return r;
  } catch (e) {
    fail(name, e.message);
    return undefined;
  }
}

/** 预期失败的步骤（权限、业务检查）：返回了预期的状态码与错误码才算通过 */
export async function expectError(name, status, code, fn) {
  try {
    await fn();
    fail(name, `预期 ${status} ${code ?? ''}，但成功了`);
  } catch (e) {
    if (!(e instanceof ApiError)) return fail(name, e.message);
    const gotCode = e.body?.code;
    const codes = [code].flat().filter(Boolean);
    if (e.status === status && (codes.length === 0 || codes.includes(gotCode)))
      pass(name, `${status} ${gotCode ?? ''} ${e.body?.message ?? ''}`.trim());
    else fail(name, `预期 ${status} ${codes.join('|')}，实际 ${e.message}`);
  }
}

export function check(name, cond, detail) {
  cond ? pass(name, detail) : fail(name, detail);
  return cond;
}

const clients = new Map();
export async function as(username) {
  if (!clients.has(username)) {
    const password = username === 'admin' ? adminPassword() : USER_PASSWORD;
    clients.set(username, await Client.login(username, password));
  }
  return clients.get(username);
}

// ---- 日期 ----
export const pad = (n) => String(n).padStart(2, '0');
export function daysOf(month) {
  const [y, m] = month.split('-').map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${pad(i + 1)}`);
}
export const dow = (date) => new Date(date + 'T00:00:00Z').getUTCDay();
export const lastDay = (month) => daysOf(month).at(-1);

// ---- 承认 ----
export const approvalOf = async (c, id) => (await c.get(`/approvals/${id}`)).request;
export async function approve(c, id, comment) {
  const a = await approvalOf(c, id);
  return c.post(`/approvals/${id}/approve`, { version: a.version, comment });
}
export async function sendBack(c, id, comment) {
  const a = await approvalOf(c, id);
  return c.post(`/approvals/${id}/return`, { version: a.version, comment });
}
export async function reject(c, id, comment) {
  const a = await approvalOf(c, id);
  return c.post(`/approvals/${id}/reject`, { version: a.version, comment });
}
/** 收件箱里某种申请的件数 */
export async function inbox(c, type) {
  return (await c.get('/approvals/inbox', { type, pageSize: 100 })).list;
}

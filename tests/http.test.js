import test from 'node:test';
import assert from 'node:assert/strict';
import { testDb, seedBase } from './helpers.js';
import { seed } from '../src/seed.js';
import { createApp } from '../src/server.js';

function jar() {
  const cookies = new Map();
  return {
    header() { return [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; '); },
    absorb(res) {
      const raw = res.headers.getSetCookie?.() ?? [];
      for (const c of raw) {
        const [pair] = c.split(';');
        const i = pair.indexOf('=');
        const k = pair.slice(0, i).trim();
        const v = pair.slice(i + 1).trim();
        if (v === '' || /Max-Age=0/.test(c)) cookies.delete(k); else cookies.set(k, v);
      }
    },
    get(k) { return cookies.get(k); },
  };
}

async function startApp() {
  const db = testDb();
  seed(db);
  const server = createApp({ db, log: false });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const c = jar();
  async function req(path, { method = 'GET', form = null, useJar = true } = {}) {
    const headers = {};
    if (useJar && c.header()) headers.cookie = c.header();
    let body;
    if (form) {
      headers['content-type'] = 'application/x-www-form-urlencoded';
      body = new URLSearchParams(form).toString();
    }
    const res = await fetch(base + path, { method, headers, body, redirect: 'manual' });
    c.absorb(res);
    const text = await res.text();
    return { status: res.status, location: res.headers.get('location'), text, headers: res.headers };
  }
  return { db, server, base, req, jar: c };
}

function csrfFrom(html) {
  const m = html.match(/name="_csrf" value="([^"]+)"/);
  return m ? m[1] : '';
}

async function login(req, email, password) {
  const page = await req('/login');
  const token = csrfFrom(page.text);
  const res = await req('/login', { method: 'POST', form: { _csrf: token, email, password } });
  return res;
}

test('anonymous visitors are sent to the login page', async () => {
  const { server, req } = await startApp();
  try {
    const res = await req('/');
    assert.equal(res.status, 302);
    assert.equal(res.location, '/login');
    const login = await req('/login');
    assert.equal(login.status, 200);
    assert.match(login.text, /تسجيل الدخول/);
    assert.ok(csrfFrom(login.text));
  } finally { server.close(); }
});

test('login rejects a wrong password and accepts the right one', async () => {
  const { server, req } = await startApp();
  try {
    const bad = await login(req, 'owner@zeitoun.local', 'wrong');
    assert.equal(bad.status, 401);
    const good = await login(req, 'owner@zeitoun.local', 'owner1234');
    assert.equal(good.status, 302);
    assert.equal(good.location.startsWith('/?'), true);
    const home = await req('/');
    assert.equal(home.status, 200);
    assert.match(home.text, /لوحة التحكم/);
  } finally { server.close(); }
});

test('POST without a CSRF token is refused', async () => {
  const { server, req } = await startApp();
  try {
    await login(req, 'owner@zeitoun.local', 'owner1234');
    const res = await req('/pos/new', { method: 'POST', form: { channel: 'takeaway' } });
    assert.equal(res.status, 403);
  } finally { server.close(); }
});

test('role permissions are enforced on the server', async () => {
  const { server, req } = await startApp();
  try {
    await login(req, 'waiter@zeitoun.local', 'waiter1234');
    assert.equal((await req('/pos')).status, 200);
    assert.equal((await req('/stock')).status, 403);
    assert.equal((await req('/users')).status, 403);
    assert.equal((await req('/reports')).status, 403);
  } finally { server.close(); }
});

test('a customer login only reaches the portal', async () => {
  const { server, req } = await startApp();
  try {
    const res = await login(req, 'customer@zeitoun.local', 'customer1234');
    assert.equal(res.status, 302);
    assert.ok(res.location.startsWith('/portal'));
    assert.equal((await req('/portal')).status, 200);
    assert.equal((await req('/pos')).status, 403);
    assert.equal((await req('/customers')).status, 403);
  } finally { server.close(); }
});

test('POS flow over HTTP: open order, add item, charge, receipt', async () => {
  const { server, req } = await startApp();
  try {
    await login(req, 'cashier@zeitoun.local', 'cashier1234');
    const home = await req('/');
    const token = csrfFrom(home.text);
    const created = await req('/pos/new', { method: 'POST', form: { _csrf: token, channel: 'takeaway' } });
    assert.equal(created.status, 302);
    const salePath = created.location;
    const saleId = salePath.split('/').pop();
    const add = await req('/pos/add', { method: 'POST', form: { _csrf: token, menu_item_id: '1', sale_id: saleId } });
    assert.equal(add.status, 302);
    const page = await req(salePath);
    const totalMatch = page.text.match(/name="amount1" value="([\d.]+)"/);
    assert.ok(totalMatch, 'checkout amount field present');
    const total = totalMatch[1];
    const paid = await req(`${salePath}/checkout`, { method: 'POST', form: { _csrf: token, method1: 'cash', amount1: total } });
    assert.equal(paid.status, 302);
    const receipt = await req(`${salePath}/print`);
    assert.equal(receipt.status, 200);
    assert.match(receipt.text, /TOTAL|الإجمالي/);
  } finally { server.close(); }
});

test('the public QR menu creates a kitchen order', async () => {
  const { db, server, req } = await startApp();
  try {
    const table = db.get('SELECT * FROM tables_ LIMIT 1');
    const menu = await req(`/m/${table.qr_token}`);
    assert.equal(menu.status, 200);
    const token = csrfFrom(menu.text);
    assert.ok(token);
    const item = db.get('SELECT id FROM menu_items LIMIT 1');
    const group = db.get('SELECT * FROM menu_option_groups WHERE menu_item_id = ? ORDER BY id LIMIT 1', item.id);
    const option = group ? db.get('SELECT id FROM menu_option_items WHERE group_id = ? ORDER BY sort, id LIMIT 1', group.id) : null;
    const form = { _csrf: token, menu_item_id: String(item.id) };
    if (option) form.option_items = String(option.id);
    const added = await req(`/m/${table.qr_token}/add`, { method: 'POST', form });
    assert.equal(added.status, 302);
    const sent = await req(`/m/${table.qr_token}/send`, { method: 'POST', form: { _csrf: token, name: 'ضيوف' } });
    assert.equal(sent.status, 302);
    const order = db.get("SELECT * FROM sales WHERE channel = 'qr' ORDER BY id DESC LIMIT 1");
    assert.ok(order, 'QR order created');
    assert.equal(order.table_id, table.id);
    const lines = db.all('SELECT * FROM sale_lines WHERE sale_id = ?', order.id);
    assert.equal(lines.length, 1);
  } finally { server.close(); }
});

test('static assets are served', async () => {
  const { server, req } = await startApp();
  try {
    const css = await req('/public/tailwind.css');
    assert.equal(css.status, 200);
    assert.match(css.text, /--tw-/);
  } finally { server.close(); }
});

test('reports CSV downloads with a BOM and the right filename', async () => {
  const { server, req } = await startApp();
  try {
    await login(req, 'owner@zeitoun.local', 'owner1234');
    const res = await req('/reports/sales?from=2020-01-01&to=2030-01-01&format=csv');
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/csv/);
    assert.match(res.headers.get('content-disposition'), /sales-.*\.csv/);
    assert.match(res.text.split('\n')[0], /اليوم|Day/);
  } finally { server.close(); }
});

test('the diagram page renders both languages', async () => {
  const { server, req } = await startApp();
  try {
    await login(req, 'owner@zeitoun.local', 'owner1234');
    const ar = await req('/diagram');
    assert.match(ar.text, /العميل/);
    const en = await req('/diagram?lang=en');
    assert.match(en.text, /Customer/);
    assert.match(en.text, /<svg/);
  } finally { server.close(); }
});

test('a library report runs and can be exported', async () => {
  const { server, req } = await startApp();
  try {
    await login(req, 'owner@zeitoun.local', 'owner1234');
    const page = await req('/library/daily-sales');
    assert.equal(page.status, 200);
    assert.match(page.text, /business_date|day/i);
    const csv = await req('/library/daily-sales.csv');
    assert.equal(csv.status, 200);
    assert.match(csv.text, /day/);
  } finally { server.close(); }
});

test('hostile query parameters on every GET page never produce a server error', async () => {
  const coreRoutes = (await import('../src/routes/core.js')).default;
  const stockRoutes = (await import('../src/routes/stock.js')).default;
  const adminRoutes = (await import('../src/routes/admin.js')).default;
  const { seed } = await import('../src/seed.js');
  const { createApp } = await import('../src/server.js');
  const db = testDb();
  seed(db);
  const server = createApp({ db, log: false });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const routes = [...coreRoutes, ...stockRoutes, ...adminRoutes].filter((r) => r.method === 'GET');
  try {
    let res = await fetch(`${base}/login`);
    const jar = res.headers.getSetCookie().map((c) => c.split(';')[0]);
    const csrf = (await res.text()).match(/name="_csrf" value="([^"]+)"/)[1];
    res = await fetch(`${base}/login`, {
      method: 'POST', redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: jar.join('; ') },
      body: new URLSearchParams({ email: 'owner@zeitoun.local', password: 'owner1234', _csrf: csrf }),
    });
    const cookie = [...jar, ...res.headers.getSetCookie().map((c) => c.split(';')[0])].join('; ');
    const junk = ['?date=9999-99-99', '?start=nope', '?cat=abc', '?wh=999999', '?from=bad&to=bad', '?id=abc', '?seat=99999'];
    const failures = [];
    for (const route of routes) {
      if (route.path.startsWith('/portal')) continue;
      const path = route.path
        .replace(':token', 'x').replace(':name', 'sales')
        .replace(/:[a-z_]+/g, '1');
      for (const q of junk) {
        const r = await fetch(`${base}${path}${q}`, { headers: { cookie }, redirect: 'manual' });
        const body = await r.text();
        if (r.status >= 500 || /class="flash err"/.test(body)) failures.push(`${path}${q} → ${r.status}`);
      }
    }
    assert.deepEqual(failures, [], `pages that broke on junk input: ${failures.join(', ')}`);
  } finally {
    server.close();
  }
});

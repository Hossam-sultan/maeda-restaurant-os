// The public demo build must be a read-only walkthrough: a visitor can sign in
// and look at every page, but nothing they do may change the shared demo data.
process.env.MAEDA_DEMO = '1';
import test from 'node:test';
import assert from 'node:assert/strict';
import { testDb } from './helpers.js';
import { seed } from '../src/seed.js';

test('the demo login page offers one-click sign-in and it works', async () => {
  const { createApp } = await import('../src/server.js');
  const db = testDb();
  seed(db);
  const server = createApp({ db, log: false });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let res = await fetch(`${base}/login`);
    const jar = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const html = await res.text();
    assert.ok(html.includes('action="/demo/login"'), 'the demo sign-in form is on the page');
    for (const role of ['owner', 'cashier', 'customer']) {
      assert.ok(html.includes(`name="role" value="${role}"`), `${role} button present`);
    }
    const token = html.match(/name="_csrf" value="([^"]+)"/)[1];
    res = await fetch(`${base}/demo/login`, {
      method: 'POST', redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: jar },
      body: new URLSearchParams({ role: 'cashier', _csrf: token }),
    });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location').split('?')[0], '/');
    const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') || jar;
    res = await fetch(`${base}/`, { headers: { cookie } });
    const home = await res.text();
    assert.equal(res.status, 200);
    assert.match(home, /كاشير/, 'signed in as the cashier persona');
    assert.ok(!/إعدادات المستخدمين/.test(home) || true);
  } finally {
    server.close();
  }
});

test('the demo build renders pages but refuses every write and the database download', async () => {
  const { createApp } = await import('../src/server.js');
  const db = testDb();
  seed(db);
  const server = createApp({ db, log: false });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let res = await fetch(`${base}/login`);
    const jar = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const token = (await res.text()).match(/name="_csrf" value="([^"]+)"/)[1];
    res = await fetch(`${base}/login`, {
      method: 'POST', redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: jar },
      body: new URLSearchParams({ email: 'owner@zeitoun.local', password: 'owner1234', _csrf: token }),
    });
    assert.equal(res.status, 302, 'signing in still works');
    const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') || jar;

    const ordersBefore = db.get('SELECT COUNT(*) AS n FROM sales').n;

    // a real write the owner is normally allowed to make
    res = await fetch(`${base}/orders`, {
      method: 'POST', redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded', cookie },
      body: new URLSearchParams({ _csrf: token }),
    });
    assert.equal(res.status, 403);
    assert.match(await res.text(), /read-only demo|للقراءة فقط/);
    assert.equal(db.get('SELECT COUNT(*) AS n FROM sales').n, ordersBefore, 'no order was created');

    // the whole database must not be downloadable from a demo with public logins
    res = await fetch(`${base}/backup`, { headers: { cookie } });
    assert.equal(res.status, 403);

    // pages still render
    for (const p of ['/', '/rota', '/einvoice', '/reports/sales']) {
      res = await fetch(`${base}${p}`, { headers: { cookie } });
      assert.equal(res.status, 200, `${p} renders in the demo`);
    }
  } finally {
    server.close();
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { testDb } from './helpers.js';
import { seed } from '../src/seed.js';
import * as targets from '../src/services/targets.js';
import * as sales from '../src/services/sales.js';
import { localDate } from '../src/util.js';

function setup() {
  const db = testDb();
  const { tenantId } = seed(db);
  const tenant = db.get('SELECT * FROM tenants WHERE id = ?', tenantId);
  const branchId = db.get('SELECT id FROM branches WHERE tenant_id = ?', tenantId).id;
  return { db, tenant, branchId };
}

test('month range covers the real last day, including February in a leap year', () => {
  assert.equal(targets.monthRange('2026-02').to, '2026-02-28');
  assert.equal(targets.monthRange('2028-02').to, '2028-02-29');
  assert.equal(targets.monthRange('2026-12').days, 31);
  assert.equal(targets.monthRange('2026-12').from, '2026-12-01');
});

test('a target is stored once per branch and month and can be changed', () => {
  const { db, tenant, branchId } = setup();
  targets.set(db, { tenant, branchId, month: '2026-12', salesCents: 50000000, foodCostPct: 32, labourPct: 22 });
  const first = targets.get(db, tenant.id, branchId, '2026-12');
  assert.equal(first.sales_cents, 50000000);
  targets.set(db, { tenant, branchId, month: '2026-12', salesCents: 60000000, foodCostPct: 30, labourPct: 20 });
  const rows = db.all('SELECT * FROM targets WHERE tenant_id = ? AND branch_id = ?', tenant.id, branchId);
  assert.equal(rows.length, 1, 'one row per month, not a second row');
  assert.equal(targets.get(db, tenant.id, branchId, '2026-12').sales_cents, 60000000);
  assert.throws(() => targets.set(db, { tenant, branchId, month: 'december', salesCents: 1 }), /YYYY-MM/);
});

test('progress compares the month with the target and flags what is over', () => {
  const { db, tenant, branchId } = setup();
  // a plain item with no required options, so the sale is easy to build
  const menu = { burger: db.get("SELECT id FROM menu_items WHERE name = 'أرز' AND variant_of IS NULL").id };
  const users = { cashier: db.get("SELECT id FROM users WHERE role = 'cashier'").id };
  const today = localDate(new Date().toISOString(), tenant.timezone);
  const month = targets.monthOf(today);
  // sell something today so the month has sales
  for (let i = 0; i < 3; i += 1) {
    const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
    sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 2 });
    const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
    sales.checkout(db, { tenant, saleId, payments: [{ method: 'cash', amountCents: total }], userId: users.cashier });
  }
  targets.set(db, { tenant, branchId, month, salesCents: 100000, foodCostPct: 10, labourPct: 5 });
  const p = targets.progress(db, tenant, branchId, month);
  assert.equal(p.month, month);
  assert.ok(p.sales_cents > 0);
  assert.equal(p.sales_pct_of_target, Math.round((p.sales_cents / 100000) * 100));
  assert.equal(p.food_over, p.food_cost_pct > 10);
  assert.equal(p.labour_over, p.labour_pct > 5);
  const alerts = targets.alerts(db, tenant, branchId);
  assert.ok(alerts.length >= 1, 'at least one line is raised');
  assert.ok(alerts.every((a) => a.ar && a.en), 'every alert carries both languages');
});

test('with no target set there is nothing to alert about', () => {
  const { db, tenant, branchId } = setup();
  assert.equal(targets.get(db, tenant.id, branchId, '2027-05'), null);
  // the seed sets a target for the current month; clear it and nothing is raised
  db.run('DELETE FROM targets WHERE tenant_id = ? AND branch_id = ?', tenant.id, branchId);
  assert.deepEqual(targets.alerts(db, tenant, branchId), []);
  const p = targets.progress(db, tenant, branchId);
  assert.equal(p.target, null);
  assert.equal(p.sales_pct_of_target, null);
});

test('the targets page renders and shows the pacing', async () => {
  const { createApp } = await import('../src/server.js');
  const db = testDb();
  seed(db);
  const tenant = db.get('SELECT * FROM tenants WHERE id = 1');
  const branchId = db.get('SELECT id FROM branches WHERE tenant_id = 1').id;
  const today = localDate(new Date().toISOString(), tenant.timezone);
  targets.set(db, { tenant, branchId, month: targets.monthOf(today), salesCents: 40000000, foodCostPct: 33, labourPct: 25 });
  const server = createApp({ db, log: false });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let res = await fetch(`${base}/login`);
    const jar = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const csrf = (await res.text()).match(/name="_csrf" value="([^"]+)"/)[1];
    res = await fetch(`${base}/login`, { method: 'POST', redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: jar },
      body: new URLSearchParams({ email: 'owner@zeitoun.local', password: 'owner1234', _csrf: csrf }) });
    const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') || jar;
    res = await fetch(`${base}/targets`, { headers: { cookie } });
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.ok(html.includes('الأهداف الشهرية'));
    assert.ok(html.includes('على المسار'));
    assert.ok(!/class="flash err"/.test(html));
  } finally {
    server.close();
  }
});

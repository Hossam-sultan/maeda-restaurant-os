import test from 'node:test';
import assert from 'node:assert/strict';
import { testDb } from './helpers.js';
import { seed } from '../src/seed.js';
import * as reports from '../src/services/reports.js';
import { localDate, now, addDays } from '../src/util.js';

function setup() {
  const db = testDb();
  const { tenantId } = seed(db);
  const tenant = db.get('SELECT * FROM tenants WHERE id = ?', tenantId);
  const to = localDate(now(), tenant.timezone);
  const from = addDays(to, -6);
  return { db, tenant, from, to };
}

test('the week has its own totals and a previous week to compare against', () => {
  const { db, tenant, from, to } = setup();
  const w = reports.weeklySummary(db, tenant, { from, to });
  assert.equal(w.thisWeek.from, from);
  assert.equal(w.thisWeek.to, to);
  assert.ok(w.thisWeek.sales_cents > 0);
  assert.ok(w.thisWeek.orders > 0);
  assert.equal(w.lastWeek.to, addDays(from, -1));
  assert.ok(w.lastWeek.sales_cents >= 0);
});

test('net subtracts cost, labour, expenses, waste and returns', () => {
  const { db, tenant, from, to } = setup();
  const w = reports.weeklySummary(db, tenant, { from, to }).thisWeek;
  assert.equal(
    w.net_cents,
    w.sales_cents - w.returns_cents - w.cost_cents - w.labour_cents - w.expenses_cents - w.waste_cents,
  );
  assert.equal(w.food_cost_pct, Math.round((w.cost_cents / w.sales_cents) * 1000) / 10);
});

test('the pieces the owner acts on are all there', () => {
  const { db, tenant, from, to } = setup();
  const w = reports.weeklySummary(db, tenant, { from, to });
  assert.ok(Array.isArray(w.topItems));
  assert.ok(w.topItems.length > 0);
  assert.ok(w.topItems[0].revenue_cents >= w.topItems[w.topItems.length - 1].revenue_cents);
  assert.ok(Array.isArray(w.lowStock));
  assert.ok(Array.isArray(w.counts));
  assert.ok(Array.isArray(w.priceMoves));
  assert.ok(Array.isArray(w.wasteRows));
});

test('a period with no trading comes back as zeroes, not as an error', () => {
  const { db, tenant } = setup();
  const w = reports.weeklySummary(db, tenant, { from: '2020-01-01', to: '2020-01-07' });
  assert.equal(w.thisWeek.sales_cents, 0);
  assert.equal(w.thisWeek.net_cents, 0);
  assert.equal(w.thisWeek.food_cost_pct, 0);
  assert.equal(w.topItems.length, 0);
});

test('a branch filter narrows the week to that branch', () => {
  const { db, tenant, from, to } = setup();
  const all = reports.weeklySummary(db, tenant, { from, to }).thisWeek;
  const branch = db.get('SELECT id FROM branches WHERE tenant_id = ? ORDER BY id LIMIT 1', tenant.id).id;
  const one = reports.weeklySummary(db, tenant, { from, to, branchId: branch }).thisWeek;
  assert.ok(one.sales_cents <= all.sales_cents);
});

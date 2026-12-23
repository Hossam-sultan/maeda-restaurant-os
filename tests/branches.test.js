import test from 'node:test';
import assert from 'node:assert/strict';
import { testDb } from './helpers.js';
import { seed } from '../src/seed.js';
import * as reports from '../src/services/reports.js';
import * as targets from '../src/services/targets.js';
import { localDate, now } from '../src/util.js';

function setup() {
  const db = testDb();
  const { tenantId } = seed(db);
  const tenant = db.get('SELECT * FROM tenants WHERE id = ?', tenantId);
  const month = targets.monthOf(localDate(now(), tenant.timezone));
  const range = targets.monthRange(month);
  return { db, tenant, month, range };
}

test('every active branch gets a row, with a total that adds them up', () => {
  const { db, tenant, range } = setup();
  const data = reports.branchCompare(db, tenant, range.from, range.to);
  const active = db.get('SELECT COUNT(*) AS n FROM branches WHERE tenant_id = ? AND active = 1', tenant.id).n;
  assert.equal(data.rows.length, active);
  assert.ok(active >= 2);
  const sum = data.rows.reduce((a, r) => a + r.sales_cents, 0);
  assert.equal(data.total.sales_cents, sum);
  assert.equal(data.total.orders, data.rows.reduce((a, r) => a + r.orders, 0));
});

test('labour cost is per branch, not the whole tenant', () => {
  const { db, tenant, range } = setup();
  const data = reports.branchCompare(db, tenant, range.from, range.to);
  const labour = data.rows.map((r) => r.labour_cents);
  assert.ok(labour.every((c) => c > 0), 'each branch has its own staff cost');
  const all = reports.labourCost(db, tenant.id, range.from, range.to);
  assert.ok(all.cost_cents >= Math.max(...labour));
  assert.equal(data.total.labour_cents, labour.reduce((a, c) => a + c, 0));
});

test('the percentages are computed from that branch alone', () => {
  const { db, tenant, range } = setup();
  const data = reports.branchCompare(db, tenant, range.from, range.to);
  for (const r of data.rows) {
    if (!r.sales_cents) continue;
    assert.equal(r.food_cost_pct, Math.round((r.cost_cents / r.sales_cents) * 1000) / 10);
    assert.equal(r.labour_pct, Math.round((r.labour_cents / r.sales_cents) * 1000) / 10);
    assert.equal(r.net_cents, r.sales_cents - r.returns_cents - r.cost_cents - r.labour_cents - r.expenses_cents - r.waste_cents);
  }
});

test('a branch with no sales shows zeroes and does not break the total', () => {
  const { db, tenant, range } = setup();
  db.run("INSERT INTO branches (tenant_id, code, name, name_en, address, phone) VALUES (?,?,?,?,?,?)",
    tenant.id, 'NEW', 'فرع جديد', 'New branch', '', '');
  const data = reports.branchCompare(db, tenant, range.from, range.to);
  const fresh = data.rows.find((r) => r.code === 'NEW');
  assert.equal(fresh.sales_cents, 0);
  assert.equal(fresh.food_cost_pct, 0);
  assert.equal(fresh.net_cents, 0);
});

test('the monthly target rides along with the branch row', () => {
  const { db, tenant, month, range } = setup();
  const branch = db.get('SELECT id FROM branches WHERE tenant_id = ? ORDER BY id LIMIT 1', tenant.id).id;
  targets.set(db, { tenant, branchId: branch, month, salesCents: 5000000, foodCostPct: 30, labourPct: 20 });
  const row = reports.branchCompare(db, tenant, range.from, range.to).rows.find((r) => r.id === branch);
  assert.equal(row.target_sales_cents, 5000000);
  assert.equal(row.target_food_pct, 30);
});

test('an inactive branch is left out', () => {
  const { db, tenant, range } = setup();
  const branch = db.get('SELECT id FROM branches WHERE tenant_id = ? ORDER BY id LIMIT 1', tenant.id).id;
  db.run('UPDATE branches SET active = 0 WHERE id = ?', branch);
  const data = reports.branchCompare(db, tenant, range.from, range.to);
  assert.ok(!data.rows.some((r) => r.id === branch));
});

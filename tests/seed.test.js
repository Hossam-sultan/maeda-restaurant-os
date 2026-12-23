// The demo database is the first thing a buyer sees. It has to look like a
// restaurant that is run well: stock on the shelves, a shift in progress, and
// the low-stock case visible on purpose - and nothing that reads as a bug.
import test from 'node:test';
import assert from 'node:assert/strict';
import { testDb } from './helpers.js';
import { seed } from '../src/seed.js';
import { analytics } from '../src/services/analytics.js';

function setup() {
  const db = testDb();
  const { tenantId } = seed(db);
  const tenant = db.get('SELECT * FROM tenants WHERE id = ?', tenantId);
  return { db, tenant };
}

test('the seeded demo has no negative stock anywhere', () => {
  const { db, tenant } = setup();
  const negative = db.all(
    `SELECT sl.qty, s.name, w.name AS warehouse FROM stock_levels sl
       JOIN warehouses w ON w.id = sl.warehouse_id JOIN stock_items s ON s.id = sl.stock_item_id
      WHERE w.tenant_id = ? AND sl.qty < 0`, tenant.id,
  );
  assert.deepEqual(negative, [], `negative balances: ${JSON.stringify(negative)}`);
});

test('the low-stock case is still on show, and it is a short list', () => {
  const { db, tenant } = setup();
  const a = analytics(db, tenant, { days: 30 });
  assert.ok(a.stock.low.length >= 1, 'at least one item sits at its reorder level');
  assert.ok(a.stock.low.length <= 3, `the demo should not look starved: ${a.stock.low.length} items low`);
  for (const item of a.stock.low) {
    assert.ok(item.qty >= 0, `${item.name} is low but not negative`);
    assert.ok(item.qty <= item.reorder_level);
  }
});

test('the dashboard of a fresh demo shows no negative-stock alarm', () => {
  const { db, tenant } = setup();
  const a = analytics(db, tenant, { days: 30 });
  const negatives = a.alerts.filter((x) => /negative/i.test(x.en));
  assert.deepEqual(negatives, []);
  assert.ok(a.alerts.some((x) => /reorder/i.test(x.en)), 'the reorder alert is the one that should show');
});

test('a shift is open, so the drawer tile and the cash figures are real', () => {
  const { db, tenant } = setup();
  const a = analytics(db, tenant, { days: 30 });
  const openShift = db.get("SELECT * FROM shifts WHERE tenant_id = ? AND status = 'open' LIMIT 1", tenant.id);
  assert.ok(openShift, 'the demo opens a shift');
  assert.ok(a.today.expectedDrawer !== null && a.today.expectedDrawer !== undefined, 'the expected drawer is computed');
  assert.ok(!a.alerts.some((x) => /No shift is open/i.test(x.en)), 'no false "no shift open" alarm on the owner dashboard');
});

test('every branch that sells has stock on its shelves', () => {
  const { db, tenant } = setup();
  const branches = db.all('SELECT id, name FROM branches WHERE tenant_id = ? AND active = 1', tenant.id);
  assert.ok(branches.length >= 2);
  for (const b of branches) {
    const held = db.get(
      `SELECT COALESCE(SUM(sl.qty),0) AS t FROM stock_levels sl JOIN warehouses w ON w.id = sl.warehouse_id
        WHERE w.tenant_id = ? AND w.branch_id = ?`, tenant.id, b.id,
    ).t;
    assert.ok(held > 0, `${b.name} holds stock`);
  }
});

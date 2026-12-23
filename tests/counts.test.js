import test from 'node:test';
import assert from 'node:assert/strict';
import { testDb } from './helpers.js';
import { seed } from '../src/seed.js';
import * as inventory from '../src/services/inventory.js';

function setup() {
  const db = testDb();
  const { tenantId } = seed(db);
  const tenant = db.get('SELECT * FROM tenants WHERE id = ?', tenantId);
  const warehouseId = db.get('SELECT id FROM warehouses WHERE tenant_id = ? ORDER BY id LIMIT 1', tenantId).id;
  const items = db.all('SELECT id, cost_cents FROM stock_items WHERE tenant_id = ? ORDER BY id LIMIT 3', tenantId);
  return { db, tenant, tenantId, warehouseId, items };
}

function qty(db, warehouseId, itemId) {
  return db.get('SELECT qty FROM stock_levels WHERE warehouse_id = ? AND stock_item_id = ?', warehouseId, itemId)?.qty || 0;
}

test('a count keeps the system quantity, the counted one and the cost of the day', () => {
  const { db, tenant, tenantId, warehouseId, items } = setup();
  const before = qty(db, warehouseId, items[0].id);
  const id = inventory.countStock(db, {
    tenant, warehouseId, note: 'جرد تجربة',
    lines: [{ stockItemId: items[0].id, countedQty: before - 1 }],
  });
  const line = db.get('SELECT * FROM stock_count_lines WHERE count_id = ?', id);
  assert.equal(line.system_qty, before);
  assert.equal(line.counted_qty, before - 1);
  assert.equal(line.unit_cost_cents, items[0].cost_cents);
  // the balance moves to what was counted
  assert.equal(qty(db, warehouseId, items[0].id), before - 1);
});

test('the cost on a count line does not move when the item price changes later', () => {
  const { db, tenant, tenantId, warehouseId, items } = setup();
  const before = qty(db, warehouseId, items[0].id);
  const id = inventory.countStock(db, { tenant, warehouseId, lines: [{ stockItemId: items[0].id, countedQty: before - 2 }] });
  db.run('UPDATE stock_items SET cost_cents = cost_cents * 3 WHERE id = ?', items[0].id);
  const detail = inventory.countDetail(db, tenantId, id);
  assert.equal(detail.lines[0].unit_cost_cents, items[0].cost_cents);
  assert.equal(detail.totals.short, 2 * items[0].cost_cents);
});

test('the history totals the shortage and the surplus separately', () => {
  const { db, tenant, tenantId, warehouseId, items } = setup();
  const a = qty(db, warehouseId, items[0].id);
  const b = qty(db, warehouseId, items[1].id);
  const id = inventory.countStock(db, {
    tenant, warehouseId,
    lines: [
      { stockItemId: items[0].id, countedQty: a - 1 },
      { stockItemId: items[1].id, countedQty: b + 2 },
    ],
  });
  const detail = inventory.countDetail(db, tenantId, id);
  assert.equal(detail.totals.short, items[0].cost_cents);
  assert.equal(detail.totals.over, 2 * items[1].cost_cents);
  assert.equal(detail.totals.net, 2 * items[1].cost_cents - items[0].cost_cents);

  const row = inventory.counts(db, tenantId).find((c) => c.id === id);
  assert.equal(row.line_count, 2);
  assert.equal(row.off_count, 2);
  assert.equal(row.variance_cents, 2 * items[1].cost_cents - items[0].cost_cents);
  assert.equal(row.absolute_cents, 2 * items[1].cost_cents + items[0].cost_cents);
});

test('a count where everything matches reads as no difference', () => {
  const { db, tenant, tenantId, warehouseId, items } = setup();
  const id = inventory.countStock(db, {
    tenant, warehouseId,
    lines: items.map((i) => ({ stockItemId: i.id, countedQty: qty(db, warehouseId, i.id) })),
  });
  const row = inventory.counts(db, tenantId).find((c) => c.id === id);
  assert.equal(row.off_count, 0);
  assert.equal(row.variance_cents, 0);
});

test('history is newest first and a count from another tenant is not visible', () => {
  const { db, tenant, tenantId, warehouseId, items } = setup();
  const first = inventory.countStock(db, { tenant, warehouseId, lines: [{ stockItemId: items[0].id, countedQty: qty(db, warehouseId, items[0].id) }] });
  db.run("UPDATE stock_counts SET created_at = '2026-01-01T09:00:00' WHERE id = ?", first);
  const second = inventory.countStock(db, { tenant, warehouseId, lines: [{ stockItemId: items[0].id, countedQty: qty(db, warehouseId, items[0].id) }] });
  const rows = inventory.counts(db, tenantId);
  assert.equal(rows[0].id, second);
  assert.ok(rows.some((r) => r.id === first));
  assert.equal(inventory.countDetail(db, tenantId + 999, first), null);
});

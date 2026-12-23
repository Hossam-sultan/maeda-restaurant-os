import test from 'node:test';
import assert from 'node:assert/strict';
import { testDb } from './helpers.js';
import { seed } from '../src/seed.js';
import * as purchasing from '../src/services/purchasing.js';
import * as prices from '../src/services/prices.js';

function setup() {
  const db = testDb();
  const { tenantId } = seed(db);
  db.run('DELETE FROM supplier_prices'); // start from no price history
  const tenant = db.get('SELECT * FROM tenants WHERE id = ?', tenantId);
  const branchId = db.get('SELECT id FROM branches WHERE tenant_id = ?', tenantId).id;
  const supplierId = db.get('SELECT id FROM suppliers WHERE tenant_id = ?', tenantId).id;
  const item = db.get('SELECT id FROM stock_items WHERE tenant_id = ? AND active = 1', tenantId);
  return { db, tenant, branchId, supplierId, itemId: item.id };
}

function buy(db, { tenant, branchId, supplierId, itemId, cost, at }) {
  const purchaseId = purchasing.createPurchase(db, {
    tenant, branchId, supplierId,
    lines: [{ stockItemId: itemId, qty: 10, unitCostCents: cost }],
  });
  purchasing.receivePurchase(db, { tenant, purchaseId });
  // receivePurchase stamps "now"; pin the date so the ordering is testable
  db.run('UPDATE supplier_prices SET purchased_at = ? WHERE purchase_id = ?', at, purchaseId);
  return purchaseId;
}

test('receiving a purchase records what was paid, and only then', () => {
  const { db, tenant, branchId, supplierId, itemId } = setup();
  const purchaseId = purchasing.createPurchase(db, {
    tenant, branchId, supplierId,
    lines: [{ stockItemId: itemId, qty: 5, unitCostCents: 1200 }],
  });
  assert.equal(db.get('SELECT COUNT(*) AS n FROM supplier_prices WHERE purchase_id = ?', purchaseId).n, 0);
  purchasing.receivePurchase(db, { tenant, purchaseId });
  const rows = db.all('SELECT * FROM supplier_prices WHERE purchase_id = ?', purchaseId);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].unit_cost_cents, 1200);
  assert.equal(rows[0].supplier_id, supplierId);
  assert.equal(rows[0].stock_item_id, itemId);
});

test('the last price, the previous one and the change follow the purchase dates', () => {
  const { db, tenant, branchId, supplierId, itemId } = setup();
  buy(db, { tenant, branchId, supplierId, itemId, cost: 1000, at: '2026-11-02T10:00:00' });
  buy(db, { tenant, branchId, supplierId, itemId, cost: 1250, at: '2026-11-20T10:00:00' });
  const row = prices.itemPrices(db, tenant.id).find((r) => r.id === itemId);
  assert.equal(row.last_cents, 1250);
  assert.equal(row.previous_cents, 1000);
  assert.equal(row.change_cents, 250);
  assert.equal(row.change_pct, 25);
  assert.equal(row.purchases, 2);

  // a newer receipt at the old price turns the change negative again
  buy(db, { tenant, branchId, supplierId, itemId, cost: 900, at: '2026-12-01T10:00:00' });
  const after = prices.itemPrices(db, tenant.id).find((r) => r.id === itemId);
  assert.equal(after.last_cents, 900);
  assert.equal(after.previous_cents, 1250);
  assert.equal(after.change_cents, -350);
  assert.equal(after.change_pct, -28);
});

test('price history is newest first and names the supplier', () => {
  const { db, tenant, branchId, supplierId, itemId } = setup();
  buy(db, { tenant, branchId, supplierId, itemId, cost: 1000, at: '2026-11-02T10:00:00' });
  buy(db, { tenant, branchId, supplierId, itemId, cost: 1100, at: '2026-11-20T10:00:00' });
  const rows = prices.history(db, tenant.id, itemId);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].unit_cost_cents, 1100);
  assert.equal(rows[1].unit_cost_cents, 1000);
  assert.ok(rows[0].supplier_name);
});

test('items never bought do not appear, and a single purchase shows no change', () => {
  const { db, tenant, branchId, supplierId, itemId } = setup();
  const untouched = db.get(
    'SELECT id FROM stock_items WHERE tenant_id = ? AND active = 1 AND id != ? LIMIT 1', tenant.id, itemId,
  ).id;
  buy(db, { tenant, branchId, supplierId, itemId, cost: 700, at: '2026-12-01T10:00:00' });
  const rows = prices.itemPrices(db, tenant.id);
  assert.ok(!rows.some((r) => r.id === untouched));
  const row = rows.find((r) => r.id === itemId);
  assert.equal(row.previous_cents, null);
  assert.equal(row.change_cents, 0);
  assert.equal(prices.itemPrices(db, tenant.id, { onlyChanged: true }).length, 0);
});

test('a supplier buying on different dates keeps each price on its own receipt', () => {
  const { db, tenant, branchId, supplierId, itemId } = setup();
  purchasing.saveSupplier(db, tenant.id, { name: 'مورد تاني', phone: '01000000000' });
  const other = db.get("SELECT id FROM suppliers WHERE tenant_id = ? AND name = 'مورد تاني'", tenant.id).id;
  buy(db, { tenant, branchId, supplierId, itemId, cost: 1000, at: '2026-11-02T10:00:00' });
  buy(db, { tenant, branchId, supplierId: other, itemId, cost: 850, at: '2026-11-20T10:00:00' });
  const row = prices.itemPrices(db, tenant.id).find((r) => r.id === itemId);
  assert.equal(row.last_supplier, 'مورد تاني');
  assert.equal(row.cheapest_cents, 850);
  assert.equal(row.cheapest_supplier, 'مورد تاني');
});

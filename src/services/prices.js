// What we actually paid for each item, from whom, and when it changed. The
// average cost on the item is for costing; this is for the conversation with the
// supplier when the price moves.
import { now } from '../util.js';

export function recordPurchase(db, { tenantId, supplierId, purchaseId, lines, at }) {
  const stamp = at || now();
  for (const line of lines) {
    db.run(
      `INSERT INTO supplier_prices (tenant_id, supplier_id, stock_item_id, purchase_id, unit_cost_cents, purchased_at)
       VALUES (?,?,?,?,?,?)`,
      tenantId, supplierId, line.stock_item_id, purchaseId, line.unit_cost_cents, stamp,
    );
  }
}

// The price history of one item, newest first.
export function history(db, tenantId, stockItemId, limit = 50) {
  return db.all(
    `SELECT p.*, s.name AS supplier_name FROM supplier_prices p
       LEFT JOIN suppliers s ON s.id = p.supplier_id
      WHERE p.tenant_id = ? AND p.stock_item_id = ?
      ORDER BY p.purchased_at DESC, p.id DESC LIMIT ?`,
    tenantId, stockItemId, limit,
  );
}

// One row per item: the last price, the one before it, the change, and the
// cheapest supplier we have bought it from recently.
export function itemPrices(db, tenantId, { onlyChanged = false, limit = 200 } = {}) {
  const items = db.all(
    `SELECT i.id, i.name, i.unit, i.cost_cents,
            (SELECT COUNT(*) FROM supplier_prices p WHERE p.stock_item_id = i.id AND p.tenant_id = i.tenant_id) AS purchases
       FROM stock_items i
      WHERE i.tenant_id = ? AND i.active = 1
        AND EXISTS (SELECT 1 FROM supplier_prices p WHERE p.stock_item_id = i.id AND p.tenant_id = i.tenant_id)
      ORDER BY i.name LIMIT ?`,
    tenantId, limit,
  );
  const rows = items.map((item) => {
    const last = db.get(
      `SELECT p.unit_cost_cents, p.purchased_at, s.name AS supplier_name, p.supplier_id
         FROM supplier_prices p LEFT JOIN suppliers s ON s.id = p.supplier_id
        WHERE p.tenant_id = ? AND p.stock_item_id = ?
        ORDER BY p.purchased_at DESC, p.id DESC LIMIT 1`,
      tenantId, item.id,
    );
    const previous = db.get(
      `SELECT p.unit_cost_cents, p.purchased_at FROM supplier_prices p
        WHERE p.tenant_id = ? AND p.stock_item_id = ?
        ORDER BY p.purchased_at DESC, p.id DESC LIMIT 1 OFFSET 1`,
      tenantId, item.id,
    );
    const cheapest = db.get(
      `SELECT MIN(p.unit_cost_cents) AS price, s.name AS supplier_name FROM supplier_prices p
         LEFT JOIN suppliers s ON s.id = p.supplier_id
        WHERE p.tenant_id = ? AND p.stock_item_id = ?`,
      tenantId, item.id,
    );
    const change = previous ? last.unit_cost_cents - previous.unit_cost_cents : 0;
    return {
      id: item.id, name: item.name, unit: item.unit, average_cost_cents: item.cost_cents,
      purchases: item.purchases,
      last_cents: last?.unit_cost_cents ?? 0,
      last_at: last?.purchased_at || null,
      last_supplier: last?.supplier_name || '',
      previous_cents: previous?.unit_cost_cents ?? null,
      change_cents: change,
      change_pct: previous?.unit_cost_cents ? Math.round((change / previous.unit_cost_cents) * 1000) / 10 : 0,
      cheapest_cents: cheapest?.price ?? null,
      cheapest_supplier: cheapest?.supplier_name || '',
    };
  });
  return onlyChanged ? rows.filter((r) => r.change_cents !== 0) : rows;
}

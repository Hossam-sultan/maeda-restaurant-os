import { now, localDate, parseQty, userError } from '../util.js';
import { audit } from '../db.js';

export function businessDate(tenant) {
  return localDate(now(), tenant.timezone);
}

export function warehouses(db, tenantId, branchId = null) {
  if (branchId) return db.all('SELECT * FROM warehouses WHERE tenant_id = ? AND branch_id = ? ORDER BY kind, id', tenantId, branchId);
  return db.all(
    `SELECT w.*, b.name AS branch_name FROM warehouses w JOIN branches b ON b.id = w.branch_id
      WHERE w.tenant_id = ? ORDER BY b.id, w.kind, w.id`,
    tenantId,
  );
}

export function ensureLevel(db, warehouseId, stockItemId) {
  db.run('INSERT OR IGNORE INTO stock_levels (warehouse_id, stock_item_id, qty) VALUES (?,?,0)', warehouseId, stockItemId);
}

export function level(db, warehouseId, stockItemId) {
  const row = db.get('SELECT qty FROM stock_levels WHERE warehouse_id = ? AND stock_item_id = ?', warehouseId, stockItemId);
  return row ? row.qty : 0;
}

export function addMove(db, {
  tenantId, branchId, warehouseId, stockItemId, qty, kind, refType = '', refId = null,
  unitCostCents = 0, note = '', userId = null, date = null, tenant = null,
}) {
  const q = parseQty(qty);
  if (q === 0) return null;
  ensureLevel(db, warehouseId, stockItemId);
  db.run('UPDATE stock_levels SET qty = ROUND(qty + ?, 3) WHERE warehouse_id = ? AND stock_item_id = ?', q, warehouseId, stockItemId);
  const ts = now();
  const bd = date || (tenant ? businessDate(tenant) : localDate(ts));
  const r = db.run(
    `INSERT INTO stock_moves (tenant_id, branch_id, warehouse_id, stock_item_id, qty, kind, ref_type, ref_id, unit_cost_cents, note, user_id, business_date, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    tenantId, branchId, warehouseId, stockItemId, q, kind, refType, refId, unitCostCents, note, userId, bd, ts,
  );
  return Number(r.lastInsertRowid);
}

export function itemStock(db, tenantId, stockItemId) {
  const row = db.get(
    `SELECT COALESCE(SUM(sl.qty),0) AS qty FROM stock_levels sl
       JOIN warehouses w ON w.id = sl.warehouse_id
      WHERE w.tenant_id = ? AND sl.stock_item_id = ?`,
    tenantId, stockItemId,
  );
  return row ? row.qty : 0;
}

export function levelsByItem(db, tenantId, branchId = null) {
  const params = [tenantId];
  let where = 'w.tenant_id = ?';
  if (branchId) { where += ' AND w.branch_id = ?'; params.push(branchId); }
  const rows = db.all(
    `SELECT s.id, s.name, s.name_en, s.unit, s.cost_cents, s.reorder_level, s.sku,
            ROUND(COALESCE(SUM(sl.qty),0), 3) AS qty,
            SUM(CASE WHEN sl.qty < 0 THEN 1 ELSE 0 END) AS negative_warehouses
       FROM stock_items s
       LEFT JOIN stock_levels sl ON sl.stock_item_id = s.id
       LEFT JOIN warehouses w ON w.id = sl.warehouse_id AND ${where}
      WHERE s.tenant_id = ? AND s.active = 1
      GROUP BY s.id
      ORDER BY (COALESCE(SUM(sl.qty),0) * s.cost_cents) DESC, s.name`,
    ...params, tenantId,
  );
  return rows.map((r) => ({ ...r, value_cents: Math.round(r.qty * r.cost_cents) }));
}

export function lowStock(db, tenantId) {
  return levelsByItem(db, tenantId).filter((r) => r.qty <= r.reorder_level);
}

export function stockValuation(db, tenantId) {
  const rows = db.all(
    `SELECT w.id AS warehouse_id, w.name AS warehouse, b.name AS branch, s.name AS item, s.unit,
            sl.qty, s.cost_cents, ROUND(sl.qty * s.cost_cents) AS value_cents
       FROM stock_levels sl
       JOIN warehouses w ON w.id = sl.warehouse_id
       JOIN branches b ON b.id = w.branch_id
       JOIN stock_items s ON s.id = sl.stock_item_id
      WHERE w.tenant_id = ? AND sl.qty <> 0
      ORDER BY value_cents DESC`,
    tenantId,
  );
  const total = rows.reduce((a, r) => a + r.value_cents, 0);
  return { rows, total };
}

export function createTransfer(db, { tenant, fromWarehouseId, toWarehouseId, lines, note = '', userId = null }) {
  if (fromWarehouseId === toWarehouseId) throw new Error('same warehouse');
  const clean = lines.filter((l) => parseQty(l.qty) > 0);
  if (!clean.length) throw new Error('no lines');
  for (const l of clean) {
    const have = level(db, fromWarehouseId, l.stockItemId);
    if (have < parseQty(l.qty)) {
      const item = db.get('SELECT name FROM stock_items WHERE id = ?', l.stockItemId);
      throw userError(`الكمية غير كافية: ${item?.name ?? l.stockItemId} (متاح ${have})`, `Not enough stock: ${item?.name ?? l.stockItemId} (${have} available)`);
    }
  }
  const from = db.get('SELECT * FROM warehouses WHERE id = ?', fromWarehouseId);
  const to = db.get('SELECT * FROM warehouses WHERE id = ?', toWarehouseId);
  return db.tx(() => {
    const ts = now();
    const r = db.run(
      'INSERT INTO transfers (tenant_id, from_warehouse_id, to_warehouse_id, status, note, created_by, created_at) VALUES (?,?,?,?,?,?,?)',
      tenant.id, fromWarehouseId, toWarehouseId, 'sent', note, userId, ts,
    );
    const id = Number(r.lastInsertRowid);
    for (const l of clean) {
      const q = parseQty(l.qty);
      db.run('INSERT INTO transfer_lines (transfer_id, stock_item_id, qty) VALUES (?,?,?)', id, l.stockItemId, q);
      addMove(db, {
        tenantId: tenant.id, branchId: from.branch_id, warehouseId: fromWarehouseId, stockItemId: l.stockItemId,
        qty: -q, kind: 'transfer_out', refType: 'transfer', refId: id, note, userId, tenant,
      });
    }
    audit(db, { tenantId: tenant.id, userId, action: 'transfer.create', entity: 'transfer', entityId: id, detail: `${from.name} → ${to.name}` });
    return id;
  });
}

export function receiveTransfer(db, { tenant, transferId, userId = null }) {
  const t = db.get('SELECT * FROM transfers WHERE id = ? AND tenant_id = ?', transferId, tenant.id);
  if (!t) throw new Error('transfer not found');
  if (t.status !== 'sent') throw new Error('transfer is not awaiting receipt');
  const to = db.get('SELECT * FROM warehouses WHERE id = ?', t.to_warehouse_id);
  const lines = db.all('SELECT * FROM transfer_lines WHERE transfer_id = ?', transferId);
  return db.tx(() => {
    for (const l of lines) {
      addMove(db, {
        tenantId: tenant.id, branchId: to.branch_id, warehouseId: to.id, stockItemId: l.stock_item_id,
        qty: l.qty, kind: 'transfer_in', refType: 'transfer', refId: transferId, note: t.note, userId, tenant,
      });
    }
    db.run('UPDATE transfers SET status = ?, received_at = ? WHERE id = ?', 'received', now(), transferId);
    audit(db, { tenantId: tenant.id, userId, action: 'transfer.receive', entity: 'transfer', entityId: transferId });
    return true;
  });
}

export function countStock(db, { tenant, warehouseId, lines, note = '', userId = null }) {
  const wh = db.get('SELECT * FROM warehouses WHERE id = ? AND tenant_id = ?', warehouseId, tenant.id);
  if (!wh) throw new Error('warehouse not found');
  const clean = lines.filter((l) => l.countedQty !== '' && l.countedQty !== null && Number.isFinite(Number(l.countedQty)));
  if (!clean.length) throw new Error('no counted lines');
  return db.tx(() => {
    const ts = now();
    const r = db.run(
      'INSERT INTO stock_counts (tenant_id, warehouse_id, status, note, user_id, created_at) VALUES (?,?,?,?,?,?)',
      tenant.id, warehouseId, 'closed', note, userId, ts,
    );
    const id = Number(r.lastInsertRowid);
    for (const l of clean) {
      const system = level(db, warehouseId, l.stockItemId);
      const counted = parseQty(l.countedQty);
      const item = db.get('SELECT cost_cents FROM stock_items WHERE id = ?', l.stockItemId);
      db.run(
        'INSERT INTO stock_count_lines (count_id, stock_item_id, system_qty, counted_qty, unit_cost_cents) VALUES (?,?,?,?,?)',
        id, l.stockItemId, system, counted, item?.cost_cents ?? 0,
      );
      const diff = Math.round((counted - system) * 1000) / 1000;
      if (diff !== 0) {
        addMove(db, {
          tenantId: tenant.id, branchId: wh.branch_id, warehouseId, stockItemId: l.stockItemId,
          // i18n-exempt: the default note stored on a count movement, not interface text
          qty: diff, kind: 'count', refType: 'count', refId: id, note: note || 'جرد', userId, tenant,
        });
      }
    }
    db.run('UPDATE stock_counts SET closed_at = ? WHERE id = ?', ts, id);
    audit(db, { tenantId: tenant.id, userId, action: 'stock.count', entity: 'stock_count', entityId: id });
    return id;
  });
}

// Every count we have ever closed, newest first, with what it cost. The lines
// keep the unit cost as it was on the day of the count, so a price change
// later never rewrites the value of an old shortage.
export function counts(db, tenantId, { limit = 60 } = {}) {
  const rows = db.all(
    `SELECT c.*, w.name AS warehouse, b.name AS branch, u.name AS user_name,
            (SELECT COUNT(*) FROM stock_count_lines l WHERE l.count_id = c.id) AS line_count,
            (SELECT COUNT(*) FROM stock_count_lines l WHERE l.count_id = c.id
               AND ROUND(l.counted_qty - l.system_qty, 3) != 0) AS off_count,
            (SELECT COALESCE(SUM((l.counted_qty - l.system_qty) * l.unit_cost_cents), 0)
               FROM stock_count_lines l WHERE l.count_id = c.id) AS variance_cents,
            (SELECT COALESCE(SUM(ABS(l.counted_qty - l.system_qty) * l.unit_cost_cents), 0)
               FROM stock_count_lines l WHERE l.count_id = c.id) AS absolute_cents
       FROM stock_counts c
       LEFT JOIN warehouses w ON w.id = c.warehouse_id
       LEFT JOIN branches b ON b.id = w.branch_id
       LEFT JOIN users u ON u.id = c.user_id
      WHERE c.tenant_id = ?
      ORDER BY c.created_at DESC, c.id DESC LIMIT ?`,
    tenantId, limit,
  );
  return rows.map((r) => ({ ...r, variance_cents: Math.round(r.variance_cents), absolute_cents: Math.round(r.absolute_cents) }));
}

// One count in full: every counted line with the system quantity, what was
// found, the difference and what that difference was worth.
export function countDetail(db, tenantId, countId) {
  const count = db.get(
    `SELECT c.*, w.name AS warehouse, b.name AS branch, u.name AS user_name
       FROM stock_counts c
       LEFT JOIN warehouses w ON w.id = c.warehouse_id
       LEFT JOIN branches b ON b.id = w.branch_id
       LEFT JOIN users u ON u.id = c.user_id
      WHERE c.id = ? AND c.tenant_id = ?`,
    countId, tenantId,
  );
  if (!count) return null;
  const lines = db.all(
    `SELECT l.*, s.name AS item_name, s.unit,
            ROUND(l.counted_qty - l.system_qty, 3) AS diff_qty,
            ROUND((l.counted_qty - l.system_qty) * l.unit_cost_cents) AS diff_cents
       FROM stock_count_lines l LEFT JOIN stock_items s ON s.id = l.stock_item_id
      WHERE l.count_id = ?
      ORDER BY ABS(l.counted_qty - l.system_qty) DESC, s.name`,
    countId,
  );
  const totals = lines.reduce((a, l) => ({
    short: a.short + (l.diff_qty < 0 ? -l.diff_cents : 0),
    over: a.over + (l.diff_qty > 0 ? l.diff_cents : 0),
  }), { short: 0, over: 0 });
  return { count, lines, totals: { ...totals, net: totals.over - totals.short } };
}

export function recordWaste(db, { tenant, warehouseId, stockItemId, qty, reason = '', userId = null }) {
  const wh = db.get('SELECT * FROM warehouses WHERE id = ? AND tenant_id = ?', warehouseId, tenant.id);
  if (!wh) throw new Error('warehouse not found');
  const item = db.get('SELECT * FROM stock_items WHERE id = ? AND tenant_id = ?', stockItemId, tenant.id);
  if (!item) throw new Error('item not found');
  const q = parseQty(qty);
  if (q <= 0) throw new Error('qty must be positive');
  const id = addMove(db, {
    tenantId: tenant.id, branchId: wh.branch_id, warehouseId, stockItemId, qty: -q,
    kind: 'waste', refType: 'waste', unitCostCents: item.cost_cents, note: reason, userId, tenant,
  });
  audit(db, { tenantId: tenant.id, userId, action: 'stock.waste', entity: 'stock_move', entityId: id, detail: `${item.name} × ${q}` });
  return id;
}

export function movesFeed(db, tenantId, { itemId = null, branchId = null, limit = 100 } = {}) {
  const params = [tenantId];
  let where = 'm.tenant_id = ?';
  if (itemId) { where += ' AND m.stock_item_id = ?'; params.push(itemId); }
  if (branchId) { where += ' AND m.branch_id = ?'; params.push(branchId); }
  return db.all(
    `SELECT m.*, s.name AS item_name, s.unit, w.name AS warehouse, b.name AS branch, u.name AS user_name
       FROM stock_moves m
       JOIN stock_items s ON s.id = m.stock_item_id
       JOIN warehouses w ON w.id = m.warehouse_id
       JOIN branches b ON b.id = m.branch_id
       LEFT JOIN users u ON u.id = m.user_id
      WHERE ${where}
      ORDER BY m.id DESC LIMIT ?`,
    ...params, limit,
  );
}

export function deadStock(db, tenantId, days = 30) {
  const cutoff = new Date(Date.now() - days * 86400000).toISOString();
  return db.all(
    `SELECT * FROM (
       SELECT s.id, s.name, s.unit, s.cost_cents,
              ROUND(COALESCE((SELECT SUM(sl.qty) FROM stock_levels sl JOIN warehouses w ON w.id = sl.warehouse_id WHERE w.tenant_id = s.tenant_id AND sl.stock_item_id = s.id), 0), 3) AS qty,
              (SELECT MAX(m.created_at) FROM stock_moves m WHERE m.stock_item_id = s.id AND m.kind IN ('sale','waste')) AS last_used
         FROM stock_items s
        WHERE s.tenant_id = ? AND s.active = 1
     ) WHERE qty > 0 AND (last_used IS NULL OR last_used < ?)
     ORDER BY qty * cost_cents DESC`,
    tenantId, cutoff,
  );
}

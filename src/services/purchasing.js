import { now, localDate, parseQty, userError } from '../util.js';
import { audit, nextNumber, branchWarehouse } from '../db.js';
import { addMove, itemStock } from './inventory.js';
import { recordPurchase } from './prices.js';

export function suppliers(db, tenantId, search = '') {
  const params = [tenantId];
  let where = 's.tenant_id = ? AND s.active = 1';
  if (search) { where += ' AND (s.name LIKE ? OR s.phone LIKE ?)'; params.push(`%${search}%`, `%${search}%`); }
  return db.all(
    `SELECT s.*,
            s.opening_balance_cents + COALESCE((SELECT SUM(p.total_cents) FROM purchases p WHERE p.supplier_id = s.id AND p.status = 'received'),0)
              - COALESCE((SELECT SUM(pay.amount_cents) FROM supplier_payments pay WHERE pay.supplier_id = s.id),0) AS balance_cents
       FROM suppliers s WHERE ${where} ORDER BY balance_cents DESC, s.name`,
    ...params,
  );
}

export function supplier(db, tenantId, id) {
  return db.get('SELECT * FROM suppliers WHERE id = ? AND tenant_id = ?', id, tenantId);
}

export function saveSupplier(db, tenantId, data) {
  const opening = data.opening_balance_cents !== undefined ? Number(data.opening_balance_cents) : 0;
  if (data.id) {
    db.run('UPDATE suppliers SET name=?, phone=?, email=?, notes=?, opening_balance_cents=?, active=? WHERE id=? AND tenant_id=?',
      data.name, data.phone || '', data.email || '', data.notes || '', opening, data.active === '0' ? 0 : 1, data.id, tenantId);
    return Number(data.id);
  }
  const r = db.run('INSERT INTO suppliers (tenant_id, name, phone, email, notes, opening_balance_cents, active, created_at) VALUES (?,?,?,?,?,?,1,?)',
    tenantId, data.name, data.phone || '', data.email || '', data.notes || '', opening, now());
  return Number(r.lastInsertRowid);
}

export function supplierBalance(db, tenantId, supplierId) {
  const s = supplier(db, tenantId, supplierId);
  if (!s) throw new Error('supplier not found');
  const purchased = db.get("SELECT COALESCE(SUM(total_cents),0) AS t FROM purchases WHERE supplier_id = ? AND status = 'received'", supplierId).t;
  const paid = db.get('SELECT COALESCE(SUM(amount_cents),0) AS t FROM supplier_payments WHERE supplier_id = ?', supplierId).t;
  return s.opening_balance_cents + purchased - paid;
}

export function purchases(db, tenantId, { supplierId = null, status = null, limit = 100 } = {}) {
  const params = [tenantId];
  const where = ['p.tenant_id = ?'];
  if (supplierId) { where.push('p.supplier_id = ?'); params.push(supplierId); }
  if (status) { where.push('p.status = ?'); params.push(status); }
  return db.all(
    `SELECT p.*, s.name AS supplier_name, b.name AS branch_name
       FROM purchases p JOIN suppliers s ON s.id = p.supplier_id JOIN branches b ON b.id = p.branch_id
      WHERE ${where.join(' AND ')} ORDER BY p.id DESC LIMIT ?`,
    ...params, limit,
  );
}

export function purchaseLines(db, purchaseId) {
  return db.all(
    `SELECT pl.*, s.name AS item_name, s.unit FROM purchase_lines pl JOIN stock_items s ON s.id = pl.stock_item_id
      WHERE pl.purchase_id = ? ORDER BY pl.id`,
    purchaseId,
  );
}

export function createPurchase(db, { tenant, branchId, supplierId, lines = [], taxRate = null, orderDate = null, notes = '', userId = null }) {
  const sup = supplier(db, tenant.id, supplierId);
  if (!sup) throw new Error('supplier not found');
  const clean = lines
    .map((l) => ({ stockItemId: Number(l.stockItemId), qty: parseQty(l.qty), unitCostCents: Math.round(Number(l.unitCostCents || 0)) }))
    .filter((l) => l.stockItemId && l.qty > 0);
  if (!clean.length) throw new Error('no lines');
  for (const l of clean) {
    const item = db.get('SELECT id FROM stock_items WHERE id = ? AND tenant_id = ?', l.stockItemId, tenant.id);
    if (!item) throw new Error('stock item not found');
  }
  const subtotal = clean.reduce((a, l) => a + Math.round(l.qty * l.unitCostCents), 0);
  const rate = taxRate === null || taxRate === undefined ? tenant.tax_rate : Number(taxRate);
  const tax = Math.round((subtotal * rate) / 100);
  return db.tx(() => {
    const number = nextNumber(db, tenant.id, 'purchase', 'PO-');
    const ts = now();
    const r = db.run(
      `INSERT INTO purchases (tenant_id, branch_id, supplier_id, number, status, order_date, subtotal_cents, tax_cents, total_cents, notes, created_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      tenant.id, branchId, supplierId, number, 'ordered', orderDate || localDate(ts, tenant.timezone), subtotal, tax, subtotal + tax, notes, userId, ts,
    );
    const id = Number(r.lastInsertRowid);
    for (const l of clean) {
      db.run('INSERT INTO purchase_lines (purchase_id, stock_item_id, qty, unit_cost_cents, line_total_cents) VALUES (?,?,?,?,?)',
        id, l.stockItemId, l.qty, l.unitCostCents, Math.round(l.qty * l.unitCostCents));
    }
    audit(db, { tenantId: tenant.id, userId, action: 'purchase.create', entity: 'purchase', entityId: id, detail: `${number} ${sup.name}` });
    return id;
  });
}

export function receivePurchase(db, { tenant, purchaseId, userId = null, warehouseId = null }) {
  const p = db.get('SELECT * FROM purchases WHERE id = ? AND tenant_id = ?', purchaseId, tenant.id);
  if (!p) throw new Error('purchase not found');
  if (p.status === 'received') return true;
  if (p.status === 'canceled') throw new Error('purchase is canceled');
  const wh = warehouseId
    ? db.get('SELECT * FROM warehouses WHERE id = ? AND tenant_id = ?', warehouseId, tenant.id)
    : branchWarehouse(db, tenant.id, p.branch_id, 'main');
  if (!wh) throw new Error('warehouse not found');
  const lines = db.all('SELECT * FROM purchase_lines WHERE purchase_id = ?', purchaseId);
  return db.tx(() => {
    for (const l of lines) {
      const before = itemStock(db, tenant.id, l.stock_item_id);
      const item = db.get('SELECT * FROM stock_items WHERE id = ?', l.stock_item_id);
      const newQty = before + l.qty;
      const newCost = newQty > 0
        ? Math.round(((Math.max(before, 0) * item.cost_cents) + (l.qty * l.unit_cost_cents)) / (Math.max(before, 0) + l.qty))
        : l.unit_cost_cents;
      db.run('UPDATE stock_items SET cost_cents = ? WHERE id = ?', newCost, item.id);
      addMove(db, {
        tenantId: tenant.id, branchId: p.branch_id, warehouseId: wh.id, stockItemId: l.stock_item_id,
        qty: l.qty, kind: 'purchase', refType: 'purchase', refId: p.id, unitCostCents: l.unit_cost_cents,
        note: p.number, userId, tenant,
      });
    }
    recordPurchase(db, { tenantId: tenant.id, supplierId: p.supplier_id, purchaseId, lines, at: now() });
    db.run("UPDATE purchases SET status='received', received_at=? WHERE id=?", now(), purchaseId);
    audit(db, { tenantId: tenant.id, userId, action: 'purchase.receive', entity: 'purchase', entityId: purchaseId, detail: p.number });
    return true;
  });
}

export function cancelPurchase(db, { tenant, purchaseId, userId = null }) {
  const p = db.get('SELECT * FROM purchases WHERE id = ? AND tenant_id = ?', purchaseId, tenant.id);
  if (!p) throw new Error('purchase not found');
  if (p.status === 'received') throw userError('لا يمكن إلغاء أمر تم استلامه', 'A received purchase order cannot be cancelled');
  db.run("UPDATE purchases SET status='canceled' WHERE id=?", purchaseId);
  audit(db, { tenantId: tenant.id, userId, action: 'purchase.cancel', entity: 'purchase', entityId: purchaseId });
  return true;
}

export function paySupplier(db, { tenant, supplierId, amountCents, method = 'cash', purchaseId = null, note = '', userId = null }) {
  const sup = supplier(db, tenant.id, supplierId);
  if (!sup) throw new Error('supplier not found');
  const amount = Math.round(Number(amountCents));
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('amount must be positive');
  const ts = now();
  const shift = method === 'cash' ? db.get("SELECT * FROM shifts WHERE branch_id = ? AND status='open' ORDER BY id DESC LIMIT 1", db.get('SELECT branch_id FROM users WHERE id = ?', userId)?.branch_id ?? 0) : null;
  const r = db.run(
    `INSERT INTO supplier_payments (tenant_id, supplier_id, purchase_id, amount_cents, method, note, shift_id, user_id, business_date, paid_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    tenant.id, supplierId, purchaseId, amount, method, note, shift?.id ?? null, userId, localDate(ts, tenant.timezone), ts,
  );
  audit(db, { tenantId: tenant.id, userId, action: 'supplier.pay', entity: 'supplier', entityId: supplierId, detail: String(amount) });
  return Number(r.lastInsertRowid);
}

export function supplierPayments(db, supplierId, limit = 100) {
  return db.all('SELECT * FROM supplier_payments WHERE supplier_id = ? ORDER BY id DESC LIMIT ?', supplierId, limit);
}

/** FIFO aging of what we owe suppliers, based on received purchases. */
export function payablesAging(db, tenantId, asOf = localDate(now())) {
  const rows = db.all(
    `SELECT p.id, p.supplier_id, p.number, p.received_at, p.total_cents, s.name AS supplier_name
       FROM purchases p JOIN suppliers s ON s.id = p.supplier_id
      WHERE p.tenant_id = ? AND p.status = 'received' ORDER BY p.received_at, p.id`,
    tenantId,
  );
  const payments = db.all('SELECT supplier_id, amount_cents FROM supplier_payments WHERE tenant_id = ? ORDER BY id', tenantId);
  const paidBySupplier = new Map();
  for (const p of payments) paidBySupplier.set(p.supplier_id, (paidBySupplier.get(p.supplier_id) || 0) + p.amount_cents);
  const out = [];
  const seen = new Set();
  for (const row of rows) {
    if (!seen.has(row.supplier_id)) { seen.add(row.supplier_id); }
  }
  for (const supplierId of seen) {
    const list = rows.filter((r) => r.supplier_id === supplierId);
    let paid = paidBySupplier.get(supplierId) || 0;
    const sup = db.get('SELECT name, opening_balance_cents FROM suppliers WHERE id = ?', supplierId);
    let opening = sup.opening_balance_cents;
    if (opening > 0) {
      const take = Math.min(opening, paid);
      opening -= take;
      paid -= take;
      if (opening > 0) {
        // i18n-exempt: a label stored on the opening-balance row of a supplier statement
    out.push({ supplier_id: supplierId, supplier_name: sup.name, number: 'رصيد افتتاحي', date: null, b0_30: opening, b31_60: 0, b61_90: 0, b90p: 0, total: opening });
      }
    }
    for (const p of list) {
      let open = p.total_cents;
      const take = Math.min(open, paid);
      open -= take;
      paid -= take;
      if (open <= 0) continue;
      const age = Math.floor((new Date(asOf) - new Date(p.received_at || asOf)) / 86400000);
      const buckets = { b0_30: 0, b31_60: 0, b61_90: 0, b90p: 0 };
      if (age <= 30) buckets.b0_30 = open;
      else if (age <= 60) buckets.b31_60 = open;
      else if (age <= 90) buckets.b61_90 = open;
      else buckets.b90p = open;
      out.push({ supplier_id: supplierId, supplier_name: p.supplier_name, number: p.number, date: p.received_at, ...buckets, total: open });
    }
  }
  return out.sort((a, b) => b.total - a.total);
}

export function totalPayables(db, tenantId) {
  return db.all('SELECT id FROM suppliers WHERE tenant_id = ? AND active = 1', tenantId)
    .reduce((a, s) => a + supplierBalance(db, tenantId, s.id), 0);
}

import { now, localDate, parseMoney, addDays } from '../util.js';
import { audit } from '../db.js';

export function balance(db, customerId) {
  const row = db.get('SELECT COALESCE(SUM(amount_cents),0) AS b FROM customer_ledger WHERE customer_id = ?', customerId);
  return row?.b ?? 0;
}

export function addLedger(db, { tenantId, customerId, kind, amountCents, saleId = null, returnId = null, note = '', date }) {
  const ts = now();
  const r = db.run(
    `INSERT INTO customer_ledger (tenant_id, customer_id, kind, amount_cents, sale_id, return_id, note, business_date, created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    tenantId, customerId, kind, amountCents, saleId, returnId, note, date || localDate(ts), ts,
  );
  return Number(r.lastInsertRowid);
}

export function customers(db, tenantId, search = '') {
  const params = [tenantId];
  let where = 'c.tenant_id = ? AND c.active = 1';
  if (search) { where += ' AND (c.name LIKE ? OR c.phone LIKE ?)'; params.push(`%${search}%`, `%${search}%`); }
  return db.all(
    `SELECT c.*, c.points AS points, COALESCE((SELECT SUM(l.amount_cents) FROM customer_ledger l WHERE l.customer_id = c.id),0) AS balance_cents,
            (SELECT COUNT(*) FROM sales s WHERE s.customer_id = c.id AND s.status = 'paid') AS orders_count
       FROM customers c WHERE ${where} ORDER BY balance_cents DESC, c.name`,
    ...params,
  );
}

export function customer(db, tenantId, id) {
  return db.get('SELECT * FROM customers WHERE id = ? AND tenant_id = ?', id, tenantId);
}

export function saveCustomer(db, tenantId, data) {
  const limit = data.credit_limit_cents !== undefined ? Number(data.credit_limit_cents) : parseMoney(data.credit_limit);
  if (data.id) {
    db.run(
      'UPDATE customers SET name=?, phone=?, email=?, address=?, credit_limit_cents=?, tax_number=?, notes=?, active=? WHERE id=? AND tenant_id=?',
      data.name, data.phone || '', data.email || '', data.address || '', limit, data.tax_number || '', data.notes || '',
      data.active === '0' ? 0 : 1, data.id, tenantId,
    );
    return Number(data.id);
  }
  const r = db.run(
    'INSERT INTO customers (tenant_id, name, phone, email, address, credit_limit_cents, tax_number, notes, active, created_at) VALUES (?,?,?,?,?,?,?,?,1,?)',
    tenantId, data.name, data.phone || '', data.email || '', data.address || '', limit, data.tax_number || '', data.notes || '', now(),
  );
  return Number(r.lastInsertRowid);
}

export function statement(db, customerId, limit = 200) {
  return db.all(
    `SELECT l.*, s.number AS sale_number FROM customer_ledger l LEFT JOIN sales s ON s.id = l.sale_id
      WHERE l.customer_id = ? ORDER BY l.id DESC LIMIT ?`,
    customerId, limit,
  );
}

export function receivePayment(db, { tenant, customerId, amountCents, method = 'cash', note = '', userId = null, shiftId = null }) {
  const cust = customer(db, tenant.id, customerId);
  if (!cust) throw new Error('customer not found');
  if (!Number.isFinite(amountCents) || amountCents <= 0) throw new Error('amount must be positive');
  return db.tx(() => {
    const ts = now();
    const bd = localDate(ts, tenant.timezone);
    addLedger(db, { tenantId: tenant.id, customerId, kind: 'payment', amountCents: -amountCents, note, date: bd });
    const r = db.run(
      `INSERT INTO payments (tenant_id, sale_id, customer_id, method, amount_cents, reference, shift_id, user_id, business_date, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      tenant.id, null, customerId, method, amountCents, note, shiftId, userId, bd, ts,
    );
    audit(db, { tenantId: tenant.id, userId, action: 'customer.payment', entity: 'customer', entityId: customerId, detail: String(amountCents) });
    return Number(r.lastInsertRowid);
  });
}

/** FIFO aging of what customers owe. */
export function receivablesAging(db, tenantId, asOf = localDate(now())) {
  const rows = db.all(
    `SELECT l.customer_id, l.amount_cents, l.business_date FROM customer_ledger l
      WHERE l.tenant_id = ? ORDER BY l.id`,
    tenantId,
  );
  const byCustomer = new Map();
  for (const r of rows) {
    if (!byCustomer.has(r.customer_id)) byCustomer.set(r.customer_id, []);
    byCustomer.get(r.customer_id).push({ ...r });
  }
  const out = [];
  for (const [customerId, entries] of byCustomer) {
    const charges = entries.filter((e) => e.amount_cents > 0).map((e) => ({ ...e, open: e.amount_cents }));
    let paid = -entries.filter((e) => e.amount_cents < 0).reduce((a, e) => a + e.amount_cents, 0);
    for (const c of charges) {
      const take = Math.min(c.open, paid);
      c.open -= take;
      paid -= take;
    }
    const cust = db.get('SELECT name, phone FROM customers WHERE id = ?', customerId);
    const buckets = { b0_30: 0, b31_60: 0, b61_90: 0, b90p: 0 };
    for (const c of charges) {
      if (c.open <= 0) continue;
      const age = Math.floor((new Date(asOf) - new Date(c.business_date)) / 86400000);
      if (age <= 30) buckets.b0_30 += c.open;
      else if (age <= 60) buckets.b31_60 += c.open;
      else if (age <= 90) buckets.b61_90 += c.open;
      else buckets.b90p += c.open;
    }
    const total = buckets.b0_30 + buckets.b31_60 + buckets.b61_90 + buckets.b90p;
    if (total !== 0) out.push({ customer_id: customerId, name: cust?.name ?? '', phone: cust?.phone ?? '', ...buckets, total });
  }
  return out.sort((a, b) => b.total - a.total);
}

export function dueCustomers(db, tenantId, withinDays = 7) {
  const aging = receivablesAging(db, tenantId);
  return aging.filter((r) => r.total > 0).slice(0, withinDays ? 100 : 100);
}

export function nextDueDate(dateStr, days = 30) {
  return addDays(dateStr, days);
}

export const POINT_VALUE_CENTS = 100; // 1 point = 1 EGP off
export const POINTS_PER_EGP = 0.1;    // 1 point per 10 EGP spent

export function pointsBalance(db, customerId) {
  const row = db.get('SELECT points FROM customers WHERE id = ?', customerId);
  return row?.points ?? 0;
}

export function pointsValueCents(points) {
  return Math.max(0, Math.round(Number(points) || 0)) * POINT_VALUE_CENTS;
}

export function earnPoints(db, customerId, paidCents) {
  const pts = Math.floor((Math.max(0, paidCents) / 100) * POINTS_PER_EGP);
  if (pts > 0) db.run('UPDATE customers SET points = points + ? WHERE id = ?', pts, customerId);
  return pts;
}

export function redeemPoints(db, customerId, points) {
  const have = pointsBalance(db, customerId);
  const use = Math.min(Math.max(0, Math.round(Number(points) || 0)), have);
  if (use > 0) db.run('UPDATE customers SET points = points - ? WHERE id = ?', use, customerId);
  return use;
}

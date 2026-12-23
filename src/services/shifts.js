import { now, localDate, parseMoney, userError } from '../util.js';
import { audit } from '../db.js';

export function currentShift(db, branchId) {
  return db.get("SELECT * FROM shifts WHERE branch_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1", branchId);
}

export function openShift(db, { tenant, branchId, userId = null, openingFloatCents = 0 }) {
  const existing = currentShift(db, branchId);
  if (existing) throw userError('فيه وردية مفتوحة بالفعل', 'A shift is already open');
  const ts = now();
  const r = db.run(
    'INSERT INTO shifts (tenant_id, branch_id, opened_by, opened_at, opening_float_cents, status) VALUES (?,?,?,?,?,?)',
    tenant.id, branchId, userId, ts, Math.round(Number(openingFloatCents) || 0), 'open',
  );
  const id = Number(r.lastInsertRowid);
  audit(db, { tenantId: tenant.id, userId, action: 'shift.open', entity: 'shift', entityId: id });
  return id;
}

export function cashSummary(db, shiftId) {
  const shift = db.get('SELECT * FROM shifts WHERE id = ?', shiftId);
  if (!shift) throw new Error('shift not found');
  const pay = db.get(
    "SELECT COALESCE(SUM(CASE WHEN method='cash' THEN amount_cents ELSE 0 END),0) AS cash, COALESCE(SUM(amount_cents),0) AS all_amounts FROM payments WHERE shift_id = ?",
    shiftId,
  );
  const byMethod = db.all(
    "SELECT method, SUM(amount_cents) AS amount FROM payments WHERE shift_id = ? GROUP BY method ORDER BY method",
    shiftId,
  );
  const expenses = db.get(
    "SELECT COALESCE(SUM(CASE WHEN method='cash' THEN amount_cents ELSE 0 END),0) AS cash, COALESCE(SUM(amount_cents),0) AS all_amounts FROM expenses WHERE shift_id = ?",
    shiftId,
  );
  const supplierPay = db.get(
    "SELECT COALESCE(SUM(CASE WHEN method='cash' THEN amount_cents ELSE 0 END),0) AS cash FROM supplier_payments WHERE shift_id = ?",
    shiftId,
  );
  const movements = db.all('SELECT * FROM cash_movements WHERE shift_id = ? ORDER BY id', shiftId);
  const payIn = movements.filter((m) => m.kind === 'pay_in').reduce((a, m) => a + m.amount_cents, 0);
  const payOut = movements.filter((m) => m.kind === 'pay_out').reduce((a, m) => a + m.amount_cents, 0);
  const expected = shift.opening_float_cents + pay.cash - expenses.cash - supplierPay.cash + payIn - payOut;
  const sales = db.get(
    "SELECT COUNT(*) AS orders, COALESCE(SUM(total_cents),0) AS total FROM sales WHERE shift_id = ? AND status='paid'",
    shiftId,
  );
  const returns = db.get('SELECT COUNT(*) AS n, COALESCE(SUM(total_cents),0) AS total FROM sale_returns WHERE shift_id = ?', shiftId);
  return {
    shift, expected_cents: expected, opening_float_cents: shift.opening_float_cents,
    cash_payments_cents: pay.cash, all_payments_cents: pay.all_amounts, by_method: byMethod,
    expenses_cents: expenses.cash, expenses_all_cents: expenses.all_amounts,
    supplier_cash_cents: supplierPay.cash, pay_in_cents: payIn, pay_out_cents: payOut,
    movements, sales, returns,
  };
}

export function closeShift(db, { tenant, shiftId, countedCents, userId = null, note = '' }) {
  const shift = db.get('SELECT * FROM shifts WHERE id = ? AND tenant_id = ?', shiftId, tenant.id);
  if (!shift) throw new Error('shift not found');
  if (shift.status !== 'open') throw new Error('shift already closed');
  const summary = cashSummary(db, shiftId);
  const counted = Math.round(Number(countedCents) || 0);
  const variance = counted - summary.expected_cents;
  db.run(
    "UPDATE shifts SET status='closed', closed_by=?, closed_at=?, counted_cents=?, expected_cents=?, variance_cents=?, note=? WHERE id=?",
    userId, now(), counted, summary.expected_cents, variance, note, shiftId,
  );
  audit(db, { tenantId: tenant.id, userId, action: 'shift.close', entity: 'shift', entityId: shiftId, detail: `variance ${variance}` });
  return { expected: summary.expected_cents, counted, variance };
}

export function addCashMovement(db, { tenant, shiftId, kind, amountCents, reason = '', userId = null }) {
  if (!['pay_in', 'pay_out'].includes(kind)) throw new Error('bad movement kind');
  const amount = Math.round(Number(amountCents) || 0);
  if (amount <= 0) throw new Error('amount must be positive');
  const shift = db.get('SELECT * FROM shifts WHERE id = ? AND tenant_id = ?', shiftId, tenant.id);
  if (!shift || shift.status !== 'open') throw new Error('shift is not open');
  const r = db.run('INSERT INTO cash_movements (tenant_id, shift_id, kind, amount_cents, reason, user_id, created_at) VALUES (?,?,?,?,?,?,?)',
    tenant.id, shiftId, kind, amount, reason, userId, now());
  return Number(r.lastInsertRowid);
}

export function shifts(db, tenantId, { branchId = null, limit = 50 } = {}) {
  const params = [tenantId];
  let where = 's.tenant_id = ?';
  if (branchId) { where += ' AND s.branch_id = ?'; params.push(branchId); }
  return db.all(
    `SELECT s.*, b.name AS branch_name, u.name AS opened_by_name, c.name AS closed_by_name
       FROM shifts s JOIN branches b ON b.id = s.branch_id
       LEFT JOIN users u ON u.id = s.opened_by LEFT JOIN users c ON c.id = s.closed_by
      WHERE ${where} ORDER BY s.id DESC LIMIT ?`,
    ...params, limit,
  );
}

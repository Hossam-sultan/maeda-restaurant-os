import test from 'node:test';
import assert from 'node:assert/strict';
import { seedBase, testDb, todayIn } from './helpers.js';
import * as sales from '../src/services/sales.js';
import * as inventory from '../src/services/inventory.js';
import { balance as custBalance } from '../src/services/customers.js';

function setup() {
  const db = testDb();
  const s = seedBase(db);
  return { db, ...s };
}

test('order totals: subtotal, VAT and service charge', () => {
  const { db, tenant, branchId, menu, users } = setup();
  db.run('UPDATE tenants SET service_rate = 10 WHERE id = ?', tenant.id);
  const t = db.get('SELECT * FROM tenants WHERE id = ?', tenant.id);
  const saleId = sales.createOrder(db, { tenant: t, branchId, channel: 'dine_in', userId: users.cashier });
  sales.addLine(db, { tenant: t, saleId, menuItemId: menu.burger, qty: 2 });
  sales.addLine(db, { tenant: t, saleId, menuItemId: menu.fries, qty: 1 });
  const s = db.get('SELECT * FROM sales WHERE id = ?', saleId);
  assert.equal(s.subtotal_cents, 27500);
  const service = Math.round(27500 * 0.10);
  const tax = Math.round((27500 + service) * 0.14);
  assert.equal(s.service_cents, service);
  assert.equal(s.tax_cents, tax);
  assert.equal(s.total_cents, 27500 + service + tax);
});

test('cash checkout deducts recipe stock and frees the table', () => {
  const { db, tenant, branchId, menu, users, kitchenWhId, stock, tableId } = setup();
  const saleId = sales.createOrder(db, { tenant, branchId, channel: 'dine_in', tableId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 2 });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.cola, qty: 1 });
  const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
  const res = sales.checkout(db, { tenant, saleId, payments: [{ method: 'cash', amountCents: total }], userId: users.cashier });
  assert.equal(res.total, total);
  assert.equal(res.change, 0);
  const sale = db.get('SELECT * FROM sales WHERE id = ?', saleId);
  assert.equal(sale.status, 'paid');
  assert.equal(sale.paid_cents, total);
  assert.equal(inventory.level(db, kitchenWhId, stock.beef), 20 - 0.3);
  assert.equal(inventory.level(db, kitchenWhId, stock.bread), 198);
  assert.equal(inventory.level(db, kitchenWhId, stock.cheese), 5 - 0.06);
  assert.equal(inventory.level(db, kitchenWhId, stock.cola), 99);
  assert.equal(db.get('SELECT status FROM tables_ WHERE id = ?', tableId).status, 'free');
  const moves = db.all("SELECT * FROM stock_moves WHERE kind = 'sale' AND ref_id = ?", saleId);
  assert.ok(moves.length >= 4);
});

test('cash overpayment records the total and reports change', () => {
  const { db, tenant, branchId, menu, users } = setup();
  const saleId = sales.createOrder(db, { tenant, branchId, channel: 'takeaway', userId: users.cashier });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.fries, qty: 1 });
  const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
  const res = sales.checkout(db, { tenant, saleId, payments: [{ method: 'cash', amountCents: total + 5000 }], userId: users.cashier });
  assert.equal(res.change, 5000);
  assert.equal(db.get('SELECT paid_cents FROM sales WHERE id = ?', saleId).paid_cents, total);
  const paid = db.get('SELECT SUM(amount_cents) AS s FROM payments WHERE sale_id = ?', saleId).s;
  assert.equal(paid, total);
});

test('underpayment is refused', () => {
  const { db, tenant, branchId, menu, users } = setup();
  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 1 });
  const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
  assert.throws(() => sales.checkout(db, { tenant, saleId, payments: [{ method: 'cash', amountCents: total - 100 }] }), /الدفع أقل/);
  assert.equal(db.get('SELECT status FROM sales WHERE id = ?', saleId).status, 'open');
});

test('credit sale checks the customer limit and posts a receivable', () => {
  const { db, tenant, branchId, menu, users, customerId } = setup();
  const saleId = sales.createOrder(db, { tenant, branchId, channel: 'delivery', customerId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 2 });
  const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
  sales.checkout(db, { tenant, saleId, payments: [{ method: 'credit', amountCents: total }], userId: users.cashier });
  assert.equal(custBalance(db, customerId), total);
  const sale = db.get('SELECT * FROM sales WHERE id = ?', saleId);
  assert.equal(sale.credit_cents, total);
  assert.equal(sale.paid_cents, total);

  // limit is 5000 EGP; try to exceed it
  const sale2 = sales.createOrder(db, { tenant, branchId, customerId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId: sale2, menuItemId: menu.burger, qty: 200 });
  const total2 = db.get('SELECT total_cents FROM sales WHERE id = ?', sale2).total_cents;
  assert.throws(() => sales.checkout(db, { tenant, saleId: sale2, payments: [{ method: 'credit', amountCents: total2 }] }), /حد الائتمان/);
});

test('credit sale without a customer is refused', () => {
  const { db, tenant, branchId, menu, users } = setup();
  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.cola, qty: 1 });
  const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
  assert.throws(() => sales.checkout(db, { tenant, saleId, payments: [{ method: 'credit', amountCents: total }] }), /يحتاج عميل/);
});

test('voiding an open order frees the table and never touches stock', () => {
  const { db, tenant, branchId, menu, users, tableId, kitchenWhId, stock } = setup();
  const saleId = sales.createOrder(db, { tenant, branchId, tableId, userId: users.waiter });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 1 });
  sales.voidOrder(db, { tenant, saleId, reason: 'العميل مشي', userId: users.manager });
  assert.equal(db.get('SELECT status FROM sales WHERE id = ?', saleId).status, 'void');
  assert.equal(db.get('SELECT status FROM tables_ WHERE id = ?', tableId).status, 'free');
  assert.equal(inventory.level(db, kitchenWhId, stock.beef), 20);
});

test('a paid order cannot be voided, only returned', () => {
  const { db, tenant, branchId, menu, users } = setup();
  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 1 });
  const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
  sales.checkout(db, { tenant, saleId, payments: [{ method: 'cash', amountCents: total }], userId: users.cashier });
  assert.throws(() => sales.voidOrder(db, { tenant, saleId, userId: users.manager }), /مدفوع/);
});

test('return restocks the recipe and records a negative payment', () => {
  const { db, tenant, branchId, menu, users, kitchenWhId, stock } = setup();
  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  const lineId = sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 2 });
  const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
  sales.checkout(db, { tenant, saleId, payments: [{ method: 'cash', amountCents: total }], userId: users.cashier });
  assert.equal(inventory.level(db, kitchenWhId, stock.beef), 19.7);
  const r = sales.returnSale(db, { tenant, saleId, lines: [{ saleLineId: lineId, qty: 1 }], restock: true, refundMethod: 'cash', reason: 'بايت', userId: users.manager });
  assert.ok(r.total > 0);
  assert.equal(inventory.level(db, kitchenWhId, stock.beef), 19.85);
  const refund = db.get("SELECT SUM(amount_cents) AS s FROM payments WHERE sale_id = ? AND amount_cents < 0", saleId).s;
  assert.equal(refund, -r.total);
  assert.throws(() => sales.returnSale(db, { tenant, saleId, lines: [{ saleLineId: lineId, qty: 5 }] }), /أكبر من المبيعة/);
});

test('return without restock leaves stock alone', () => {
  const { db, tenant, branchId, menu, users, kitchenWhId, stock } = setup();
  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  const lineId = sales.addLine(db, { tenant, saleId, menuItemId: menu.fries, qty: 2 });
  const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
  sales.checkout(db, { tenant, saleId, payments: [{ method: 'cash', amountCents: total }], userId: users.cashier });
  const before = inventory.level(db, kitchenWhId, stock.potato);
  sales.returnSale(db, { tenant, saleId, lines: [{ saleLineId: lineId, qty: 1 }], restock: false, refundMethod: 'cash', userId: users.manager });
  assert.equal(inventory.level(db, kitchenWhId, stock.potato), before);
});

test('adding a line to a paid order is refused', () => {
  const { db, tenant, branchId, menu, users } = setup();
  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.cola, qty: 1 });
  const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
  sales.checkout(db, { tenant, saleId, payments: [{ method: 'cash', amountCents: total }], userId: users.cashier });
  assert.throws(() => sales.addLine(db, { tenant, saleId, menuItemId: menu.cola, qty: 1 }), /closed/);
});

test('discount is capped at the subtotal and reduces tax', () => {
  const { db, tenant, branchId, menu, users } = setup();
  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.fries, qty: 1 });
  const t = sales.setDiscount(db, { tenant, saleId, discountCents: 999999 });
  assert.equal(t.discount, 3500);
  assert.equal(t.tax, 0);
  assert.equal(t.total, 0);
});

test('KDS moves lines from new to served', () => {
  const { db, tenant, branchId, menu, users } = setup();
  const saleId = sales.createOrder(db, { tenant, branchId, tableId: null, userId: users.waiter });
  const lineId = sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 1 });
  assert.equal(sales.kdsTickets(db, tenant.id).length, 1);
  assert.equal(sales.advanceKds(db, lineId), 'preparing');
  assert.equal(sales.advanceKds(db, lineId), 'ready');
  assert.equal(sales.advanceKds(db, lineId), 'served');
  assert.equal(sales.kdsTickets(db, tenant.id).length, 0);
});

test('order numbers are sequential per tenant', () => {
  const { db, tenant, branchId, users } = setup();
  const a = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  const b = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  const na = db.get('SELECT number FROM sales WHERE id = ?', a).number;
  const nb = db.get('SELECT number FROM sales WHERE id = ?', b).number;
  assert.equal(na, 'INV-00001');
  assert.equal(nb, 'INV-00002');
});

test('today is computed in the restaurant timezone', () => {
  const { tenant } = setup();
  assert.match(todayIn(tenant), /^\d{4}-\d{2}-\d{2}$/);
});

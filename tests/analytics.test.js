import test from 'node:test';
import assert from 'node:assert/strict';
import { seedBase, testDb } from './helpers.js';
import * as sales from '../src/services/sales.js';
import * as purchasing from '../src/services/purchasing.js';
import * as expenses from '../src/services/expenses.js';
import { analytics } from '../src/services/analytics.js';
import { localDate, now } from '../src/util.js';

function setup() {
  const db = testDb();
  return { db, ...seedBase(db) };
}

test('analytics covers today, the period and the previous period', () => {
  const { db, tenant, branchId, menu, users } = setup();
  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 2 });
  const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
  sales.checkout(db, { tenant, saleId, payments: [{ method: 'cash', amountCents: total }], userId: users.cashier });
  const a = analytics(db, tenant, { branchId, days: 30 });
  assert.equal(a.today.sales, total);
  assert.equal(a.today.orders, 1);
  assert.equal(a.period.sales, total);
  assert.equal(a.trend.length, 14);
  assert.equal(a.trend[a.trend.length - 1].total, total);
  assert.equal(a.payments.length, 1);
  assert.equal(a.channels[0].channel, 'dine_in');
  assert.equal(a.delta.sales, 100, 'no previous sales means +100%');
});

test('analytics picks up payables, receivables, stock and expenses', () => {
  const { db, tenant, branchId, stock, supplierId, users, customerId } = setup();
  const pid = purchasing.createPurchase(db, { tenant, branchId, supplierId, lines: [{ stockItemId: stock.beef, qty: 4, unitCostCents: 30000 }], taxRate: 0 });
  purchasing.receivePurchase(db, { tenant, purchaseId: pid });
  expenses.createExpense(db, { tenant, branchId, category: 'gas', amountCents: 12000, method: 'cash', userId: users.owner });
  db.run('UPDATE stock_levels SET qty = 0 WHERE stock_item_id = ?', stock.cheese);
  db.run('UPDATE stock_levels SET qty = -2 WHERE stock_item_id = ?', stock.oil);
  db.run('INSERT INTO customer_ledger (tenant_id, customer_id, kind, amount_cents, business_date, created_at) VALUES (?,?,?,?,?,?)',
    tenant.id, customerId, 'credit_sale', 40000, localDate(now(), tenant.timezone), now());
  const a = analytics(db, tenant, { branchId, days: 30 });
  assert.equal(a.suppliers.payables, 120000);
  assert.equal(a.customers.receivables, 40000);
  assert.equal(a.expenses.total, 12000);
  assert.ok(a.stock.low.some((r) => r.id === stock.cheese));
  assert.ok(a.stock.negative.some((r) => r.name === 'زيت'));
  assert.ok(a.alerts.some((x) => x.ar.includes('بالسالب')));
  assert.ok(a.alerts.some((x) => x.ar.includes('حد إعادة الطلب')));
  assert.ok(a.alerts.some((x) => x.en.includes('negative stock balance')));
  assert.ok(a.alerts.some((x) => x.en.includes('reorder level')));
});

test('analytics flags stale open orders and the missing shift', () => {
  const { db, tenant, branchId, menu, users } = setup();
  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.waiter });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.cola, qty: 1 });
  db.run('UPDATE sales SET created_at = ? WHERE id = ?', new Date(Date.now() - 3 * 3600 * 1000).toISOString(), saleId);
  const a = analytics(db, tenant, { branchId, days: 7 });
  assert.equal(a.openOrders.length, 1);
  assert.ok(a.openOrders[0].minutes >= 170);
  assert.ok(a.alerts.some((x) => x.ar.includes('مفتوح')));
  assert.ok(a.alerts.some((x) => x.ar.includes('وردية')));
  assert.ok(a.alerts.some((x) => x.en.includes('has been open')));
  assert.ok(a.alerts.some((x) => x.en.includes('No shift is open')));
});

test('the dashboard page renders every section', async () => {
  const { createApp } = await import('../src/server.js');
  const { seed } = await import('../src/seed.js');
  const db = testDb();
  seed(db);
  const server = createApp({ db, log: false });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let res = await fetch(base + '/login');
    const jar = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const html = await res.text();
    const token = html.match(/name="_csrf" value="([^"]+)"/)[1];
    res = await fetch(base + '/login', {
      method: 'POST', redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: jar },
      body: new URLSearchParams({ _csrf: token, email: 'owner@zeitoun.local', password: 'owner1234' }).toString(),
    });
    const sid = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    res = await fetch(base + '/?days=30', { headers: { cookie: `${jar}; ${sid}` } });
    const page = await res.text();
    for (const marker of ['لوحة التحكم', 'اتجاه المبيعات', 'قنوات البيع', 'طرق الدفع', 'المخزون', 'الموردين', 'العملاء', 'الوردية والخزنة', 'المصروفات', 'الموظفين', 'المطبخ والخدمة']) {
      assert.ok(page.includes(marker), `dashboard shows ${marker}`);
    }
    assert.match(page, /<svg/);
  } finally { server.close(); }
});

test('per-item discount, tip and guests land in the totals and the analytics', () => {
  const { db, tenant, branchId, menu, users } = setup();
  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier, guests: 3 });
  const lineId = sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 2 });
  sales.setLineDiscount(db, { tenant, saleId, lineId, discountCents: 2000 });
  const afterDiscount = db.get('SELECT * FROM sales WHERE id = ?', saleId);
  assert.equal(afterDiscount.subtotal_cents, 22000, 'two burgers at 120 less a 20 discount');
  const total = afterDiscount.total_cents;
  sales.checkout(db, { tenant, saleId, payments: [{ method: 'cash', amountCents: total + 1500 }], userId: users.cashier, tipCents: 1500 });
  const sale = db.get('SELECT * FROM sales WHERE id = ?', saleId);
  assert.equal(sale.tip_cents, 1500);
  assert.equal(sale.paid_cents, total + 1500);
  assert.equal(sale.guests, 3);
  const a = analytics(db, tenant, { branchId, days: 7 });
  assert.equal(a.today.guests, 3);
  assert.equal(a.today.sales, total, 'tips are not sales revenue');
  assert.equal(a.today.tips, 1500);
});

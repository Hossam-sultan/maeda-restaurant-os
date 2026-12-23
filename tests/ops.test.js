import test from 'node:test';
import assert from 'node:assert/strict';
import { seedBase, testDb } from './helpers.js';
import * as inventory from '../src/services/inventory.js';
import * as purchasing from '../src/services/purchasing.js';
import * as shifts from '../src/services/shifts.js';
import * as expenses from '../src/services/expenses.js';
import * as sales from '../src/services/sales.js';
import * as reports from '../src/services/reports.js';
import * as customers from '../src/services/customers.js';
import { localDate, now } from '../src/util.js';

function setup() {
  const db = testDb();
  const s = seedBase(db);
  return { db, ...s };
}

test('transfer moves stock between warehouses and refuses to go negative', () => {
  const { db, tenant, kitchenWhId, mainWhId, stock, users } = setup();
  const id = inventory.createTransfer(db, {
    tenant, fromWarehouseId: kitchenWhId, toWarehouseId: mainWhId,
    lines: [{ stockItemId: stock.beef, qty: 5 }], userId: users.storekeeper,
  });
  assert.equal(inventory.level(db, kitchenWhId, stock.beef), 15);
  assert.equal(inventory.level(db, mainWhId, stock.beef), 0);
  inventory.receiveTransfer(db, { tenant, transferId: id, userId: users.storekeeper });
  assert.equal(inventory.level(db, mainWhId, stock.beef), 5);
  assert.equal(db.get('SELECT status FROM transfers WHERE id = ?', id).status, 'received');
  assert.throws(() => inventory.createTransfer(db, {
    tenant, fromWarehouseId: kitchenWhId, toWarehouseId: mainWhId,
    lines: [{ stockItemId: stock.beef, qty: 999 }],
  }), /غير كافية/);
});

test('a stock count posts the difference as an adjustment', () => {
  const { db, tenant, kitchenWhId, stock, users } = setup();
  inventory.countStock(db, {
    tenant, warehouseId: kitchenWhId, userId: users.storekeeper,
    lines: [{ stockItemId: stock.beef, countedQty: 18 }, { stockItemId: stock.bread, countedQty: 200 }],
  });
  assert.equal(inventory.level(db, kitchenWhId, stock.beef), 18);
  const adj = db.get("SELECT * FROM stock_moves WHERE kind = 'count' AND stock_item_id = ?", stock.beef);
  assert.equal(adj.qty, -2);
});

test('waste reduces stock and is valued at cost', () => {
  const { db, tenant, kitchenWhId, stock, users } = setup();
  inventory.recordWaste(db, { tenant, warehouseId: kitchenWhId, stockItemId: stock.potato, qty: 2, reason: 'باظ', userId: users.storekeeper });
  assert.equal(inventory.level(db, kitchenWhId, stock.potato), 38);
  const waste = db.get("SELECT * FROM stock_moves WHERE kind = 'waste'");
  assert.equal(waste.unit_cost_cents, 2500);
  assert.equal(waste.note, 'باظ');
});

test('low stock is derived from reorder level across warehouses', () => {
  const { db, tenant, stock } = setup();
  db.run('UPDATE stock_levels SET qty = 1 WHERE stock_item_id = ?', stock.beef);
  const low = inventory.lowStock(db, tenant.id);
  assert.ok(low.some((r) => r.id === stock.beef));
  assert.ok(!low.some((r) => r.id === stock.bread));
});

test('purchase receipt raises stock, updates weighted cost and creates a payable', () => {
  const { db, tenant, branchId, stock, supplierId, users, mainWhId } = setup();
  const pid = purchasing.createPurchase(db, {
    tenant, branchId, supplierId, userId: users.storekeeper,
    lines: [{ stockItemId: stock.beef, qty: 10, unitCostCents: 32000 }],
    taxRate: 14,
  });
  const p = db.get('SELECT * FROM purchases WHERE id = ?', pid);
  assert.equal(p.subtotal_cents, 320000);
  assert.equal(p.tax_cents, 44800);
  assert.equal(p.total_cents, 364800);
  assert.equal(purchasing.supplierBalance(db, tenant.id, supplierId), 0, 'an ordered PO is not a payable yet');

  purchasing.receivePurchase(db, { tenant, purchaseId: pid, userId: users.storekeeper });
  assert.equal(inventory.level(db, mainWhId, stock.beef), 10);
  // weighted average: 20kg @300 + 10kg @320 -> 306.67
  const item = db.get('SELECT * FROM stock_items WHERE id = ?', stock.beef);
  assert.ok(Math.abs(item.cost_cents - 30667) <= 1, `cost ${item.cost_cents}`);
  assert.equal(purchasing.supplierBalance(db, tenant.id, supplierId), 364800);
});

test('receiving twice is a no-op and a received purchase cannot be canceled', () => {
  const { db, tenant, branchId, stock, supplierId, users } = setup();
  const pid = purchasing.createPurchase(db, { tenant, branchId, supplierId, lines: [{ stockItemId: stock.cola, qty: 24, unitCostCents: 800 }] });
  purchasing.receivePurchase(db, { tenant, purchaseId: pid, userId: users.storekeeper });
  purchasing.receivePurchase(db, { tenant, purchaseId: pid, userId: users.storekeeper });
  const moves = db.all("SELECT * FROM stock_moves WHERE kind='purchase'");
  assert.equal(moves.length, 1);
  assert.throws(() => purchasing.cancelPurchase(db, { tenant, purchaseId: pid }), /تم استلامه/);
});

test('supplier payments reduce the payable and FIFO aging buckets the rest', () => {
  const { db, tenant, branchId, stock, supplierId, users } = setup();
  const pid = purchasing.createPurchase(db, { tenant, branchId, supplierId, lines: [{ stockItemId: stock.beef, qty: 10, unitCostCents: 30000 }], taxRate: 0 });
  purchasing.receivePurchase(db, { tenant, purchaseId: pid, userId: users.storekeeper });
  purchasing.paySupplier(db, { tenant, supplierId, amountCents: 100000, method: 'cash', userId: users.owner });
  assert.equal(purchasing.supplierBalance(db, tenant.id, supplierId), 200000);
  const aging = purchasing.payablesAging(db, tenant.id);
  const row = aging.find((r) => r.supplier_id === supplierId);
  assert.equal(row.total, 200000);
  assert.equal(row.b0_30, 200000);
});

test('cash shift reconciles cash payments, expenses and pay-outs', () => {
  const { db, tenant, branchId, menu, users } = setup();
  const shiftId = shifts.openShift(db, { tenant, branchId, userId: users.cashier, openingFloatCents: 50000 });
  assert.throws(() => shifts.openShift(db, { tenant, branchId, userId: users.cashier }), /مفتوحة/);
  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 1 });
  const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
  sales.checkout(db, { tenant, saleId, payments: [{ method: 'cash', amountCents: total }], userId: users.cashier });
  expenses.createExpense(db, { tenant, branchId, category: 'supplies', description: 'مناديل', amountCents: 5000, method: 'cash', userId: users.cashier });
  shifts.addCashMovement(db, { tenant, shiftId, kind: 'pay_out', amountCents: 2000, reason: 'توصيل', userId: users.cashier });
  const summary = shifts.cashSummary(db, shiftId);
  assert.equal(summary.expected_cents, 50000 + total - 5000 - 2000);
  const closed = shifts.closeShift(db, { tenant, shiftId, countedCents: summary.expected_cents - 500, userId: users.manager });
  assert.equal(closed.variance, -500);
});

test('card payments never land in the cash drawer', () => {
  const { db, tenant, branchId, menu, users } = setup();
  const shiftId = shifts.openShift(db, { tenant, branchId, userId: users.cashier, openingFloatCents: 10000 });
  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 1 });
  const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
  sales.checkout(db, { tenant, saleId, payments: [{ method: 'card', amountCents: total }], userId: users.cashier });
  const summary = shifts.cashSummary(db, shiftId);
  assert.equal(summary.expected_cents, 10000);
  assert.equal(summary.all_payments_cents, total);
});

test('customer payments land in the drawer and reduce the receivable', () => {
  const { db, tenant, branchId, menu, users, customerId } = setup();
  const shiftId = shifts.openShift(db, { tenant, branchId, userId: users.cashier, openingFloatCents: 0 });
  const saleId = sales.createOrder(db, { tenant, branchId, customerId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 2 });
  const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
  sales.checkout(db, { tenant, saleId, payments: [{ method: 'credit', amountCents: total }], userId: users.cashier });
  customers.receivePayment(db, { tenant, customerId, amountCents: 10000, method: 'cash', userId: users.cashier, shiftId });
  assert.equal(customers.balance(db, customerId), total - 10000);
  assert.equal(shifts.cashSummary(db, shiftId).expected_cents, 10000);
});

test('receivables aging splits by charge date', () => {
  const { db, tenant, customerId } = setup();
  const old = localDate(new Date(Date.now() - 45 * 86400000).toISOString(), tenant.timezone);
  const fresh = localDate(now(), tenant.timezone);
  customers.addLedger(db, { tenantId: tenant.id, customerId, kind: 'credit_sale', amountCents: 30000, date: old });
  customers.addLedger(db, { tenantId: tenant.id, customerId, kind: 'credit_sale', amountCents: 20000, date: fresh });
  const aging = customers.receivablesAging(db, tenant.id);
  const row = aging.find((r) => r.customer_id === customerId);
  assert.equal(row.b31_60, 30000);
  assert.equal(row.b0_30, 20000);
  assert.equal(row.total, 50000);
});

test('P&L ties revenue, VAT, food cost and expenses together', () => {
  const { db, tenant, branchId, menu, users } = setup();
  const day = localDate(now(), tenant.timezone);
  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 10 });
  const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
  sales.checkout(db, { tenant, saleId, payments: [{ method: 'cash', amountCents: total }], userId: users.cashier });
  expenses.createExpense(db, { tenant, branchId, category: 'rent', amountCents: 50000, method: 'cash', userId: users.owner });
  const p = reports.pnl(db, tenant.id, day, day);
  const sale = db.get('SELECT * FROM sales WHERE id = ?', saleId);
  assert.equal(p.gross_revenue_cents, total);
  assert.equal(p.vat_cents, sale.tax_cents);
  assert.equal(p.revenue_ex_vat_cents, total - sale.tax_cents);
  assert.equal(p.cogs_cents, sale.cost_cents);
  assert.equal(p.expenses_cents, 50000);
  assert.equal(p.net_profit_cents, total - sale.tax_cents - sale.cost_cents - 50000);
});

test('dashboard sums today, payables and low stock', () => {
  const { db, tenant, branchId, menu, users, supplierId, stock } = setup();
  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 1 });
  const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
  sales.checkout(db, { tenant, saleId, payments: [{ method: 'cash', amountCents: total }], userId: users.cashier });
  const pid = purchasing.createPurchase(db, { tenant, branchId, supplierId, lines: [{ stockItemId: stock.beef, qty: 5, unitCostCents: 30000 }], taxRate: 0 });
  purchasing.receivePurchase(db, { tenant, purchaseId: pid });
  db.run('UPDATE stock_levels SET qty = 0 WHERE stock_item_id = ?', stock.cheese);
  const d = reports.dashboard(db, tenant, branchId);
  assert.equal(d.todaySales.total, total);
  assert.equal(d.todaySales.orders, 1);
  assert.equal(d.payables_cents, 150000);
  assert.ok(d.lowStock.some((r) => r.id === stock.cheese));
});

test('item profitability reflects recipe cost', () => {
  const { db, tenant, branchId, menu, users } = setup();
  const day = localDate(now(), tenant.timezone);
  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 1 });
  const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
  sales.checkout(db, { tenant, saleId, payments: [{ method: 'cash', amountCents: total }], userId: users.cashier });
  const rows = reports.itemProfitability(db, tenant.id, day, day);
  const burger = rows.find((r) => r.name === 'برجر لحم');
  // cost = 0.15*30000 + 1*300 + 0.03*25000 = 4500+300+750 = 5550
  assert.equal(burger.cost_cents, 5550);
  assert.equal(burger.revenue_cents, 12000);
  assert.equal(burger.margin_cents, 6450);
  assert.ok(burger.margin_pct > 50);
});

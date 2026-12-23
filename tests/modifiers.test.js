import test from 'node:test';
import assert from 'node:assert/strict';
import { seedBase, testDb } from './helpers.js';
import * as catalog from '../src/services/catalog.js';
import * as sales from '../src/services/sales.js';
import * as inventory from '../src/services/inventory.js';

function setup() {
  const db = testDb();
  return { db, ...seedBase(db) };
}

function addSizeGroup(db, tenantId, menuItemId, stock) {
  const groupId = catalog.saveOptionGroup(db, tenantId, menuItemId, { name: 'الحجم', name_en: 'Size', required: '1', min_select: 1, max_select: 1 });
  const normal = catalog.saveOptionItem(db, tenantId, groupId, { name: 'عادي', name_en: 'Regular', price_cents: 0 });
  const big = catalog.saveOptionItem(db, tenantId, groupId, { name: 'كبير', name_en: 'Large', price_cents: 2000, stock_item_id: stock.beef, qty: 0.05 });
  return { groupId, normal, big };
}

test('an item with a required option group cannot be added without a choice', () => {
  const { db, tenant, menu, stock } = setup();
  addSizeGroup(db, tenant.id, menu.burger, stock);
  assert.equal(catalog.itemHasOptions(db, menu.burger), true);
  assert.equal(catalog.itemHasOptions(db, menu.fries), false);
  assert.throws(() => catalog.validateOptions(db, menu.burger, []), /اختار/);
});

test('a chosen option adds its price to the bill and its stock to the recipe', () => {
  const { db, tenant, branchId, menu, users, stock, kitchenWhId } = setup();
  const { big } = addSizeGroup(db, tenant.id, menu.burger, stock);
  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 1, options: [{ optionItemId: big }] });
  const sale = db.get('SELECT * FROM sales WHERE id = ?', saleId);
  // burger 120 + large 20 = 140, then 14% VAT
  assert.equal(sale.subtotal_cents, 14000);
  assert.equal(sale.tax_cents, Math.round(14000 * 0.14));
  const addons = db.all('SELECT * FROM sale_line_addons');
  assert.equal(addons.length, 1);
  assert.equal(addons[0].option_item_id, big);
  assert.equal(addons[0].price_cents, 2000);
  const before = inventory.level(db, kitchenWhId, stock.beef);
  sales.checkout(db, { tenant, saleId, payments: [{ method: 'cash', amountCents: sale.total_cents }], userId: users.cashier });
  // 0.15 from the burger recipe + 0.05 from the large option
  assert.equal(inventory.level(db, kitchenWhId, stock.beef), Math.round((before - 0.2) * 1000) / 1000);
});

test('a single-choice group refuses two choices', () => {
  const { db, tenant, menu, stock } = setup();
  const { normal, big } = addSizeGroup(db, tenant.id, menu.burger, stock);
  assert.throws(() => catalog.validateOptions(db, menu.burger, [{ optionItemId: normal }, { optionItemId: big }]), /أقصى عدد/);
});

test('a multi-choice group accepts several and enforces its minimum', () => {
  const { db, tenant, menu } = setup();
  const g = catalog.saveOptionGroup(db, tenant.id, menu.burger, { name: 'إضافات', name_en: 'Extras', required: '1', min_select: 2, max_select: 3 });
  const a = catalog.saveOptionItem(db, tenant.id, g, { name: 'جبنة', price_cents: 500 });
  const b = catalog.saveOptionItem(db, tenant.id, g, { name: 'بيكون', price_cents: 700 });
  const c = catalog.saveOptionItem(db, tenant.id, g, { name: 'صوص', price_cents: 300 });
  const d = catalog.saveOptionItem(db, tenant.id, g, { name: 'بصل مكرمل', price_cents: 400 });
  assert.throws(() => catalog.validateOptions(db, menu.burger, [{ optionItemId: a }]), /اختار 2/);
  const ok = catalog.validateOptions(db, menu.burger, [{ optionItemId: a }, { optionItemId: b }]);
  assert.equal(ok.length, 2);
  assert.equal(ok.reduce((x, o) => x + o.priceCents, 0), 1200);
  assert.throws(() => catalog.validateOptions(db, menu.burger, [{ optionItemId: a }, { optionItemId: b }, { optionItemId: c }, { optionItemId: d }]), /أقصى عدد/);
  // a repeated id is the same choice, not two choices
  assert.equal(catalog.validateOptions(db, menu.burger, [{ optionItemId: a }, { optionItemId: b }, { optionItemId: a }]).length, 2);
});

test('deleting a group removes its choices', () => {
  const { db, tenant, menu, stock } = setup();
  const { groupId } = addSizeGroup(db, tenant.id, menu.burger, stock);
  catalog.deleteOptionGroup(db, tenant.id, groupId);
  assert.equal(catalog.optionGroups(db, menu.burger).length, 0);
  assert.equal(db.all('SELECT * FROM menu_option_items').length, 0);
});

test('menu engineering puts items in the four quadrants', async () => {
  const { menuEngineering } = await import('../src/services/reports.js');
  const { db, tenant, branchId, menu, users } = setup();
  const day = (await import('../src/util.js')).localDate(new Date().toISOString(), tenant.timezone);
  const s1 = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId: s1, menuItemId: menu.burger, qty: 10 });
  sales.checkout(db, { tenant, saleId: s1, payments: [{ method: 'cash', amountCents: db.get('SELECT total_cents FROM sales WHERE id = ?', s1).total_cents }] });
  const s2 = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId: s2, menuItemId: menu.cola, qty: 1 });
  sales.checkout(db, { tenant, saleId: s2, payments: [{ method: 'cash', amountCents: db.get('SELECT total_cents FROM sales WHERE id = ?', s2).total_cents }] });
  const rows = menuEngineering(db, tenant.id, day, day);
  const burger = rows.find((r) => r.name === 'برجر لحم');
  const cola = rows.find((r) => r.name === 'كولا');
  assert.equal(burger.klass, 'star');
  assert.equal(cola.klass, 'dog');
  assert.ok(burger.unit_margin > cola.unit_margin);
});

test('time clock records a shift and totals the hours', async () => {
  const tc = await import('../src/services/timeclock.js');
  const { db, tenant, branchId, users } = setup();
  assert.equal(tc.openEntry(db, users.cashier), undefined);
  tc.clockIn(db, { tenant, branchId, userId: users.cashier, note: 'صباحي' });
  assert.ok(tc.openEntry(db, users.cashier));
  const again = tc.clockIn(db, { tenant, branchId, userId: users.cashier });
  assert.equal(again, tc.openEntry(db, users.cashier).id, 'clocking in twice keeps one open entry');
  db.run('UPDATE staff_clock SET clock_in = ? WHERE user_id = ?', new Date(Date.now() - 4 * 3600 * 1000).toISOString(), users.cashier);
  tc.clockOut(db, { userId: users.cashier });
  const day = (await import('../src/util.js')).localDate(new Date().toISOString(), tenant.timezone);
  const rows = tc.hoursReport(db, tenant.id, day, day);
  const mine = rows.find((r) => r.user_name === 'كاشير');
  assert.ok(mine.hours >= 3.9 && mine.hours <= 4.1, `hours ${mine.hours}`);
});

test('loyalty: points are earned on payment and can be redeemed', () => {
  const { db, tenant, branchId, menu, users, customerId } = setup();
  const saleId = sales.createOrder(db, { tenant, branchId, customerId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 10 });
  const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
  sales.checkout(db, { tenant, saleId, payments: [{ method: 'cash', amountCents: total }], customerId, userId: users.cashier });
  const pts = db.get('SELECT points FROM customers WHERE id = ?', customerId).points;
  assert.equal(pts, Math.floor((total / 100) * 0.1));
  const sale2 = sales.createOrder(db, { tenant, branchId, customerId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId: sale2, menuItemId: menu.burger, qty: 1 });
  const total2 = db.get('SELECT total_cents FROM sales WHERE id = ?', sale2).total_cents;
  sales.checkout(db, { tenant, saleId: sale2, payments: [{ method: 'cash', amountCents: total2 - 500 }], customerId, userId: users.cashier, pointsUsed: 5 });
  const after = db.get('SELECT points FROM customers WHERE id = ?', customerId).points;
  assert.equal(after, pts - 5 + Math.floor(((total2 - 500) / 100) * 0.1));
});

test('nested modifiers: choosing the parent demands the child, and both prices land on the line', async () => {
  const { seed } = await import('../src/seed.js');
  const db = testDb();
  seed(db);
  const catalog = await import('../src/services/catalog.js');
  const sales = await import('../src/services/sales.js');
  const tenant = db.get('SELECT * FROM tenants WHERE id = 1');
  const kofta = db.get("SELECT * FROM menu_items WHERE name = 'كفتة مشوية'").id;
  const groups = catalog.optionGroups(db, kofta);
  const cheese = groups.find((g) => g.name === 'إضافة جبنة');
  const yes = cheese.items.find((i) => i.name === 'جبنة');
  const kind = yes.children[0];
  assert.equal(kind.name, 'نوع الجبنة');
  assert.equal(kind.min_select, 1);
  const roumi = kind.items.find((i) => i.name === 'رومي');
  const doneness = groups.find((g) => g.name === 'السواء').items[0];

  // parent chosen without the required child is refused
  assert.throws(() => catalog.validateOptions(db, kofta, [doneness.id, yes.id]), /نوع الجبنة/);
  // a child answered while its parent was not chosen is refused too
  assert.throws(() => catalog.validateOptions(db, kofta, [doneness.id, roumi.id]), /بيتظبط بعد/);
  const ok = catalog.validateOptions(db, kofta, [doneness.id, yes.id, roumi.id]);
  assert.deepEqual(ok.map((o) => o.name).sort(), ['جبنة', 'رومي', doneness.name].sort());

  const branchId = db.get('SELECT id FROM branches WHERE tenant_id = 1').id;
  const saleId = sales.createOrder(db, { tenant, branchId, userId: 2 });
  const lineId = sales.addLine(db, { tenant, saleId, menuItemId: kofta, qty: 1, options: ok });
  const addons = db.all('SELECT name_snapshot, price_cents FROM sale_line_addons WHERE sale_line_id = ?', lineId);
  assert.equal(addons.length, 3);
  assert.equal(addons.reduce((a, x) => a + x.price_cents, 0), 1500, 'cheese 10 + roumi 5 + free doneness');
});

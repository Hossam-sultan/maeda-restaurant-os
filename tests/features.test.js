import test from 'node:test';
import assert from 'node:assert/strict';
import { seedBase, testDb } from './helpers.js';
import * as sales from '../src/services/sales.js';
import * as giftcards from '../src/services/giftcards.js';
import * as reports from '../src/services/reports.js';
import { localDate, addDays, now } from '../src/util.js';
import * as einvoice from '../src/services/einvoice.js';

function setup() {
  const db = testDb();
  return { db, ...seedBase(db) };
}

test('splitting a bill moves the chosen lines to a new open order', () => {
  const { db, tenant, branchId, menu, users } = setup();
  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  const a = sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 1 });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.fries, qty: 2 });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.cola, qty: 1 });
  const before = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
  const newId = sales.splitSale(db, { tenant, saleId, lineIds: [a], userId: users.cashier });
  const original = sales.saleLines(db, saleId);
  const moved = sales.saleLines(db, newId);
  assert.equal(original.length, 2);
  assert.equal(moved.length, 1);
  assert.equal(moved[0].name_snapshot, 'برجر لحم');
  const sum = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents
    + db.get('SELECT total_cents FROM sales WHERE id = ?', newId).total_cents;
  assert.equal(sum, before, 'nothing lost or created by the split');
  assert.match(db.get('SELECT note FROM sales WHERE id = ?', newId).note, /تقسيم/);
});

test('splitting refuses an empty or complete selection', () => {
  const { db, tenant, branchId, menu, users } = setup();
  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  const a = sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 1 });
  assert.throws(() => sales.splitSale(db, { tenant, saleId, lineIds: [], userId: users.cashier }), /اختار/);
  assert.throws(() => sales.splitSale(db, { tenant, saleId, lineIds: [a], userId: users.cashier }), /كل الأصناف/);
});

test('a gift card can pay part of a bill and keeps the remaining balance', () => {
  const { db, tenant, branchId, menu, users } = setup();
  const card = giftcards.issueCard(db, { tenant, amountCents: 10000, userId: users.owner, note: 'هدية' });
  assert.equal(card.balance_cents, 10000);
  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 1 });
  const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
  const fromCard = Math.min(10000, total);
  sales.checkout(db, {
    tenant, saleId, userId: users.cashier,
    payments: [
      { method: 'gift', amountCents: fromCard, reference: card.code },
      { method: 'cash', amountCents: total - fromCard },
    ],
  });
  assert.equal(giftcards.cardBalance(db, tenant.id, card.code), 10000 - fromCard);
  assert.equal(db.get('SELECT status FROM sales WHERE id = ?', saleId).status, 'paid');
});

test('a gift card with too little balance is refused', () => {
  const { db, tenant, branchId, menu, users } = setup();
  const card = giftcards.issueCard(db, { tenant, amountCents: 500, userId: users.owner });
  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 1 });
  assert.throws(() => sales.checkout(db, {
    tenant, saleId, userId: users.cashier,
    payments: [{ method: 'gift', amountCents: 5000, reference: card.code }],
  }), /رصيد الكارت/);
  assert.equal(giftcards.cardBalance(db, tenant.id, card.code), 500, 'a refused payment leaves the card alone');
});

test('forecasting averages the same weekday and projects seven days', () => {
  const { db, tenant, branchId, menu, users } = setup();
  const today = localDate(now(), tenant.timezone);
  for (let i = 1; i <= 28; i++) {
    const day = addDays(today, -i);
    const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
    sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 1 + (i % 3) });
    const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
    sales.checkout(db, { tenant, saleId, payments: [{ method: 'cash', amountCents: total }], userId: users.cashier });
    db.run('UPDATE sales SET business_date = ?, created_at = ? WHERE id = ?', day, `${day}T12:00:00Z`, saleId);
  }
  const f = reports.forecast(db, tenant.id, { days: 28, horizon: 7 });
  assert.equal(f.projection.length, 7);
  assert.ok(f.projection.every((p) => p.expected_sales > 0));
  assert.ok(f.total_expected_cents > 0);
  assert.ok(f.averages.length >= 5, 'at least five weekdays have history');
  assert.ok(f.hourly.length >= 1);
});

test('variants are real items with their own price and recipe, hidden from the menu grid', async () => {
  const catalog = await import('../src/services/catalog.js');
  const inventory = await import('../src/services/inventory.js');
  const { db, tenant, branchId, menu, users, stock, kitchenWhId } = setup();
  const groupId = catalog.saveOptionGroup(db, tenant.id, menu.burger, { name: 'الحجم', required: '1', min_select: 1, max_select: 1 });
  catalog.saveOptionItem(db, tenant.id, groupId, { name: 'عادي', price_cents: 0 });
  catalog.saveOptionItem(db, tenant.id, groupId, { name: 'كبير', price_cents: 2500, stock_item_id: stock.beef, qty: 0.05 });
  const made = catalog.makeVariants(db, tenant.id, menu.burger, groupId);
  assert.equal(made.length, 2);
  const big = catalog.variantsOf(db, menu.burger).find((v) => v.variant_label === 'كبير');
  assert.equal(big.price_cents, 14500);
  assert.equal(big.name, 'برجر لحم — كبير');
  const recipe = db.all('SELECT * FROM recipe_lines WHERE menu_item_id = ?', big.id);
  assert.equal(recipe.length, 3, 'same three ingredients as the parent');
  const beefLine = recipe.find((r) => r.stock_item_id === stock.beef);
  assert.equal(beefLine.qty, 0.2, 'the parent beef plus the extra from the large option');
  const grid = catalog.listMenu(db, tenant.id, {});
  assert.ok(!grid.some((i) => i.id === big.id), 'variant children stay out of the grid');
  assert.ok(grid.some((i) => i.id === menu.burger));

  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId, menuItemId: big.id, qty: 1 });
  const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
  sales.checkout(db, { tenant, saleId, payments: [{ method: 'cash', amountCents: total }], userId: users.cashier });
  assert.equal(inventory.level(db, kitchenWhId, stock.beef), Math.round((20 - 0.2) * 1000) / 1000, '0.15 + 0.05 from the large variant');
});

test('generating variants twice does not duplicate them', async () => {
  const catalog = await import('../src/services/catalog.js');
  const { db, tenant, menu } = setup();
  const groupId = catalog.saveOptionGroup(db, tenant.id, menu.burger, { name: 'الحجم', required: '1', min_select: 1, max_select: 1 });
  catalog.saveOptionItem(db, tenant.id, groupId, { name: 'عادي', price_cents: 0 });
  catalog.makeVariants(db, tenant.id, menu.burger, groupId);
  const second = catalog.makeVariants(db, tenant.id, menu.burger, groupId);
  assert.equal(second.length, 0);
  assert.equal(catalog.variantsOf(db, menu.burger).length, 1);
});

test('the e-invoice export mirrors the paid invoices of the period', async () => {
  const einvoice = await import('../src/services/einvoice.js');
  const { db, tenant, branchId, menu, users, customerId } = setup();
  const today = localDate(now(), tenant.timezone);
  for (let i = 0; i < 3; i++) {
    const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier, customerId: i === 0 ? customerId : null });
    sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 1 + i });
    const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
    sales.checkout(db, { tenant, saleId, payments: [{ method: 'cash', amountCents: total }], userId: users.cashier });
  }
  const docs = einvoice.buildDocuments(db, tenant, today, today);
  assert.equal(docs.length, 3);
  const sums = einvoice.totals(docs);
  const salesTotal = db.get("SELECT SUM(total_cents) AS t FROM sales WHERE status='paid'").t;
  assert.equal(sums.total, salesTotal);
  const first = docs[0];
  assert.equal(first.documentType, 'I');
  assert.equal(first.issuer.id, tenant.tax_number);
  assert.equal(first.receiver.id, db.get('SELECT tax_number FROM customers WHERE id = ?', customerId).tax_number || '');
  assert.ok(first.invoiceLines.length >= 1);
  const line = first.invoiceLines[0];
  assert.ok(line.taxAmount >= 0);
  assert.equal(Number((line.salesTotal * 100).toFixed(0)), Math.round(line.salesTotal * 100));
  assert.equal(first._check.total_cents, Math.round(first.totalAmount * 100));
});

test('e-invoice columns add up on their face: net + service + VAT = total', () => {
  const { db, tenant, branchId, menu, users } = setup();
  db.run('UPDATE tenants SET service_rate = 10 WHERE id = ?', tenant.id);
  tenant.service_rate = 10;
  const today = localDate(now(), tenant.timezone);
  for (let i = 0; i < 4; i++) {
    const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
    sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 1 + i });
    sales.addLine(db, { tenant, saleId, menuItemId: menu.fries, qty: 2 });
    const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
    sales.checkout(db, { tenant, saleId, payments: [{ method: 'cash', amountCents: total }], userId: users.cashier });
  }
  const docs = einvoice.buildDocuments(db, tenant, today, today);
  for (const d of docs) {
    const sum = Math.round((d.totalSalesAmount + d.totalServiceAmount + d.totalTaxAmount) * 100);
    assert.equal(sum, Math.round(d.totalAmount * 100), 'net + service + VAT equals the total');
    assert.ok(d.totalServiceAmount > 0, 'service charge is its own line');
    assert.ok(d.reconciliation.total_matches);
    assert.ok(d.reconciliation.lines_match_net);
    assert.ok(d.reconciliation.lines_match_tax);
    assert.ok(d.reconciliation.lines_match_service);
  }
  const sums = einvoice.totals(docs);
  assert.equal(sums.sales + sums.service + sums.tax, sums.total);
  assert.equal(sums.total, db.get("SELECT SUM(total_cents) AS t FROM sales WHERE status='paid'").t);
});

test('the downloaded e-invoice file is labelled demo and carries no internal fields', () => {
  const { db, tenant, branchId, menu, users } = setup();
  const today = localDate(now(), tenant.timezone);
  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 1 });
  const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
  sales.checkout(db, { tenant, saleId, payments: [{ method: 'cash', amountCents: total }], userId: users.cashier });
  const docs = einvoice.buildDocuments(db, tenant, today, today);
  const payload = einvoice.exportPayload(docs, { tenant, from: today, to: today, lang: 'en' });
  assert.equal(payload.demo, true);
  assert.match(payload.disclaimer, /Not signed and not submitted/);
  assert.equal(payload.arithmetic.balanced, true);
  assert.equal(payload.arithmetic.totalAmount, Math.round(total) / 100);
  const body = JSON.stringify(payload);
  assert.ok(!body.includes('_check'), 'no internal check fields in the file');
  assert.ok(!body.includes('saleId'), 'no internal sale ids in the file');
});

test('per-seat printing allocates service and VAT so the seats add up to the bill', () => {
  const { db, tenant, branchId, menu, users } = setup();
  db.run('UPDATE tenants SET service_rate = 10 WHERE id = ?', tenant.id);
  tenant.service_rate = 10;
  const saleId = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  const a = sales.addLine(db, { tenant, saleId, menuItemId: menu.burger, qty: 2 });
  const b = sales.addLine(db, { tenant, saleId, menuItemId: menu.fries, qty: 3 });
  const c = sales.addLine(db, { tenant, saleId, menuItemId: menu.cola, qty: 1 });
  sales.setLineSeat(db, { saleId, lineId: a, seat: 1 });
  sales.setLineSeat(db, { saleId, lineId: b, seat: 2 });
  sales.setLineSeat(db, { saleId, lineId: c, seat: 2 });
  const seats = sales.seatBreakdown(db, saleId);
  assert.equal(seats.length, 2);
  const sale = db.get('SELECT * FROM sales WHERE id = ?', saleId);
  assert.equal(seats.reduce((x, s) => x + s.net, 0), sale.subtotal_cents);
  assert.equal(seats.reduce((x, s) => x + s.service, 0), sale.service_cents);
  assert.equal(seats.reduce((x, s) => x + s.tax, 0), sale.tax_cents);
  assert.equal(seats.reduce((x, s) => x + s.total, 0), sale.total_cents);
  assert.equal(seats[1].lines.length, 2);
  // a single-seat bill still prints as one seat holding the whole total
  const one = sales.createOrder(db, { tenant, branchId, userId: users.cashier });
  sales.addLine(db, { tenant, saleId: one, menuItemId: menu.burger, qty: 1 });
  const single = sales.seatBreakdown(db, one);
  assert.equal(single.length, 1);
  assert.equal(single[0].total, db.get('SELECT total_cents FROM sales WHERE id = ?', one).total_cents);
});

test('an idle session is locked and needs the password to reopen', async () => {
  const { createApp } = await import('../src/server.js');
  const { seed } = await import('../src/seed.js');
  const db = testDb();
  seed(db);
  const server = createApp({ db, log: false });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let res = await fetch(`${base}/login`);
    const jar = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const token = (await res.text()).match(/name="_csrf" value="([^"]+)"/)[1];
    res = await fetch(`${base}/login`, {
      method: 'POST', redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: jar },
      body: new URLSearchParams({ email: 'cashier@zeitoun.local', password: 'cashier1234', _csrf: token }),
    });
    const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') || jar;
    const sid = cookie.split('=')[1];
    // pretend the till has been untouched for two hours
    const old = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
    db.run('UPDATE sessions SET last_seen = ? WHERE id = ?', old, sid);
    res = await fetch(`${base}/pos`, { redirect: 'manual', headers: { cookie } });
    assert.equal(res.status, 302);
    assert.match(res.headers.get('location'), /^\/lock\?next=/);
    assert.equal(db.get('SELECT locked FROM sessions WHERE id = ?', sid).locked, 1);

    // wrong password keeps it locked
    res = await fetch(`${base}/lock`, { headers: { cookie } });
    const lockHtml = await res.text();
    const lockToken = lockHtml.match(/name="_csrf" value="([^"]+)"/)[1];
    res = await fetch(`${base}/lock`, {
      method: 'POST', redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded', cookie },
      body: new URLSearchParams({ password: 'nope', next: '/pos', _csrf: lockToken }),
    });
    assert.equal(res.status, 401);
    assert.equal(db.get('SELECT locked FROM sessions WHERE id = ?', sid).locked, 1);

    // the right password reopens it and lands back on the page they wanted
    res = await fetch(`${base}/lock`, {
      method: 'POST', redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded', cookie },
      body: new URLSearchParams({ password: 'cashier1234', next: '/pos', _csrf: lockToken }),
    });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/pos');
    assert.equal(db.get('SELECT locked FROM sessions WHERE id = ?', sid).locked, 0);
    res = await fetch(`${base}/pos`, { headers: { cookie } });
    assert.equal(res.status, 200);
  } finally {
    server.close();
  }
});

test('bulk repricing moves a whole category and logs it, leaving other categories alone', async () => {
  const { seed } = await import('../src/seed.js');
  const catalog = await import('../src/services/catalog.js');
  const db = testDb();
  seed(db);
  const tenant = db.get('SELECT * FROM tenants WHERE id = 1');
  const cat = db.get("SELECT * FROM categories WHERE tenant_id = 1 AND name = 'مشويات'");
  const before = db.all('SELECT id, price_cents FROM menu_items WHERE category_id = ? AND variant_of IS NULL', cat.id);
  const other = db.get('SELECT price_cents FROM menu_items WHERE category_id != ? LIMIT 1', cat.id).price_cents;
  const changes = catalog.repriceCategory(db, { tenantId: tenant.id, categoryId: cat.id, percent: 10, roundTo: 100 });
  assert.ok(changes.length > 0);
  for (const c of changes) {
    assert.equal(c.to, Math.round((c.from * 1.1) / 100) * 100, 'ten percent, rounded to the pound');
  }
  const after = db.all('SELECT price_cents FROM menu_items WHERE category_id = ? AND variant_of IS NULL', cat.id);
  assert.ok(after.every((a, i) => a.price_cents >= before[i].price_cents));
  assert.equal(db.get('SELECT price_cents FROM menu_items WHERE category_id != ? LIMIT 1', cat.id).price_cents, other, 'other categories untouched');
  const logged = db.get("SELECT * FROM audit_log WHERE action = 'menu.reprice' ORDER BY id DESC LIMIT 1");
  assert.ok(logged, 'the change is in the audit log');
  assert.match(logged.detail, /\+10%/);
});

test('setting exact prices skips unchanged items and refuses a nonsense bulk percentage', async () => {
  const { seed } = await import('../src/seed.js');
  const catalog = await import('../src/services/catalog.js');
  const db = testDb();
  seed(db);
  const items = db.all('SELECT id, price_cents FROM menu_items WHERE tenant_id = 1 LIMIT 3');
  const changes = catalog.setPrices(db, {
    tenantId: 1,
    prices: [{ id: items[0].id, priceCents: 9999 }, { id: items[1].id, priceCents: items[1].price_cents }],
  });
  assert.equal(changes.length, 1, 'only the changed item is written');
  assert.equal(db.get('SELECT price_cents FROM menu_items WHERE id = ?', items[0].id).price_cents, 9999);
  const cat = db.get('SELECT id FROM categories WHERE tenant_id = 1 LIMIT 1');
  assert.throws(() => catalog.repriceCategory(db, { tenantId: 1, categoryId: cat.id, percent: 0 }), /مش صفر/);
  assert.throws(() => catalog.repriceCategory(db, { tenantId: 1, categoryId: cat.id, percent: 5000 }), /بين/);
});

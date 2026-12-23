import test from 'node:test';
import assert from 'node:assert/strict';
import { testDb } from './helpers.js';
import { seed } from '../src/seed.js';
import * as importer from '../src/services/importer.js';

function setup() {
  const db = testDb();
  const { tenantId } = seed(db);
  const tenant = db.get('SELECT * FROM tenants WHERE id = ?', tenantId);
  const branchId = db.get('SELECT id FROM branches WHERE tenant_id = ?', tenantId).id;
  return { db, tenant, branchId };
}

test('CSV parsing handles quotes, commas inside a field and a header row', () => {
  const rows = importer.parseCsv('name,price\n"كفتة, مشوية",180\n"بيتزا ""خاصة""",95\n');
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[1], ['كفتة, مشوية', '180']);
  assert.deepEqual(rows[2], ['بيتزا "خاصة"', '95']);
});

test('menu import previews without writing, then imports on commit', () => {
  const { db, tenant, branchId } = setup();
  const before = db.get('SELECT COUNT(*) AS n FROM menu_items WHERE tenant_id = ?', tenant.id).n;
  const csv = 'name,price,category,name_en,station\nسمك بلطي,220,مشويات,Tilapia,grill\nعصير مانجو,40,مشروبات,Mango juice,bar\n';
  const preview = importer.preview(db, tenant.id, 'menu', csv);
  assert.equal(preview.total, 2);
  assert.equal(preview.parsed.length, 2);
  assert.equal(preview.errors.length, 0);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM menu_items WHERE tenant_id = ?', tenant.id).n, before, 'preview writes nothing');

  const res = importer.commit(db, { tenant, branchId, kind: 'menu', text: csv });
  assert.equal(res.created, 2);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM menu_items WHERE tenant_id = ?', tenant.id).n, before + 2);
  const fish = db.get("SELECT * FROM menu_items WHERE tenant_id = ? AND name = 'سمك بلطي'", tenant.id);
  assert.equal(fish.price_cents, 22000);
  assert.equal(fish.station, 'grill');
  const cat = db.get('SELECT * FROM categories WHERE id = ?', fish.category_id);
  assert.equal(cat.name, 'مشويات');
});

test('a bad line is reported by line number and blocks the commit', () => {
  const { db, tenant, branchId } = setup();
  const csv = 'name,price\nكفتة,180\n,99\nسمك,abc\n';
  const preview = importer.preview(db, tenant.id, 'menu', csv);
  assert.equal(preview.parsed.length, 1);
  assert.equal(preview.errors.length, 2);
  assert.equal(preview.errors[0].line, 3, 'the blank name is line 3');
  assert.equal(preview.errors[1].line, 4, 'the bad price is line 4');
  assert.throws(() => importer.commit(db, { tenant, branchId, kind: 'menu', text: csv }), /Fix 2 line/);
});

test('existing items are skipped by default and updated only when asked', () => {
  const { db, tenant, branchId } = setup();
  const csv = 'name,price\nبرجر لحمة,250\n';
  const skip = importer.commit(db, { tenant, branchId, kind: 'menu', text: csv });
  assert.equal(skip.skipped, 1);
  assert.equal(skip.created, 0);
  const update = importer.commit(db, { tenant, branchId, kind: 'menu', text: csv, updateExisting: true });
  assert.equal(update.updated, 1);
  const row = db.get("SELECT price_cents FROM menu_items WHERE name = 'برجر لحمة' AND variant_of IS NULL");
  assert.equal(row.price_cents, 25000);
});

test('stock import creates items and puts the opening quantity in the warehouse', () => {
  const { db, tenant, branchId } = setup();
  const csv = 'name,unit,cost,reorder,qty\nسكر بني,kg,42,5,30\n';
  const res = importer.commit(db, { tenant, branchId, kind: 'stock', text: csv });
  assert.equal(res.created, 1);
  const item = db.get("SELECT * FROM stock_items WHERE tenant_id = ? AND name = 'سكر بني'", tenant.id);
  assert.equal(item.unit, 'kg');
  assert.equal(item.cost_cents, 4200);
  const wh = db.get('SELECT id FROM warehouses WHERE tenant_id = ? AND branch_id = ? ORDER BY id LIMIT 1', tenant.id, branchId);
  const level = db.get('SELECT qty FROM stock_levels WHERE warehouse_id = ? AND stock_item_id = ?', wh.id, item.id);
  assert.equal(level.qty, 30);
});

test('labour cost uses the rate in force on the day, so a raise does not rewrite history', async () => {
  const reports = await import('../src/services/reports.js');
  const { db, tenant } = setup();
  const user = db.get("SELECT * FROM users WHERE tenant_id = ? AND role = 'waiter'", tenant.id);
  const oldDay = '2026-12-01';
  const newDay = '2026-12-20';
  db.run('INSERT INTO staff_clock (tenant_id, branch_id, user_id, clock_in, clock_out, work_date) VALUES (?,?,?,?,?,?)',
    tenant.id, user.branch_id, user.id, `${oldDay}T10:00:00Z`, `${oldDay}T20:00:00Z`, oldDay);
  db.run('INSERT INTO staff_clock (tenant_id, branch_id, user_id, clock_in, clock_out, work_date) VALUES (?,?,?,?,?,?)',
    tenant.id, user.branch_id, user.id, `${newDay}T10:00:00Z`, `${newDay}T20:00:00Z`, newDay);
  db.run("INSERT INTO user_rates (tenant_id, user_id, effective_from, rate_cents, created_at) VALUES (?,?,?,?,?)",
    tenant.id, user.id, oldDay, 3000, '2026-12-01T00:00:00Z');
  db.run("INSERT INTO user_rates (tenant_id, user_id, effective_from, rate_cents, created_at) VALUES (?,?,?,?,?)",
    tenant.id, user.id, newDay, 4000, '2026-12-20T00:00:00Z');

  const before = reports.labourCost(db, tenant.id, oldDay, newDay);
  const me = before.people.find((p) => p.user_id === user.id);
  assert.equal(me.hours, 20);
  assert.equal(me.cost_cents, 10 * 3000 + 10 * 4000, 'ten hours at each rate');
  const oldOnly = reports.labourCost(db, tenant.id, oldDay, oldDay);
  const meOld = oldOnly.people.find((p) => p.user_id === user.id);
  assert.equal(meOld.cost_cents, 30000);

  // a raise from today must not touch the old day
  db.run("INSERT INTO user_rates (tenant_id, user_id, effective_from, rate_cents, created_at) VALUES (?,?,?,?,?)",
    tenant.id, user.id, '2027-01-01', 6000, '2027-01-01T00:00:00Z');
  const after = reports.labourCost(db, tenant.id, oldDay, oldDay);
  assert.equal(after.people.find((p) => p.user_id === user.id).cost_cents, 30000);
});

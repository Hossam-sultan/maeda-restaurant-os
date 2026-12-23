import { openDb } from '../src/db.js';
import { createUser } from '../src/auth.js';
import { now, localDate } from '../src/util.js';

export function testDb() {
  return openDb(':memory:');
}

export function seedBase(db) {
  const ts = now();
  const t = db.run(
    `INSERT INTO tenants (name, name_en, currency, timezone, tax_rate, service_rate, created_at) VALUES (?,?,?,?,?,?,?)`,
    'مطعم الاختبار', 'Test Restaurant', 'EGP', 'Africa/Cairo', 14, 0, ts,
  );
  const tenantId = Number(t.lastInsertRowid);
  const tenant = db.get('SELECT * FROM tenants WHERE id = ?', tenantId);
  const br = db.run("INSERT INTO branches (tenant_id, code, name, name_en, address, phone) VALUES (?,?,?,?,?,?)",
    tenantId, 'MAIN', 'الفرع الرئيسي', 'Main', 'القاهرة', '01000000000');
  const branchId = Number(br.lastInsertRowid);
  const mw = db.run("INSERT INTO warehouses (tenant_id, branch_id, code, name, name_en, kind) VALUES (?,?,?,?,?,?)",
    tenantId, branchId, 'MAIN-STORE', 'المخزن الرئيسي', 'Main store', 'main');
  const kw = db.run("INSERT INTO warehouses (tenant_id, branch_id, code, name, name_en, kind) VALUES (?,?,?,?,?,?)",
    tenantId, branchId, 'KITCHEN', 'مخزن المطبخ', 'Kitchen store', 'kitchen');
  const mainWhId = Number(mw.lastInsertRowid);
  const kitchenWhId = Number(kw.lastInsertRowid);

  const users = {};
  users.owner = createUser(db, { tenantId, branchId, name: 'صاحب المطعم', email: 'owner@test.local', password: 'owner1234', role: 'owner' });
  users.manager = createUser(db, { tenantId, branchId, name: 'مدير', email: 'manager@test.local', password: 'manager1234', role: 'manager' });
  users.cashier = createUser(db, { tenantId, branchId, name: 'كاشير', email: 'cashier@test.local', password: 'cashier1234', role: 'cashier' });
  users.waiter = createUser(db, { tenantId, branchId, name: 'ويتر', email: 'waiter@test.local', password: 'waiter1234', role: 'waiter' });
  users.kitchen = createUser(db, { tenantId, branchId, name: 'شيف', email: 'kitchen@test.local', password: 'kitchen1234', role: 'kitchen' });
  users.storekeeper = createUser(db, { tenantId, branchId, name: 'أمين مخزن', email: 'store@test.local', password: 'store1234', role: 'storekeeper' });

  const mk = (name, unit, cost, reorder = 0) => {
    const r = db.run('INSERT INTO stock_items (tenant_id, name, unit, cost_cents, reorder_level, created_at) VALUES (?,?,?,?,?,?)',
      tenantId, name, unit, cost, reorder, ts);
    return Number(r.lastInsertRowid);
  };
  const stock = {
    beef: mk('لحمة مفرومة', 'kg', 30000, 10),
    bread: mk('عيش برجر', 'pc', 300, 100),
    cheese: mk('جبنة شيدر', 'kg', 25000, 2),
    oil: mk('زيت', 'l', 8000, 5),
    potato: mk('بطاطس', 'kg', 2500, 10),
    cola: mk('كولا', 'pc', 800, 24),
  };

  const cat = db.run("INSERT INTO categories (tenant_id, name, name_en, sort) VALUES (?,?,?,?)", tenantId, 'ساندوتشات', 'Sandwiches', 1);
  const catId = Number(cat.lastInsertRowid);
  const mi = (name, nameEn, price, station) => {
    const r = db.run('INSERT INTO menu_items (tenant_id, category_id, name, name_en, price_cents, station, created_at) VALUES (?,?,?,?,?,?,?)',
      tenantId, catId, name, nameEn, price, station, ts);
    return Number(r.lastInsertRowid);
  };
  const menu = {
    burger: mi('برجر لحم', 'Beef burger', 12000, 'grill'),
    fries: mi('بطاطس مقلية', 'Fries', 3500, 'fry'),
    cola: mi('كولا', 'Cola', 1500, 'bar'),
  };
  db.run('INSERT INTO recipe_lines (menu_item_id, stock_item_id, qty) VALUES (?,?,?)', menu.burger, stock.beef, 0.15);
  db.run('INSERT INTO recipe_lines (menu_item_id, stock_item_id, qty) VALUES (?,?,?)', menu.burger, stock.bread, 1);
  db.run('INSERT INTO recipe_lines (menu_item_id, stock_item_id, qty) VALUES (?,?,?)', menu.burger, stock.cheese, 0.03);
  db.run('INSERT INTO recipe_lines (menu_item_id, stock_item_id, qty) VALUES (?,?,?)', menu.fries, stock.potato, 0.25);
  db.run('INSERT INTO recipe_lines (menu_item_id, stock_item_id, qty) VALUES (?,?,?)', menu.fries, stock.oil, 0.05);
  db.run('INSERT INTO recipe_lines (menu_item_id, stock_item_id, qty) VALUES (?,?,?)', menu.cola, stock.cola, 1);

  // Opening stock in the kitchen warehouse
  for (const [id, qty] of [[stock.beef, 20], [stock.bread, 200], [stock.cheese, 5], [stock.oil, 20], [stock.potato, 40], [stock.cola, 100]]) {
    db.run('INSERT INTO stock_levels (warehouse_id, stock_item_id, qty) VALUES (?,?,?)', kitchenWhId, id, qty);
    db.run('INSERT INTO stock_levels (warehouse_id, stock_item_id, qty) VALUES (?,?,?)', mainWhId, id, 0);
  }

  const sup = db.run('INSERT INTO suppliers (tenant_id, name, phone, opening_balance_cents, created_at) VALUES (?,?,?,?,?)',
    tenantId, 'مورد اللحوم', '01111111111', 0, ts);
  const supplierId = Number(sup.lastInsertRowid);

  const tbl = db.run('INSERT INTO tables_ (tenant_id, branch_id, code, seats, zone, status, qr_token) VALUES (?,?,?,?,?,?,?)',
    tenantId, branchId, 'T1', 4, 'الصالة', 'free', 'qrtoken1');
  const tableId = Number(tbl.lastInsertRowid);

  const cust = db.run('INSERT INTO customers (tenant_id, name, phone, credit_limit_cents, created_at) VALUES (?,?,?,?,?)',
    tenantId, 'شركة النور', '01222222222', 500000, ts);
  const customerId = Number(cust.lastInsertRowid);

  const tenantFresh = db.get('SELECT * FROM tenants WHERE id = ?', tenantId);
  return { db, tenant: tenantFresh, tenantId, branchId, mainWhId, kitchenWhId, users, stock, menu, supplierId, tableId, customerId, categoryId: catId };
}

export function todayIn(tenant) {
  return localDate(now(), tenant.timezone);
}

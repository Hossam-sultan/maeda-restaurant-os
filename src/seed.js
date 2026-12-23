import crypto from 'node:crypto';
import { openDb } from './db.js';
import { createUser } from './auth.js';
import { now, localDate, addDays } from './util.js';
import { createOrder, addLine, checkout, setLineSeat } from './services/sales.js';
import { openShift } from './services/shifts.js';
import { createPurchase, receivePurchase } from './services/purchasing.js';
import { createExpense } from './services/expenses.js';
import { makeVariants } from './services/catalog.js';
import { issueCard } from './services/giftcards.js';
import { addEntry as addRota, weekStart, weekDays } from './services/rota.js';
import * as resv from './services/reservations.js';
import { countStock, addMove } from './services/inventory.js';
import * as targetsSvc from './services/targets.js';

function rnd(seed) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

export function seed(db, { force = false } = {}) {
  const existing = db.get('SELECT id FROM tenants LIMIT 1');
  if (existing && !force) return { skipped: true, tenantId: existing.id };
  if (existing && force) {
    for (const t of ['sale_line_addons', 'sale_lines', 'sale_return_lines', 'sale_returns', 'payments', 'sales', 'purchase_lines', 'purchases', 'supplier_payments', 'customer_ledger', 'stock_moves', 'stock_count_lines', 'stock_counts', 'transfer_lines', 'transfers', 'stock_levels', 'recipe_lines', 'menu_items', 'addons', 'categories', 'stock_items', 'expenses', 'cash_movements', 'shifts', 'tables_', 'warehouses', 'branches', 'customers', 'suppliers', 'audit_log', 'counters', 'sessions', 'users', 'tenants']) {
      db.run(`DELETE FROM ${t}`);
    }
  }
  const ts = now();
  const t = db.run(
    `INSERT INTO tenants (name, name_en, currency, timezone, tax_rate, service_rate, tax_number, receipt_footer, created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    'مطعم زيتون', 'Zeitoun Restaurant', 'EGP', 'Africa/Cairo', 14, 10, '200-123-456', 'شكرًا لزيارتكم — Zeitoun', ts,
  );
  const tenantId = Number(t.lastInsertRowid);
  const tenant = db.get('SELECT * FROM tenants WHERE id = ?', tenantId);

  const branchId = Number(db.run(
    'INSERT INTO branches (tenant_id, code, name, name_en, address, phone) VALUES (?,?,?,?,?,?)',
    tenantId, 'ZTN', 'زيتون — المعادي', 'Zeitoun — Maadi', '١٢ شارع ٩، المعادي، القاهرة', '01225757233',
  ).lastInsertRowid);
  const mainWh = Number(db.run('INSERT INTO warehouses (tenant_id, branch_id, code, name, name_en, kind) VALUES (?,?,?,?,?,?)',
    tenantId, branchId, 'ZTN-MAIN', 'المخزن الرئيسي', 'Main store', 'main').lastInsertRowid);
  const kitchenWh = Number(db.run('INSERT INTO warehouses (tenant_id, branch_id, code, name, name_en, kind) VALUES (?,?,?,?,?,?)',
    tenantId, branchId, 'ZTN-KITCHEN', 'مخزن المطبخ', 'Kitchen store', 'kitchen').lastInsertRowid);
  const barWh = Number(db.run('INSERT INTO warehouses (tenant_id, branch_id, code, name, name_en, kind) VALUES (?,?,?,?,?,?)',
    tenantId, branchId, 'ZTN-BAR', 'مخزن البار', 'Bar store', 'bar').lastInsertRowid);

  // ---- staff ----
  const users = {};
  users.owner = createUser(db, { tenantId, branchId, name: 'حسام — صاحب المطعم', email: 'owner@zeitoun.local', password: 'owner1234', role: 'owner', phone: '01000000001' });
  users.manager = createUser(db, { tenantId, branchId, name: 'أحمد — المدير', email: 'manager@zeitoun.local', password: 'manager1234', role: 'manager', phone: '01000000002' });
  users.cashier = createUser(db, { tenantId, branchId, name: 'منة — كاشير', email: 'cashier@zeitoun.local', password: 'cashier1234', role: 'cashier', phone: '01000000003' });
  users.waiter = createUser(db, { tenantId, branchId, name: 'كريم — ويتر', email: 'waiter@zeitoun.local', password: 'waiter1234', role: 'waiter', phone: '01000000004' });
  users.kitchen = createUser(db, { tenantId, branchId, name: 'شيف محمود', email: 'kitchen@zeitoun.local', password: 'kitchen1234', role: 'kitchen', phone: '01000000005' });
  users.store = createUser(db, { tenantId, branchId, name: 'عم صابر — المخزن', email: 'store@zeitoun.local', password: 'store1234', role: 'storekeeper', phone: '01000000006' });

  // ---- stock ----
  const stockDefs = [
    ['لحمة مفرومة', 'Minced beef', 'kg', 32000, 15], ['فراخ صدور', 'Chicken breast', 'kg', 21000, 12],
    ['عيش برجر', 'Burger buns', 'pc', 300, 120], ['عيش بلدي', 'Baladi bread', 'pc', 150, 200],
    ['جبنة شيدر', 'Cheddar', 'kg', 26000, 3], ['طماطم', 'Tomatoes', 'kg', 2500, 15],
    ['خيار', 'Cucumber', 'kg', 2000, 8], ['بطاطس', 'Potatoes', 'kg', 2400, 25],
    ['زيت', 'Cooking oil', 'l', 7800, 20], ['أرز', 'Rice', 'kg', 3600, 20],
    ['مكرونة', 'Pasta', 'kg', 2800, 12], ['دقيق', 'Flour', 'kg', 2200, 15],
    ['سكر', 'Sugar', 'kg', 2800, 10], ['شاي', 'Tea', 'kg', 18000, 2],
    ['قهوة', 'Coffee', 'kg', 45000, 2], ['لبن', 'Milk', 'l', 3400, 20],
    ['كولا', 'Cola can', 'pc', 800, 60], ['مياه', 'Water bottle', 'pc', 400, 60],
    ['شوكولاتة', 'Chocolate', 'kg', 42000, 2], ['بهارات', 'Spices mix', 'kg', 15000, 3],
  ];
  const stock = {};
  for (const [name, en, unit, cost, reorder] of stockDefs) {
    stock[name] = Number(db.run('INSERT INTO stock_items (tenant_id, name, name_en, unit, cost_cents, reorder_level, active, created_at) VALUES (?,?,?,?,?,?,1,?)',
      tenantId, name, en, unit, cost, reorder, ts).lastInsertRowid);
  }

  // ---- menu ----
  const cats = {};
  for (const [name, en, sort] of [['مشويات', 'Grills', 1], ['ساندوتشات', 'Sandwiches', 2], ['مقبلات', 'Starters', 3], ['مشروبات', 'Drinks', 4], ['حلويات', 'Desserts', 5]]) {
    cats[name] = Number(db.run('INSERT INTO categories (tenant_id, name, name_en, sort, active) VALUES (?,?,?,?,1)', tenantId, name, en, sort).lastInsertRowid);
  }
  const menuDefs = [
    ['برجر لحمة', 'Beef burger', 'ساندوتشات', 13500, 'grill', [['لحمة مفرومة', 0.15], ['عيش برجر', 1], ['جبنة شيدر', 0.03], ['طماطم', 0.03]]],
    ['برجر فراخ', 'Chicken burger', 'ساندوتشات', 12000, 'grill', [['فراخ صدور', 0.16], ['عيش برجر', 1], ['طماطم', 0.03]]],
    ['كفتة مشوية', 'Grilled kofta', 'مشويات', 18000, 'grill', [['لحمة مفرومة', 0.25], ['بهارات', 0.005], ['عيش بلدي', 2]]],
    ['فراخ مشوية', 'Grilled chicken', 'مشويات', 21000, 'grill', [['فراخ صدور', 0.3], ['بهارات', 0.008]]],
    ['بطاطس مقلية', 'French fries', 'مقبلات', 3500, 'fry', [['بطاطس', 0.25], ['زيت', 0.05]]],
    ['سلطة خضرا', 'Green salad', 'مقبلات', 3000, 'cold', [['خيار', 0.08], ['طماطم', 0.1]]],
    ['مكرونة بشاميل', 'Pasta bechamel', 'مشويات', 16000, 'kitchen', [['مكرونة', 0.12], ['لحمة مفرومة', 0.1], ['لبن', 0.1], ['دقيق', 0.02]]],
    ['أرز', 'Rice', 'مقبلات', 2500, 'kitchen', [['أرز', 0.15]]],
    ['كولا', 'Cola', 'مشروبات', 1500, 'bar', [['كولا', 1]]],
    ['مياه', 'Water', 'مشروبات', 700, 'bar', [['مياه', 1]]],
    ['شاي', 'Tea', 'مشروبات', 1200, 'bar', [['شاي', 0.005], ['سكر', 0.01]]],
    ['قهوة تركي', 'Turkish coffee', 'مشروبات', 2000, 'bar', [['قهوة', 0.008], ['سكر', 0.01]]],
    ['كيك شوكولاتة', 'Chocolate cake', 'حلويات', 8000, 'cold', [['شوكولاتة', 0.04], ['دقيق', 0.05], ['سكر', 0.03]]],
  ];
  const menu = {};
  for (const [name, en, cat, price, station, recipe] of menuDefs) {
    const id = Number(db.run('INSERT INTO menu_items (tenant_id, category_id, name, name_en, price_cents, station, prep_minutes, active, created_at) VALUES (?,?,?,?,?,?,?,1,?)',
      tenantId, cats[cat], name, en, price, station, station === 'bar' ? 3 : 12, ts).lastInsertRowid);
    menu[name] = id;
    for (const [ing, qty] of recipe) {
      db.run('INSERT INTO recipe_lines (menu_item_id, stock_item_id, qty) VALUES (?,?,?)', id, stock[ing], qty);
    }
  }
  // option groups: size on the burger, doneness on the kofta
  const sizeGroup = Number(db.run('INSERT INTO menu_option_groups (tenant_id, menu_item_id, name, name_en, required, min_select, max_select, sort) VALUES (?,?,?,?,?,?,?,?)',
    tenantId, menu['برجر لحمة'], 'الحجم', 'Size', 1, 1, 1, 1).lastInsertRowid);
  db.run('INSERT INTO menu_option_items (group_id, name, name_en, price_cents, sort) VALUES (?,?,?,?,?)', sizeGroup, 'عادي', 'Regular', 0, 1);
  db.run('INSERT INTO menu_option_items (group_id, name, name_en, price_cents, stock_item_id, qty, sort) VALUES (?,?,?,?,?,?,?)',
    sizeGroup, 'كبير', 'Large', 2500, stock['لحمة مفرومة'], 0.05, 2);
  const cookGroup = Number(db.run('INSERT INTO menu_option_groups (tenant_id, menu_item_id, name, name_en, required, min_select, max_select, sort) VALUES (?,?,?,?,?,?,?,?)',
    tenantId, menu['كفتة مشوية'], 'السواء', 'Doneness', 1, 1, 1, 1).lastInsertRowid);
  for (const [n, en] of [['وسط', 'Medium'], ['مستوي', 'Well done']]) {
    db.run('INSERT INTO menu_option_items (group_id, name, name_en, price_cents, sort) VALUES (?,?,?,?,?)', cookGroup, n, en, 0, 1);
  }
  // nested modifiers: pick a cheese on the kofta, then which cheese
  const cheeseGroup = Number(db.run('INSERT INTO menu_option_groups (tenant_id, menu_item_id, name, name_en, required, min_select, max_select, sort) VALUES (?,?,?,?,?,?,?,?)',
    tenantId, menu['كفتة مشوية'], 'إضافة جبنة', 'Add cheese', 0, 0, 1, 2).lastInsertRowid);
  const cheeseYes = Number(db.run('INSERT INTO menu_option_items (group_id, name, name_en, price_cents, sort) VALUES (?,?,?,?,?)',
    cheeseGroup, 'جبنة', 'Cheese', 1000, 1).lastInsertRowid);
  db.run('INSERT INTO menu_option_items (group_id, name, name_en, price_cents, sort) VALUES (?,?,?,?,?)', cheeseGroup, 'بدون', 'No cheese', 0, 2);
  const cheeseKind = Number(db.run('INSERT INTO menu_option_groups (tenant_id, menu_item_id, option_item_id, name, name_en, required, min_select, max_select, sort) VALUES (?,?,?,?,?,?,?,?,?)',
    tenantId, menu['كفتة مشوية'], cheeseYes, 'نوع الجبنة', 'Which cheese', 1, 1, 1, 1).lastInsertRowid);
  for (const [n, en, price] of [['شيدر', 'Cheddar', 0], ['رومي', 'Roumi', 500], ['موزاريلا', 'Mozzarella', 500]]) {
    db.run('INSERT INTO menu_option_items (group_id, name, name_en, price_cents, sort) VALUES (?,?,?,?,?)', cheeseKind, n, en, price, 1);
  }

  // turn the burger sizes into real variant items (own price, own recipe)
  makeVariants(db, tenantId, menu['برجر لحمة'], sizeGroup);
  db.run('INSERT INTO addons (tenant_id, name, name_en, price_cents, stock_item_id, qty, active) VALUES (?,?,?,?,?,?,1)',
    tenantId, 'جبنة زيادة', 'Extra cheese', 1500, stock['جبنة شيدر'], 0.02);
  db.run('INSERT INTO addons (tenant_id, name, name_en, price_cents, stock_item_id, qty, active) VALUES (?,?,?,?,?,?,1)',
    tenantId, 'بيكون', 'Bacon', 2500, stock['لحمة مفرومة'], 0.03);

  // ---- opening stock ----
  for (const [name, itemId] of Object.entries(stock)) {
    const qty = name === 'كولا' || name === 'مياه' ? 120 : name === 'لحمة مفرومة' || name === 'فراخ صدور' ? 25 : 40;
    db.run('INSERT INTO stock_levels (warehouse_id, stock_item_id, qty) VALUES (?,?,?)', kitchenWh, itemId, qty);
    db.run('INSERT INTO stock_levels (warehouse_id, stock_item_id, qty) VALUES (?,?,?)', mainWh, itemId, Math.round(qty * 1.5));
    db.run('INSERT INTO stock_levels (warehouse_id, stock_item_id, qty) VALUES (?,?,?)', barWh, itemId, 0);
  }

  // ---- tables ----
  for (let i = 1; i <= 10; i++) {
    db.run('INSERT INTO tables_ (tenant_id, branch_id, code, seats, zone, status, qr_token) VALUES (?,?,?,?,?,?,?)',
      tenantId, branchId, `T${i}`, i <= 4 ? 4 : 2, i <= 6 ? 'الصالة' : 'التراس', 'free', crypto.randomBytes(9).toString('hex'));
  }

  // ---- suppliers ----
  const suppliers = [
    ['مورد اللحوم — الحاج سيد', '01111111111', 0],
    ['خضار وفاكهة — سوق العبور', '01222222222', 0],
    ['مشروبات — شركة النيل', '01333333333', 0],
  ].map(([name, phone, opening]) => Number(db.run('INSERT INTO suppliers (tenant_id, name, phone, opening_balance_cents, active, created_at) VALUES (?,?,?,?,1,?)',
    tenantId, name, phone, opening, ts).lastInsertRowid));

  // ---- customers ----
  const custDefs = [['شركة النور — توصيل مكاتب', '01277777777', 300000], ['مطعم الفرع الثاني', '01288888888', 100000], ['عميل دليفري دائم — م. هشام', '01299999999', 50000]];
  const customers = custDefs.map(([name, phone, limit]) => Number(db.run('INSERT INTO customers (tenant_id, name, phone, credit_limit_cents, active, created_at) VALUES (?,?,?,?,1,?)',
    tenantId, name, phone, limit, ts).lastInsertRowid));

  // customer portal login for the first customer
  createUser(db, {
    tenantId, branchId, customerId: customers[0], name: 'شركة النور', email: 'customer@zeitoun.local',
    password: 'customer1234', role: 'customer', phone: '01277777777',
  });

  // ---- a received purchase, so payables have something real ----
  const po = createPurchase(db, {
    tenant: tenant, branchId, supplierId: suppliers[0], userId: users.store,
    lines: [
      { stockItemId: stock['لحمة مفرومة'], qty: 20, unitCostCents: 31500 },
      { stockItemId: stock['فراخ صدور'], qty: 15, unitCostCents: 20500 },
    ],
    taxRate: 14, notes: 'توريد بداية الشهر',
  });
  receivePurchase(db, { tenant, purchaseId: po, userId: users.store });

  // ---- open a shift and make some real sales over the last 3 days ----
  const shiftId = openShift(db, { tenant, branchId, userId: users.cashier, openingFloatCents: 50000 });
  const rand = rnd(42);
  const optsFor = (menuItemId) => {
    // top-level groups only; a nested group is answered when its parent is chosen
    const groups = db.all('SELECT * FROM menu_option_groups WHERE menu_item_id = ? AND option_item_id IS NULL', menuItemId);
    const out = [];
    for (const g of groups) {
      if (!g.min_select) continue;
      const picks = db.all('SELECT id FROM menu_option_items WHERE group_id = ? ORDER BY sort, id LIMIT ?', g.id, g.min_select);
      for (const p of picks) {
        out.push({ optionItemId: p.id });
        const child = db.get('SELECT * FROM menu_option_groups WHERE option_item_id = ? AND min_select > 0 ORDER BY sort, id LIMIT 1', p.id);
        if (child) {
          const pick = db.get('SELECT id FROM menu_option_items WHERE group_id = ? ORDER BY sort, id LIMIT 1', child.id);
          if (pick) out.push({ optionItemId: pick.id });
        }
      }
    }
    return out;
  };
  const itemNames = Object.keys(menu);
  const today = localDate(ts, tenant.timezone);
  const days = [addDays(today, -2), addDays(today, -1), today];
  const methods = ['cash', 'cash', 'cash', 'card', 'wallet'];
  for (const day of days) {
    const count = day === today ? 9 : 14;
    for (let i = 0; i < count; i++) {
      const channel = rand() < 0.55 ? 'dine_in' : rand() < 0.5 ? 'takeaway' : 'delivery';
      const saleId = createOrder(db, {
        tenant, branchId, channel, userId: rand() < 0.5 ? users.cashier : users.waiter,
        riderName: channel === 'delivery' ? 'محمد الدليفري' : '',
        deliveryAddress: channel === 'delivery' ? 'شارع ٩ المعادي' : '',
      });
      const nItems = 1 + Math.floor(rand() * 4);
      for (let k = 0; k < nItems; k++) {
        const name = itemNames[Math.floor(rand() * itemNames.length)];
        addLine(db, { tenant, saleId, menuItemId: menu[name], qty: 1 + Math.floor(rand() * 2), options: optsFor(menu[name]) });
      }
      const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
      const method = methods[Math.floor(rand() * methods.length)];
      checkout(db, { tenant, saleId, payments: [{ method, amountCents: total }], userId: users.cashier });
      // backdate the demo sale to the day it belongs to
      const stamp = new Date(`${day}T12:00:00Z`).toISOString();
      db.run('UPDATE sales SET business_date = ?, created_at = ?, closed_at = ?, shift_id = ? WHERE id = ?',
        day, stamp, stamp, day === today ? shiftId : null, saleId);
      db.run('UPDATE payments SET business_date = ?, created_at = ? WHERE sale_id = ?', day, stamp, saleId);
      const done = new Date(new Date(stamp).getTime() + 25 * 60000).toISOString();
      db.run("UPDATE sale_lines SET kds_status = 'served' WHERE sale_id = ?", saleId);
      db.run('UPDATE sales SET closed_at = ? WHERE id = ?', done, saleId);
      db.run("UPDATE stock_moves SET business_date = ?, created_at = ? WHERE ref_type = 'sale' AND ref_id = ?", day, stamp, saleId);
    }
  }
  // a credit delivery order for the corporate customer
  const creditSale = createOrder(db, { tenant, branchId, channel: 'delivery', customerId: customers[0], userId: users.cashier });
  addLine(db, { tenant, saleId: creditSale, menuItemId: menu['برجر لحمة'], qty: 12, options: optsFor(menu['برجر لحمة']) });
  addLine(db, { tenant, saleId: creditSale, menuItemId: menu['كولا'], qty: 12 });
  const creditTotal = db.get('SELECT total_cents FROM sales WHERE id = ?', creditSale).total_cents;
  checkout(db, { tenant, saleId: creditSale, payments: [{ method: 'credit', amountCents: creditTotal }], userId: users.cashier });

  // a second branch with its own staff, clock-ins and sales, so branch against
  // branch has two real columns and not one plus a zero
  let branch2 = null;
  {
    const bToday = localDate(now(), tenant.timezone);
    branch2 = Number(db.run(
      'INSERT INTO branches (tenant_id, code, name, name_en, address, phone) VALUES (?,?,?,?,?,?)',
      tenantId, 'ZTN-N', 'زيتون — مدينة نصر', 'Zeitoun — Nasr City', '٥ شارع عباس العقاد، مدينة نصر، القاهرة', '01225757244',
    ).lastInsertRowid);
    const wh2 = Number(db.run('INSERT INTO warehouses (tenant_id, branch_id, code, name, name_en, kind) VALUES (?,?,?,?,?,?)',
      tenantId, branch2, 'ZTN-N-MAIN', 'مخزن مدينة نصر', 'Nasr City store', 'main').lastInsertRowid);
    // opening stock for the second branch: a shop that sells has stock on the
    // shelf, and a warehouse that starts empty goes negative on the first sale
    for (const item of db.all('SELECT id, cost_cents, reorder_level FROM stock_items WHERE tenant_id = ? AND active = 1', tenantId)) {
      const opening = Math.max(20, Number(item.reorder_level || 0) * 3);
      addMove(db, {
        tenantId, branchId: branch2, warehouseId: wh2, stockItemId: item.id,
        qty: opening, kind: 'adjust', refType: 'opening', unitCostCents: item.cost_cents,
        note: 'رصيد افتتاحي — فرع مدينة نصر', userId: users.store, tenant,
      });
    }
    const staff = [
      createUser(db, { tenantId, branchId: branch2, name: 'هالة — مديرة مدينة نصر', email: 'nasr.manager@zeitoun.local', password: 'manager1234', role: 'manager', phone: '01000000012' }),
      createUser(db, { tenantId, branchId: branch2, name: 'محمود — كاشير مدينة نصر', email: 'nasr.cashier@zeitoun.local', password: 'cashier1234', role: 'cashier', phone: '01000000013' }),
    ];
    const rate = [5500, 3300];
    staff.forEach((uid, i) => {
      db.run('INSERT INTO user_rates (tenant_id, user_id, effective_from, rate_cents, created_at) VALUES (?,?,?,?,?)',
        tenantId, uid, addDays(bToday, -60), rate[i], now());
      db.run('UPDATE users SET hourly_rate_cents = ? WHERE id = ?', rate[i], uid);
    });
    const items = db.all('SELECT id FROM menu_items WHERE tenant_id = ? AND active = 1 AND variant_of IS NULL ORDER BY id LIMIT 6', tenantId);
    for (const back of [2, 1, 0]) {
      const day = addDays(bToday, -back);
      for (const [i, uid] of staff.entries()) {
        const from = i === 0 ? '10:00' : '11:00';
        const to = i === 0 ? '20:00' : '21:00';
        db.run('INSERT INTO staff_clock (tenant_id, branch_id, user_id, clock_in, clock_out, work_date, note) VALUES (?,?,?,?,?,?,?)',
          tenantId, branch2, uid, `${day}T${from}:00`, `${day}T${to}:00`, day, '');
      }
      for (let i = 0; i < 5; i++) {
        const saleId = createOrder(db, { tenant, branchId: branch2, channel: i % 3 === 0 ? 'takeaway' : 'dine_in', userId: staff[1] });
        for (let k = 0; k < 1 + (i % 3); k++) {
          const it = items[(i + k) % items.length];
          if (it) addLine(db, { tenant, saleId, menuItemId: it.id, qty: 1 + (k % 2), options: optsFor(it.id) });
        }
        const total = db.get('SELECT total_cents FROM sales WHERE id = ?', saleId).total_cents;
        checkout(db, { tenant, saleId, payments: [{ method: i % 2 ? 'card' : 'cash', amountCents: total }], userId: staff[1] });
        const stamp = new Date(`${day}T13:00:00Z`).toISOString();
        db.run('UPDATE sales SET business_date = ?, created_at = ?, closed_at = ?, shift_id = NULL WHERE id = ?', day, stamp, stamp, saleId);
        db.run('UPDATE payments SET business_date = ?, created_at = ? WHERE sale_id = ?', day, stamp, saleId);
        db.run('UPDATE stock_moves SET business_date = ?, created_at = ? WHERE ref_type = ? AND ref_id = ?', day, stamp, 'sale', saleId);
      }
    }
    createExpense(db, { tenant, branchId: branch2, category: 'rent', description: 'إيجار مدينة نصر (حصة الأسبوع)', amountCents: 100000, method: 'cash', userId: staff[0] });
    createExpense(db, { tenant, branchId: branch2, category: 'supplies', description: 'مستلزمات تشغيل', amountCents: 30000, method: 'cash', userId: staff[0] });
  }

  // an open table order waiting in the kitchen
  const openSale = createOrder(db, { tenant, branchId, channel: 'dine_in', tableId: db.get('SELECT id FROM tables_ WHERE code = ?', 'T3').id, userId: users.waiter });
  addLine(db, { tenant, saleId: openSale, menuItemId: menu['كفتة مشوية'], qty: 2, options: optsFor(menu['كفتة مشوية']) });
  addLine(db, { tenant, saleId: openSale, menuItemId: menu['بطاطس مقلية'], qty: 2 });
  addLine(db, { tenant, saleId: openSale, menuItemId: menu['مياه'], qty: 2 });
  // two guests at the table: seat 1 has the kofte, seat 2 the fries and water,
  // so per-seat printing has something real to print
  {
    const ol = db.all('SELECT id, name_snapshot FROM sale_lines WHERE sale_id = ? ORDER BY id', openSale);
    const byName = (n) => ol.find((l) => l.name_snapshot.includes(n));
    if (byName('كفتة')) setLineSeat(db, { saleId: openSale, lineId: byName('كفتة').id, seat: 1 });
    for (const nm of ['بطاطس', 'مياه']) { const l = byName(nm); if (l) setLineSeat(db, { saleId: openSale, lineId: l.id, seat: 2 }); }
  }

  // gift cards
  issueCard(db, { tenant, amountCents: 50000, userId: users.owner, note: 'كارت هدية — عميل دليفري' });
  issueCard(db, { tenant, amountCents: 25000, userId: users.owner, note: 'كارت هدية — شركة النور' });

  // expenses
  createExpense(db, { tenant, branchId, category: 'gas', description: 'أنبوبة غاز', amountCents: 45000, method: 'cash', userId: users.manager });
  createExpense(db, { tenant, branchId, category: 'supplies', description: 'مناديل وأكياس', amountCents: 32000, method: 'cash', userId: users.cashier });
  createExpense(db, { tenant, branchId, category: 'maintenance', description: 'صيانة الشواية', amountCents: 150000, method: 'card', userId: users.manager });

  // staff rota: this week and last week, so the page shows a real schedule
  const rotaToday = localDate(now(), tenant.timezone);
  for (const weekOffset of [0, -7]) {
    const rotaDays = weekDays(weekStart(addDays(rotaToday, weekOffset)));
    rotaDays.forEach((day, i) => {
      const weekend = i === 6; // Friday: shorter day
      addRota(db, { tenant, branchId, userId: users.manager, workDate: day, start: '10:00', end: weekend ? '18:00' : '20:00', note: '' });
      addRota(db, { tenant, branchId, userId: users.cashier, workDate: day, start: '11:00', end: weekend ? '18:00' : '21:00', note: '' });
      addRota(db, { tenant, branchId, userId: users.waiter, workDate: day, start: '12:00', end: weekend ? '18:00' : '22:00', note: '' });
      if (i % 2 === 0) addRota(db, { tenant, branchId, userId: users.kitchen, workDate: day, start: '09:00', end: '17:00', note: 'وردية صبح' });
      else addRota(db, { tenant, branchId, userId: users.kitchen, workDate: day, start: '15:00', end: '23:00', note: 'وردية مسا' });
    });
  }

  // hourly rates, effective-dated so the demo shows a real labour percentage
  {
    const rates = [
      [users.manager, 6000], [users.cashier, 3500], [users.waiter, 3000],
      [users.kitchen, 4500], [users.store, 3000],
    ];
    const from = addDays(rotaToday, -60);
    for (const [uid, cents] of rates) {
      if (!uid) continue;
      db.run('INSERT INTO user_rates (tenant_id, user_id, effective_from, rate_cents, created_at) VALUES (?,?,?,?,?)',
        tenantId, uid, from, cents, now());
      db.run('UPDATE users SET hourly_rate_cents = ? WHERE id = ?', cents, uid);
    }
  }

  // a monthly target on both branches, so the comparison has something to check against
  {
    const month = String(rotaToday).slice(0, 7);
    const b2 = db.get("SELECT id FROM branches WHERE tenant_id = ? AND code = 'ZTN-N'", tenantId);
    targetsSvc.set(db, { tenant, branchId, month, salesCents: 2000000, foodCostPct: 33, labourPct: 22, userId: users.owner });
    if (b2) targetsSvc.set(db, { tenant, branchId: b2.id, month, salesCents: 900000, foodCostPct: 34, labourPct: 24, userId: users.owner });
  }

  // a second purchase at higher prices, so supplier price history shows a change
  {
    const lines = db.all('SELECT * FROM purchase_lines WHERE purchase_id = (SELECT id FROM purchases ORDER BY id LIMIT 1)');
    if (lines.length) {
      const po = createPurchase(db, {
        tenant, branchId, supplierId: suppliers[0], userId: users.store,
        lines: lines.map((l) => ({ stockItemId: l.stock_item_id, qty: l.qty, unitCostCents: Math.round(l.unit_cost_cents * 1.12) })),
        notes: 'ارتفاع أسعار المورد',
      });
      receivePurchase(db, { tenant, purchaseId: po, userId: users.store });
      db.run("UPDATE purchases SET order_date = ?, received_at = ? WHERE id = ?",
        addDays(rotaToday, -5), `${addDays(rotaToday, -5)}T10:00:00`, po);
      db.run("UPDATE supplier_prices SET purchased_at = ? WHERE purchase_id = ?", `${addDays(rotaToday, -5)}T10:00:00`, po);
      // the first purchase is the older one, so the demo reads as a price rise
      db.run("UPDATE supplier_prices SET purchased_at = ? WHERE purchase_id != ?", `${addDays(rotaToday, -12)}T10:00:00`, po);
    }
  }

  // two stock counts in the past, so the variance history has something to read
  {
    const items = db.all('SELECT id, name FROM stock_items WHERE tenant_id = ? ORDER BY id LIMIT 6', tenantId);
    const levels = db.all('SELECT stock_item_id, qty FROM stock_levels WHERE warehouse_id = ?', mainWh);
    const qtyOf = new Map(levels.map((l) => [l.stock_item_id, l.qty]));
    const rounds = [
      { back: 21, note: 'جرد آخر الشهر', misses: { 0: -0.4, 2: -0.25, 3: 0.1 } },
      { back: 7, note: 'جرد أسبوعي', misses: { 0: -0.15, 1: -0.3 } },
    ];
    for (const r of rounds) {
      const lines = items.map((it, idx) => ({
        stockItemId: it.id,
        countedQty: Math.max(0, Math.round(((qtyOf.get(it.id) || 0) + (r.misses[idx] || 0)) * 1000) / 1000),
      }));
      const id = countStock(db, { tenant, warehouseId: mainWh, lines, note: r.note, userId: users.store });
      const stamp = `${addDays(rotaToday, -r.back)}T09:30:00`;
      db.run('UPDATE stock_counts SET created_at = ?, closed_at = ? WHERE id = ?', stamp, stamp, id);
      db.run("UPDATE stock_moves SET created_at = ? WHERE ref_type = 'count' AND ref_id = ?", stamp, id);
    }
  }

  // clock-ins for the last three days, so planned vs actual has real data
  const clockPlan = [
    [users.manager, '10:00', '20:05'],
    [users.cashier, '11:00', '21:10'],
    [users.waiter, '12:00', '22:05'],
    [users.kitchen, '09:00', '17:02'],
  ];
  for (const back of [2, 1]) {
    const day = addDays(rotaToday, -back);
    for (const [uid, from, to] of clockPlan) {
      db.run('INSERT INTO staff_clock (tenant_id, branch_id, user_id, clock_in, clock_out, work_date, note) VALUES (?,?,?,?,?,?,?)',
        tenantId, branchId, uid, `${day}T${from}:00`, `${day}T${to}:00`, day, '');
    }
  }

  // bookings for today and tomorrow, and a door queue
  {
    const tables = db.all('SELECT id, code, seats FROM tables_ WHERE tenant_id = ? ORDER BY code', tenantId);
    const used = new Set();
    const pick = (n) => {
      const fits = tables.filter((t) => t.seats >= n);
      const free = fits.find((t) => !used.has(t.id)) || fits[0];
      if (free) used.add(free.id);
      return free;
    };
    const day = rotaToday;
    const bookings = [
      { name: 'عائلة عبد الرحمن', phone: '01001234567', partySize: 4, time: '14:00', note: 'عيد ميلاد — كيكة' },
      { name: 'م. سارة فهمي', phone: '01112345678', partySize: 2, time: '15:30', note: '' },
      { name: 'شركة النور', phone: '0223456789', partySize: 4, time: '20:00', note: 'فاتورة باسم الشركة' },
    ];
    for (const b of bookings) {
      try {
        resv.create(db, { tenant, branchId, ...b, date: day, tableId: pick(b.partySize).id, userId: users.manager });
      } catch { /* a clash in the demo data is fine */ }
    }
    const tomorrow = addDays(day, 1);
    try {
      resv.create(db, { tenant, branchId, name: 'أستاذ كريم', phone: '01276543210', partySize: 3, time: '21:00', date: tomorrow, userId: users.manager });
    } catch { /* ignore */ }
    const w1 = resv.addToWaitlist(db, { tenant, branchId, name: 'محمود ومراته', phone: '01099887766', partySize: 2, quotedMinutes: 15, userId: users.manager });
    resv.addToWaitlist(db, { tenant, branchId, name: 'شلة ٥ أفراد', phone: '', partySize: 5, quotedMinutes: 30, userId: users.manager });
    // one party already seated, so the average wait has a real number
    const seated = resv.addToWaitlist(db, { tenant, branchId, name: 'أم أحمد', partySize: 4, quotedMinutes: 20, userId: users.manager });
    db.run("UPDATE waitlist SET created_at = ?, seated_at = ? WHERE id = ?",
      new Date(Date.now() - 42 * 60000).toISOString(), new Date(Date.now() - 8 * 60000).toISOString(), seated);
    db.run("UPDATE waitlist SET status = 'seated' WHERE id = ?", seated);
    void w1;
  }

  // a monthly target for the demo, so the pacing page has something to pace against
  {
    const month = rotaToday.slice(0, 7);
    db.run(
      `INSERT INTO targets (tenant_id, branch_id, month, sales_cents, food_cost_pct, labour_pct, created_at)
       VALUES (?,?,?,?,?,?,?) ON CONFLICT (tenant_id, branch_id, month) DO UPDATE SET sales_cents = excluded.sales_cents`,
      tenantId, branchId, month, 2000000, 33, 22, now(),
    );
  }

  // Nothing in the demo may show a negative balance: to anyone opening it, that
  // reads as a bug and not as a lesson. Where the seeded trading went past what
  // was on the shelf, the shelf gets a documented adjustment instead.
  {
    const negatives = db.all(
      `SELECT sl.warehouse_id, sl.stock_item_id, sl.qty, w.branch_id, s.reorder_level
         FROM stock_levels sl JOIN warehouses w ON w.id = sl.warehouse_id JOIN stock_items s ON s.id = sl.stock_item_id
        WHERE w.tenant_id = ? AND sl.qty < 0`, tenantId,
    );
    for (const row of negatives) {
      addMove(db, {
        tenantId, branchId: row.branch_id, warehouseId: row.warehouse_id, stockItemId: row.stock_item_id,
        qty: Math.abs(row.qty) + Math.max(10, Number(row.reorder_level || 0)), kind: 'adjust',
        refType: 'opening', note: 'تسوية رصيد — بيانات تجريبية', userId: users.store, tenant,
      });
    }
    // keep two items sitting exactly on their reorder level, so the low-stock
    // alert and the "needs ordering" list still have something to show. The
    // level is judged on the item's total across warehouses, which is what the
    // dashboard reads.
    const lowPair = db.all(
      'SELECT id, reorder_level FROM stock_items WHERE tenant_id = ? AND active = 1 AND reorder_level > 0 ORDER BY id LIMIT 2',
      tenantId,
    );
    for (const item of lowPair) {
      const total = db.get(
        `SELECT COALESCE(SUM(sl.qty),0) AS t FROM stock_levels sl JOIN warehouses w ON w.id = sl.warehouse_id
          WHERE w.tenant_id = ? AND sl.stock_item_id = ?`, tenantId, item.id,
      ).t;
      let excess = total - Number(item.reorder_level);
      if (excess <= 0) continue;
      // take it off the fullest shelves first, and never past zero: a demo that
      // shows a negative balance reads as a bug, not as a lesson
      const shelves = db.all(
        `SELECT sl.warehouse_id, sl.qty, w.branch_id FROM stock_levels sl JOIN warehouses w ON w.id = sl.warehouse_id
          WHERE w.tenant_id = ? AND sl.stock_item_id = ? AND sl.qty > 0 ORDER BY sl.qty DESC`,
        tenantId, item.id,
      );
      for (const shelf of shelves) {
        if (excess <= 0) break;
        const take = Math.min(shelf.qty, excess);
        addMove(db, {
          tenantId, branchId: shelf.branch_id, warehouseId: shelf.warehouse_id, stockItemId: item.id,
          qty: -take, kind: 'adjust', refType: 'opening',
          note: 'وصل حد إعادة الطلب', userId: users.store, tenant,
        });
        excess -= take;
      }
    }
  }

  return {
    tenantId, branchId, shiftId,
    users: { owner: 'owner@zeitoun.local / owner1234', manager: 'manager@zeitoun.local / manager1234', cashier: 'cashier@zeitoun.local / cashier1234', customer: 'customer@zeitoun.local / customer1234' },
  };
}

const isMain = process.argv[1] && process.argv[1].endsWith('seed.js');
if (isMain) {
  const db = openDb();
  const out = seed(db, { force: process.argv.includes('--force') });
  console.log(JSON.stringify(out, null, 2));
}

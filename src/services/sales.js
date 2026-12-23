import { now, localDate, parseQty, userError } from '../util.js';
import { audit, nextNumber, branchWarehouse } from '../db.js';
import { addMove } from './inventory.js';
import { itemCostCents, validateOptions } from './catalog.js';
import { addLedger, balance as customerBalance, customer, pointsBalance, pointsValueCents, earnPoints, redeemPoints } from './customers.js';
import { redeem as redeemGiftCard } from './giftcards.js';

export const CHANNELS = {
  dine_in: { ar: 'صالة', en: 'Dine-in' },
  takeaway: { ar: 'تيك أواي', en: 'Takeaway' },
  delivery: { ar: 'دليفري', en: 'Delivery' },
  qr: { ar: 'QR', en: 'QR order' },
};

export const METHODS = {
  cash: { ar: 'كاش', en: 'Cash' },
  card: { ar: 'فيزا', en: 'Card' },
  wallet: { ar: 'محفظة', en: 'Wallet' },
  credit: { ar: 'آجل', en: 'On account' },
  gift: { ar: 'كارت هدية', en: 'Gift card' },
};

export function openShift(db, branchId) {
  return db.get("SELECT * FROM shifts WHERE branch_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1", branchId);
}

export function createOrder(db, { tenant, branchId, channel = 'dine_in', tableId = null, customerId = null, userId = null, note = '', riderName = '', deliveryAddress = '', guests = 0 }) {
  if (!CHANNELS[channel]) throw new Error('bad channel');
  const bd = localDate(now(), tenant.timezone);
  return db.tx(() => {
    const number = nextNumber(db, tenant.id, 'sale', 'INV-');
    const shift = openShift(db, branchId);
    const r = db.run(
      `INSERT INTO sales (tenant_id, branch_id, number, channel, table_id, customer_id, status, shift_id, rider_name, delivery_address, note, created_by, created_at, business_date, guests)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      tenant.id, branchId, number, channel, tableId, customerId, 'open', shift?.id ?? null,
      riderName, deliveryAddress, note, userId, now(), bd, Number(guests) || 0,
    );
    const id = Number(r.lastInsertRowid);
    if (tableId) db.run("UPDATE tables_ SET status = 'occupied' WHERE id = ?", tableId);
    return id;
  });
}

export function saleRow(db, tenantId, saleId) {
  return db.get(
    `SELECT s.*, t.code AS table_code, c.name AS customer_name, b.name AS branch_name, u.name AS cashier_name
       FROM sales s
       LEFT JOIN tables_ t ON t.id = s.table_id
       LEFT JOIN customers c ON c.id = s.customer_id
       LEFT JOIN branches b ON b.id = s.branch_id
       LEFT JOIN users u ON u.id = s.created_by
      WHERE s.id = ? AND s.tenant_id = ?`,
    saleId, tenantId,
  );
}

export function saleLines(db, saleId) {
  const lines = db.all('SELECT * FROM sale_lines WHERE sale_id = ? ORDER BY id', saleId);
  const addons = db.all(
    `SELECT a.* FROM sale_line_addons a JOIN sale_lines l ON l.id = a.sale_line_id WHERE l.sale_id = ? ORDER BY a.id`,
    saleId,
  );
  return lines.map((l) => ({ ...l, addons: addons.filter((a) => a.sale_line_id === l.id) }));
}

export function salePayments(db, saleId) {
  return db.all('SELECT * FROM payments WHERE sale_id = ? ORDER BY id', saleId);
}

export function recalc(db, tenant, saleId) {
  const sale = db.get('SELECT * FROM sales WHERE id = ? AND tenant_id = ?', saleId, tenant.id);
  if (!sale) throw new Error('sale not found');
  const lines = db.all('SELECT * FROM sale_lines WHERE sale_id = ?', saleId);
  const addons = db.all('SELECT * FROM sale_line_addons a JOIN sale_lines l ON l.id = a.sale_line_id WHERE l.sale_id = ?', saleId);
  const lineSubtotal = lines.reduce((a, l) => a + l.line_total_cents, 0);
  const addonSubtotal = addons.reduce((a, x) => a + Math.round(x.price_cents * x.qty), 0);
  const subtotal = lineSubtotal + addonSubtotal;
  const discount = Math.min(Math.max(0, sale.discount_cents), subtotal);
  const base = subtotal - discount;
  const service = Math.round((base * (tenant.service_rate || 0)) / 100);
  const tax = Math.round(((base + service) * (tenant.tax_rate || 0)) / 100);
  const total = base + service + tax;
  const cost = lines.reduce((a, l) => a + l.cost_cents, 0);
  db.run('UPDATE sales SET subtotal_cents=?, discount_cents=?, service_cents=?, tax_cents=?, total_cents=?, cost_cents=? WHERE id=?',
    subtotal, discount, service, tax, total, cost, saleId);
  return { subtotal, discount, service, tax, total, cost };
}

export function addLine(db, { tenant, saleId, menuItemId, qty = 1, note = '', addonIds = [], discountCents = 0, options = [] }) {
  const sale = db.get('SELECT * FROM sales WHERE id = ? AND tenant_id = ?', saleId, tenant.id);
  if (!sale) throw new Error('sale not found');
  if (sale.status !== 'open') throw new Error('order is closed');
  const item = db.get('SELECT * FROM menu_items WHERE id = ? AND tenant_id = ? AND active = 1', menuItemId, tenant.id);
  if (!item) throw new Error('menu item not found');
  const q = parseQty(qty);
  if (q <= 0) throw new Error('qty must be positive');
  const cost = Math.round(itemCostCents(db, item.id) * q);
  return db.tx(() => {
    const gross = Math.round(item.price_cents * q);
    const lineDiscount = Math.min(Math.max(0, Math.round(Number(discountCents) || 0)), gross);
    const r = db.run(
      `INSERT INTO sale_lines (sale_id, menu_item_id, name_snapshot, qty, unit_price_cents, line_total_cents, discount_cents, cost_cents, station, note)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      saleId, item.id, item.name, q, item.price_cents, gross - lineDiscount, lineDiscount, cost, item.station, note,
    );
    const lineId = Number(r.lastInsertRowid);
    for (const addonId of addonIds) {
      const a = db.get('SELECT * FROM addons WHERE id = ? AND tenant_id = ? AND active = 1', addonId, tenant.id);
      if (!a) continue;
      db.run('INSERT INTO sale_line_addons (sale_line_id, addon_id, name_snapshot, qty, price_cents) VALUES (?,?,?,?,?)',
        lineId, a.id, a.name, 1, a.price_cents);
    }
    for (const opt of validateOptions(db, item.id, options)) {
      db.run('INSERT INTO sale_line_addons (sale_line_id, option_item_id, name_snapshot, qty, price_cents) VALUES (?,?,?,?,?)',
        lineId, opt.optionItemId, opt.name, opt.qty, opt.priceCents);
    }
    recalc(db, tenant, saleId);
    return lineId;
  });
}

export function setLineQty(db, { tenant, saleId, lineId, qty }) {
  const line = db.get('SELECT * FROM sale_lines WHERE id = ? AND sale_id = ?', lineId, saleId);
  if (!line) throw new Error('line not found');
  const q = parseQty(qty);
  if (q <= 0) {
    db.run('DELETE FROM sale_lines WHERE id = ?', lineId);
  } else {
    const unitCost = Math.round(line.cost_cents / line.qty);
    db.run('UPDATE sale_lines SET qty = ?, line_total_cents = ?, cost_cents = ? WHERE id = ?',
      q, Math.round(line.unit_price_cents * q), Math.round(unitCost * q), lineId);
  }
  recalc(db, tenant, saleId);
  return true;
}

export function setLineDiscount(db, { tenant, saleId, lineId, discountCents }) {
  const line = db.get('SELECT * FROM sale_lines WHERE id = ? AND sale_id = ?', lineId, saleId);
  if (!line) throw new Error('line not found');
  const gross = Math.round(line.unit_price_cents * line.qty);
  const d = Math.min(Math.max(0, Math.round(Number(discountCents) || 0)), gross);
  db.run('UPDATE sale_lines SET discount_cents = ?, line_total_cents = ? WHERE id = ?', d, gross - d, lineId);
  recalc(db, tenant, saleId);
  return true;
}

export function setDiscount(db, { tenant, saleId, discountCents }) {
  const d = Math.max(0, Math.round(Number(discountCents) || 0));
  db.run('UPDATE sales SET discount_cents = ? WHERE id = ? AND tenant_id = ?', d, saleId, tenant.id);
  return recalc(db, tenant, saleId);
}

function deductRecipe(db, { tenant, sale, line, qty }) {
  const wh = branchWarehouse(db, tenant.id, sale.branch_id, 'kitchen');
  if (!wh) return;
  const recipe = db.all('SELECT * FROM recipe_lines WHERE menu_item_id = ?', line.menu_item_id);
  for (const r of recipe) {
    addMove(db, {
      tenantId: tenant.id, branchId: sale.branch_id, warehouseId: wh.id, stockItemId: r.stock_item_id,
      qty: -(r.qty * qty), kind: 'sale', refType: 'sale', refId: sale.id, note: line.name_snapshot, tenant,
    });
  }
  for (const a of db.all('SELECT * FROM sale_line_addons WHERE sale_line_id = ?', line.id)) {
    if (!a.addon_id && a.option_item_id) {
      const opt = db.get('SELECT * FROM menu_option_items WHERE id = ?', a.option_item_id);
      if (opt?.stock_item_id && opt.qty) {
        addMove(db, {
          tenantId: tenant.id, branchId: sale.branch_id, warehouseId: wh.id, stockItemId: opt.stock_item_id,
          qty: -(opt.qty * qty * a.qty), kind: 'sale', refType: 'sale', refId: sale.id, note: opt.name, tenant,
        });
      }
      continue;
    }
    if (!a.addon_id) continue;
    const addon = db.get('SELECT * FROM addons WHERE id = ?', a.addon_id);
    if (addon?.stock_item_id && addon.qty) {
      addMove(db, {
        tenantId: tenant.id, branchId: sale.branch_id, warehouseId: wh.id, stockItemId: addon.stock_item_id,
        qty: -(addon.qty * qty * a.qty), kind: 'sale', refType: 'sale', refId: sale.id, note: addon.name, tenant,
      });
    }
  }
}

export function checkout(db, { tenant, saleId, payments = [], userId = null, customerId = null, tipCents = 0, pointsUsed = 0 }) {
  const sale = db.get('SELECT * FROM sales WHERE id = ? AND tenant_id = ?', saleId, tenant.id);
  if (!sale) throw new Error('sale not found');
  if (sale.status !== 'open') throw new Error('order is already closed');
  const lines = db.all('SELECT * FROM sale_lines WHERE sale_id = ?', saleId);
  if (!lines.length) throw new Error('order is empty');
  const totals = recalc(db, tenant, saleId);
  const custId = customerId || sale.customer_id;
  const tip = Math.max(0, Math.round(Number(tipCents) || 0));
  const wanted = Math.max(0, Math.round(Number(pointsUsed) || 0));
  const redeemable = custId && wanted ? Math.min(wanted, pointsBalance(db, custId), Math.floor(totals.total / pointsValueCents(1))) : 0;
  const discount = pointsValueCents(redeemable);
  const total = totals.total - discount + tip;
  if (totals.total <= 0) throw new Error('order total must be positive');

  const reqPayments = payments.filter((p) => Number(p.amountCents) > 0);
  // validate gift cards before the totals check so the cashier gets the real reason
  for (const p of reqPayments.filter((x) => x.method === 'gift')) {
    const card = db.get('SELECT * FROM gift_cards WHERE tenant_id = ? AND upper(code) = upper(?)', tenant.id, String(p.reference || '').trim());
    if (!card) throw userError('كارت الهدية مش موجود', 'Gift card not found');
    if (!card.active) throw userError('الكارت موقوف', 'The card is stopped');
    if (card.balance_cents < Math.round(Number(p.amountCents))) throw userError('رصيد الكارت أقل من المبلغ', 'The card balance is less than the amount');
  }
  const requested = reqPayments.reduce((a, p) => a + Math.round(Number(p.amountCents)), 0);
  if (requested < total) throw userError('الدفع أقل من الإجمالي', 'The payment is less than the total');
  if (reqPayments.some((p) => p.method === 'credit') && !custId) throw userError('البيع الآجل يحتاج عميل', 'A credit sale needs a customer');

  const shift = sale.shift_id || openShift(db, sale.branch_id)?.id || null;
  const ts = now();
  const bd = localDate(ts, tenant.timezone);
  let remaining = total;
  let change = 0;
  const applied = [];
  for (const p of reqPayments) {
    if (remaining <= 0) break;
    const amt = Math.min(Math.round(Number(p.amountCents)), remaining);
    if (p.method === 'gift') {
      const taken = redeemGiftCard(db, { tenantId: tenant.id, code: p.reference, amountCents: amt });
      if (taken < amt) throw userError('رصيد الكارت أقل من المبلغ', 'The card balance is less than the amount');
    }
    if (p.method === 'credit') {
      const cust = customer(db, tenant.id, custId);
      if (!cust) throw new Error('customer not found');
      const bal = customerBalance(db, custId);
      if (cust.credit_limit_cents > 0 && bal + amt > cust.credit_limit_cents) {
        throw userError(`تجاوز حد الائتمان للعميل ${cust.name}`, `This takes ${cust.name} over their credit limit`);
      }
      if (cust.credit_limit_cents === 0) throw userError(`العميل ${cust.name} ليس له حد ائتمان`, `${cust.name} has no credit limit set`);
    }
    applied.push({ method: p.method, amountCents: amt, reference: p.reference || '' });
    remaining -= amt;
  }
  if (remaining > 0) throw userError('الدفع أقل من الإجمالي', 'The payment is less than the total');
  if (reqPayments.length && requested > total) {
    const last = reqPayments[reqPayments.length - 1];
    if (last.method === 'cash') change = requested - total;
  }

  return db.tx(() => {
    let creditTotal = 0;
    for (const p of applied) {
      if (p.method === 'credit') creditTotal += p.amountCents;
      db.run(
        `INSERT INTO payments (tenant_id, sale_id, customer_id, method, amount_cents, reference, shift_id, user_id, business_date, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
        tenant.id, saleId, custId ?? null, p.method, p.amountCents, p.reference, shift, userId, bd, ts,
      );
    }
    if (redeemable > 0) redeemPoints(db, custId, redeemable);
    let earned = 0;
    if (custId) earned = earnPoints(db, custId, totals.total - discount);
    db.run('UPDATE sales SET points_redeemed = ?, points_earned = ? WHERE id = ?', redeemable, earned, saleId);
    if (creditTotal > 0) {
      addLedger(db, {
        tenantId: tenant.id, customerId: custId, kind: 'credit_sale', amountCents: creditTotal,
        saleId, note: sale.number, date: bd,
      });
    }
    for (const line of lines) deductRecipe(db, { tenant, sale, line, qty: line.qty });
    db.run(
      "UPDATE sales SET status='paid', paid_cents=?, credit_cents=?, customer_id=?, closed_at=?, shift_id=?, tip_cents=? WHERE id=?",
      total, creditTotal, custId ?? null, ts, shift, tip, saleId,
    );
    if (sale.table_id) db.run("UPDATE tables_ SET status='free' WHERE id = ?", sale.table_id);
    audit(db, { tenantId: tenant.id, userId, action: 'sale.checkout', entity: 'sale', entityId: saleId, detail: `${sale.number} ${total}` });
    return { saleId, total, change, creditTotal, paid: total };
  });
}

export function splitSale(db, { tenant, saleId, lineIds = [], userId = null }) {
  const sale = db.get('SELECT * FROM sales WHERE id = ? AND tenant_id = ?', saleId, tenant.id);
  if (!sale) throw new Error('sale not found');
  if (sale.status !== 'open') throw userError('تقسيم الفاتورة للطلبات المفتوحة بس', 'Only an open bill can be split');
  const ids = lineIds.map(Number).filter(Boolean);
  if (!ids.length) throw userError('اختار الأصناف اللي هتتقس', 'Choose the items to split');
  const lines = db.all('SELECT * FROM sale_lines WHERE sale_id = ?', saleId).filter((l) => ids.includes(l.id));
  if (!lines.length) throw userError('الأصناف مش في الطلب', 'Those items are not on this bill');
  if (lines.length === db.all('SELECT * FROM sale_lines WHERE sale_id = ?', saleId).length) throw userError('مش ممكن تنقل كل الأصناف', 'You cannot move every item out of the bill');
  return db.tx(() => {
    const newId = createOrder(db, {
      tenant, branchId: sale.branch_id, channel: sale.channel, tableId: null, customerId: sale.customer_id,
      // i18n-exempt: a note stored on the split bill
        userId, note: `تقسيم من ${sale.number}`, riderName: sale.rider_name, deliveryAddress: sale.delivery_address,
    });
    db.run(`UPDATE sale_lines SET sale_id = ? WHERE id IN (${ids.map(() => '?').join(',')})`, newId, ...ids);
    recalc(db, tenant, saleId);
    recalc(db, tenant, newId);
    audit(db, { tenantId: tenant.id, userId, action: 'sale.split', entity: 'sale', entityId: saleId, detail: `→ ${newId}` });
    return newId;
  });
}

// Per-seat money for one bill: service and VAT are spread over the lines by
// value, with the rounding remainder on the last line, so the seats add up to
// the bill exactly. Used to print one guest's share without splitting the bill.
export function seatBreakdown(db, saleId) {
  const sale = db.get('SELECT * FROM sales WHERE id = ?', saleId);
  if (!sale) return [];
  const lines = db.all('SELECT * FROM sale_lines WHERE sale_id = ? ORDER BY id', saleId);
  const net = lines.reduce((a, l) => a + l.line_total_cents, 0);
  const base = net || 1;
  const withService = net + sale.service_cents || 1;
  let svcAssigned = 0;
  let taxAssigned = 0;
  const allocated = lines.map((l, i) => {
    const last = i === lines.length - 1;
    const service = last ? sale.service_cents - svcAssigned : Math.round((sale.service_cents * l.line_total_cents) / base);
    const tax = last ? sale.tax_cents - taxAssigned : Math.round((sale.tax_cents * (l.line_total_cents + service)) / withService);
    svcAssigned += service;
    taxAssigned += tax;
    return { line: l, seat: l.seat || 1, net: l.line_total_cents, service, tax, total: l.line_total_cents + service + tax };
  });
  const seats = [...new Set(allocated.map((a) => a.seat))].sort((a, b) => a - b);
  return seats.map((seat) => {
    const rows = allocated.filter((a) => a.seat === seat);
    return {
      seat,
      lines: rows.map((r) => r.line),
      net: rows.reduce((a, r) => a + r.net, 0),
      service: rows.reduce((a, r) => a + r.service, 0),
      tax: rows.reduce((a, r) => a + r.tax, 0),
      total: rows.reduce((a, r) => a + r.total, 0),
    };
  });
}

export function setLineSeat(db, { saleId, lineId, seat }) {
  const n = Math.max(1, Math.min(20, Number(seat) || 1));
  db.run('UPDATE sale_lines SET seat = ? WHERE id = ? AND sale_id = ?', n, lineId, saleId);
  return n;
}

/** One bill per seat: the first seat keeps the original bill, every other seat gets its own. */
export function splitBySeat(db, { tenant, saleId, userId = null }) {
  const sale = db.get('SELECT * FROM sales WHERE id = ? AND tenant_id = ?', saleId, tenant.id);
  if (!sale) throw new Error('sale not found');
  if (sale.status !== 'open') throw userError('تقسيم الفاتورة للطلبات المفتوحة بس', 'Only an open bill can be split');
  const lines = db.all('SELECT * FROM sale_lines WHERE sale_id = ?', saleId);
  const seats = [...new Set(lines.map((l) => l.seat || 1))].sort((a, b) => a - b);
  if (seats.length < 2) throw userError('مفيش أكتر من مقعد في الطلب — ظبط المقاعد الأول', 'The bill has no second seat; set the seats first');
  return db.tx(() => {
    const created = [];
    for (const seat of seats.slice(1)) {
      const newId = createOrder(db, {
        tenant, branchId: sale.branch_id, channel: sale.channel, customerId: sale.customer_id,
        // i18n-exempt: a note stored on the split bill
        userId, note: `مقعد ${seat} — تقسيم من ${sale.number}`,
      });
      db.run('UPDATE sale_lines SET sale_id = ? WHERE sale_id = ? AND seat = ?', newId, saleId, seat);
      recalc(db, tenant, newId);
      created.push({ seat, saleId: newId });
    }
    recalc(db, tenant, saleId);
    audit(db, { tenantId: tenant.id, userId, action: 'sale.split_by_seat', entity: 'sale', entityId: saleId, detail: created.map((c) => c.seat).join(',') });
    return created;
  });
}

export function moveLine(db, { tenant, saleId, lineId, targetSaleId }) {
  const line = db.get('SELECT * FROM sale_lines WHERE id = ? AND sale_id = ?', lineId, saleId);
  const target = db.get('SELECT * FROM sales WHERE id = ? AND tenant_id = ?', targetSaleId, tenant.id);
  if (!line || !target) throw new Error('not found');
  if (target.status !== 'open') throw userError('الطلب الهدف مقفول', 'The target bill is closed');
  return db.tx(() => {
    db.run('UPDATE sale_lines SET sale_id = ? WHERE id = ?', targetSaleId, lineId);
    recalc(db, tenant, saleId);
    recalc(db, tenant, targetSaleId);
    return true;
  });
}

export function voidOrder(db, { tenant, saleId, reason = '', userId = null }) {
  const sale = db.get('SELECT * FROM sales WHERE id = ? AND tenant_id = ?', saleId, tenant.id);
  if (!sale) throw new Error('sale not found');
  if (sale.status === 'void') return true;
  if (sale.paid_cents > 0) throw userError('الطلب مدفوع: استخدم المرتجع بدل الإلغاء', 'This bill is paid; use a return instead of a void');
  return db.tx(() => {
    db.run("UPDATE sales SET status='void', void_reason=?, voided_by=?, closed_at=? WHERE id=?", reason, userId, now(), saleId);
    if (sale.table_id) db.run("UPDATE tables_ SET status='free' WHERE id = ?", sale.table_id);
    audit(db, { tenantId: tenant.id, userId, action: 'sale.void', entity: 'sale', entityId: saleId, detail: reason });
    return true;
  });
}

export function returnedQty(db, saleLineId) {
  const row = db.get('SELECT COALESCE(SUM(qty),0) AS q FROM sale_return_lines WHERE sale_line_id = ?', saleLineId);
  return row?.q ?? 0;
}

export function returnSale(db, { tenant, saleId, lines = [], restock = true, refundMethod = 'cash', reason = '', userId = null }) {
  const sale = db.get('SELECT * FROM sales WHERE id = ? AND tenant_id = ?', saleId, tenant.id);
  if (!sale) throw new Error('sale not found');
  if (sale.status !== 'paid') throw userError('يمكن عمل مرتجع للطلبات المدفوعة فقط', 'Only paid bills can be returned');
  const items = [];
  for (const l of lines) {
    const line = db.get('SELECT * FROM sale_lines WHERE id = ? AND sale_id = ?', l.saleLineId, saleId);
    if (!line) throw new Error('line not found');
    const q = parseQty(l.qty);
    if (q <= 0) continue;
    const already = returnedQty(db, line.id);
    if (already + q > line.qty) throw userError('الكمية المرتجعة أكبر من المبيعة', 'The returned quantity is more than was sold');
    items.push({ line, qty: q });
  }
  if (!items.length) throw new Error('no lines to return');
  const subtotal = items.reduce((a, i) => a + Math.round(i.line.unit_price_cents * i.qty), 0);
  const tax = Math.round((subtotal * (tenant.tax_rate || 0)) / 100);
  const total = subtotal + tax;
  const cost = items.reduce((a, i) => a + Math.round((i.line.cost_cents / i.line.qty) * i.qty), 0);
  const shift = sale.shift_id || openShift(db, sale.branch_id)?.id || null;
  const ts = now();
  const bd = localDate(ts, tenant.timezone);
  return db.tx(() => {
    const number = nextNumber(db, tenant.id, 'sale_return', 'RET-');
    const r = db.run(
      `INSERT INTO sale_returns (tenant_id, branch_id, sale_id, number, reason, subtotal_cents, tax_cents, total_cents, restock, refund_method, shift_id, created_by, business_date, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      tenant.id, sale.branch_id, saleId, number, reason, subtotal, tax, total, restock ? 1 : 0, refundMethod, shift, userId, bd, ts,
    );
    const returnId = Number(r.lastInsertRowid);
    for (const i of items) {
      db.run(
        'INSERT INTO sale_return_lines (return_id, sale_line_id, qty, unit_price_cents, total_cents, cost_cents) VALUES (?,?,?,?,?,?)',
        returnId, i.line.id, i.qty, i.line.unit_price_cents, Math.round(i.line.unit_price_cents * i.qty),
        Math.round((i.line.cost_cents / i.line.qty) * i.qty),
      );
      if (restock) {
        const wh = branchWarehouse(db, tenant.id, sale.branch_id, 'kitchen');
        const recipe = db.all('SELECT * FROM recipe_lines WHERE menu_item_id = ?', i.line.menu_item_id);
        for (const rec of recipe) {
          addMove(db, {
            tenantId: tenant.id, branchId: sale.branch_id, warehouseId: wh.id, stockItemId: rec.stock_item_id,
            qty: rec.qty * i.qty, kind: 'return', refType: 'sale_return', refId: returnId, note: reason, userId, tenant,
          });
        }
      }
    }
    db.run(
      `INSERT INTO payments (tenant_id, sale_id, customer_id, method, amount_cents, reference, shift_id, user_id, business_date, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
      // i18n-exempt: a ledger note stored with the refund
      tenant.id, saleId, sale.customer_id ?? null, refundMethod, -total, `مرتجع ${number}`, shift, userId, bd, ts,
    );
    if (refundMethod === 'credit' && sale.customer_id) {
      addLedger(db, {
        tenantId: tenant.id, customerId: sale.customer_id, kind: 'return_credit', amountCents: -total,
        saleId, returnId, note: number, date: bd,
      });
    }
    audit(db, { tenantId: tenant.id, userId, action: 'sale.return', entity: 'sale_return', entityId: returnId, detail: `${number} ${total}` });
    return { returnId, total, number };
  });
}

export function listOrders(db, tenantId, { status = null, branchId = null, from = null, to = null, channel = null, limit = 100 } = {}) {
  const params = [tenantId];
  const where = ['s.tenant_id = ?'];
  if (status) { where.push('s.status = ?'); params.push(status); }
  if (branchId) { where.push('s.branch_id = ?'); params.push(branchId); }
  if (channel) { where.push('s.channel = ?'); params.push(channel); }
  if (from) { where.push('s.business_date >= ?'); params.push(from); }
  if (to) { where.push('s.business_date <= ?'); params.push(to); }
  return db.all(
    `SELECT s.*, t.code AS table_code, c.name AS customer_name, u.name AS cashier_name
       FROM sales s LEFT JOIN tables_ t ON t.id = s.table_id
       LEFT JOIN customers c ON c.id = s.customer_id
       LEFT JOIN users u ON u.id = s.created_by
      WHERE ${where.join(' AND ')}
      ORDER BY s.id DESC LIMIT ?`,
    ...params, limit,
  );
}

export function openOrders(db, tenantId, branchId = null) {
  const params = [tenantId];
  let where = "s.tenant_id = ? AND s.status = 'open'";
  if (branchId) { where += ' AND s.branch_id = ?'; params.push(branchId); }
  return db.all(
    `SELECT s.*, t.code AS table_code, (SELECT COUNT(*) FROM sale_lines l WHERE l.sale_id = s.id) AS lines_count
       FROM sales s LEFT JOIN tables_ t ON t.id = s.table_id WHERE ${where} ORDER BY s.id`,
    ...params,
  );
}

export function kdsTickets(db, tenantId, branchId = null, sinceHours = 24) {
  const params = [tenantId, new Date(Date.now() - sinceHours * 3600 * 1000).toISOString()];
  let where = "s.tenant_id = ? AND s.created_at >= ? AND s.status IN ('open','paid')";
  if (branchId) { where += ' AND s.branch_id = ?'; params.push(branchId); }
  const lines = db.all(
    `SELECT l.*, s.number, s.channel, s.created_at AS sale_created, t.code AS table_code
       FROM sale_lines l JOIN sales s ON s.id = l.sale_id
       LEFT JOIN tables_ t ON t.id = s.table_id
      WHERE ${where} AND l.kds_status <> 'served'
      ORDER BY s.id, l.id`,
    ...params,
  );
  const bySale = new Map();
  for (const l of lines) {
    if (!bySale.has(l.sale_id)) bySale.set(l.sale_id, { sale_id: l.sale_id, number: l.number, channel: l.channel, table_code: l.table_code, created_at: l.sale_created, lines: [] });
    bySale.get(l.sale_id).lines.push(l);
  }
  return [...bySale.values()];
}

export function advanceKds(db, lineId, status) {
  const order = { new: 'preparing', preparing: 'ready', ready: 'served', served: 'served' };
  const line = db.get('SELECT * FROM sale_lines WHERE id = ?', lineId);
  if (!line) throw new Error('line not found');
  const next = status || order[line.kds_status] || 'preparing';
  db.run('UPDATE sale_lines SET kds_status = ?, served_at = CASE WHEN ? = \'served\' THEN ? ELSE served_at END WHERE id = ?',
    next, next, now(), lineId);
  return next;
}

export function tables(db, tenantId, branchId) {
  return db.all(
    `SELECT t.*, (SELECT s.id FROM sales s WHERE s.table_id = t.id AND s.status = 'open' ORDER BY s.id DESC LIMIT 1) AS open_sale_id
       FROM tables_ t WHERE t.tenant_id = ? AND t.branch_id = ? ORDER BY t.zone, t.code`,
    tenantId, branchId,
  );
}

export function tableByQr(db, token) {
  return db.get('SELECT * FROM tables_ WHERE qr_token = ?', token);
}

export function saveTable(db, tenantId, data) {
  if (data.id) {
    db.run('UPDATE tables_ SET code=?, seats=?, zone=? WHERE id=? AND tenant_id=?', data.code, Number(data.seats || 4), data.zone || '', data.id, tenantId);
    return Number(data.id);
  }
  const r = db.run('INSERT INTO tables_ (tenant_id, branch_id, code, seats, zone, status, qr_token) VALUES (?,?,?,?,?,?,?)',
    tenantId, data.branchId, data.code, Number(data.seats || 4), data.zone || '', 'free', require('node:crypto').randomBytes(9).toString('hex'));
  return Number(r.lastInsertRowid);
}

export function setTableStatus(db, tableId, status) {
  db.run('UPDATE tables_ SET status = ? WHERE id = ?', status, tableId);
}

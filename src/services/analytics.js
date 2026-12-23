import { now, localDate, addDays } from '../util.js';
import * as reports from './reports.js';
import * as targetsSvc from './targets.js';
import * as inventory from './inventory.js';
import * as purchasing from './purchasing.js';
import * as customersSvc from './customers.js';
import * as shiftsSvc from './shifts.js';
import * as expensesSvc from './expenses.js';
import * as salesSvc from './sales.js';

function scoped(branchId) {
  return branchId ? { extra: ' AND branch_id = ?', params: [branchId] } : { extra: '', params: [] };
}

function countSales(db, tenantId, from, to, branchId, status) {
  const s = scoped(branchId);
  return db.get(
    `SELECT COUNT(*) AS n, COALESCE(SUM(total_cents),0) AS total, COALESCE(SUM(discount_cents),0) AS discount,
            COALESCE(SUM(tax_cents),0) AS tax, COALESCE(SUM(cost_cents),0) AS cost, COALESCE(SUM(credit_cents),0) AS credit,
            COALESCE(SUM(tip_cents),0) AS tips
       FROM sales WHERE tenant_id = ? AND business_date BETWEEN ? AND ? AND status = ?${s.extra}`,
    tenantId, from, to, status, ...s.params,
  );
}

function guestsCount(db, tenantId, from, to, branchId) {
  const s = scoped(branchId);
  return db.get(
    `SELECT COALESCE(SUM(guests),0) AS g FROM sales WHERE tenant_id = ? AND business_date BETWEEN ? AND ? AND status = 'paid'${s.extra}`,
    tenantId, from, to, ...s.params,
  ).g;
}

function itemsSold(db, tenantId, from, to, branchId) {
  const s = scoped(branchId);
  return db.get(
    `SELECT COALESCE(SUM(l.qty),0) AS qty FROM sale_lines l JOIN sales s ON s.id = l.sale_id
      WHERE s.tenant_id = ? AND s.business_date BETWEEN ? AND ? AND s.status = 'paid'${s.extra.replace('branch_id', 's.branch_id')}`,
    tenantId, from, to, ...s.params,
  ).qty;
}

function avgServiceMinutes(db, tenantId, from, to, branchId) {
  const s = scoped(branchId);
  const row = db.get(
    `SELECT AVG((julianday(closed_at) - julianday(created_at)) * 24 * 60) AS m
       FROM sales WHERE tenant_id = ? AND business_date BETWEEN ? AND ? AND status = 'paid' AND closed_at IS NOT NULL${s.extra}`,
    tenantId, from, to, ...s.params,
  );
  return row?.m ? Math.round(row.m) : 0;
}

function openOrdersAge(db, tenantId, branchId) {
  const s = scoped(branchId);
  return db.all(
    `SELECT id, number, created_at, total_cents, channel FROM sales
      WHERE tenant_id = ? AND status = 'open'${s.extra} ORDER BY id`,
    tenantId, ...s.params,
  ).map((o) => ({ ...o, minutes: Math.max(0, Math.round((Date.now() - new Date(o.created_at)) / 60000)) }));
}

function negativeStock(db, tenantId) {
  return db.all(
    `SELECT s.name, s.unit, w.name AS warehouse, sl.qty
       FROM stock_levels sl JOIN stock_items s ON s.id = sl.stock_item_id JOIN warehouses w ON w.id = sl.warehouse_id
      WHERE w.tenant_id = ? AND sl.qty < 0 ORDER BY sl.qty`,
    tenantId,
  );
}

function trendSeries(db, tenantId, from, to, branchId) {
  const rows = reports.salesByDay(db, tenantId, from, to, branchId);
  const map = new Map(rows.map((r) => [r.day, r]));
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const r = map.get(d);
    out.push({ day: d, total: r?.total_cents ?? 0, orders: r?.orders ?? 0 });
  }
  return out;
}

function pctDelta(current, previous) {
  if (!previous) return current ? 100 : 0;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export function analytics(db, tenant, { branchId = null, days = 30 } = {}) {
  const today = localDate(now(), tenant.timezone);
  const from = addDays(today, -(days - 1));
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(days - 1));

  const todaySales = countSales(db, tenant.id, today, today, branchId, 'paid');
  const todayVoids = countSales(db, tenant.id, today, today, branchId, 'void');
  const todayRefunds = db.get(
    `SELECT COALESCE(SUM(total_cents),0) AS total, COUNT(*) AS n FROM sale_returns
      WHERE tenant_id = ? AND business_date = ?`, tenant.id, today,
  );
  const period = countSales(db, tenant.id, from, today, branchId, 'paid');
  const previous = countSales(db, tenant.id, prevFrom, prevTo, branchId, 'paid');
  const periodReturns = reports.rangeReturns(db, tenant.id, from, today);
  const periodExpenses = reports.rangeExpenses(db, tenant.id, from, today).total;
  const prevExpenses = reports.rangeExpenses(db, tenant.id, prevFrom, prevTo).total;
  const pnl = reports.pnl(db, tenant.id, from, today);

  const open = openOrdersAge(db, tenant.id, branchId);
  // The owner's dashboard covers every branch, so "the" open shift is the newest
  // one in the tenant. Looking only at a branch meant the drawer tile was always
  // empty and the "no shift open" alert fired while a shift was running.
  const shift = branchId
    ? shiftsSvc.currentShift(db, branchId)
    : db.get("SELECT * FROM shifts WHERE tenant_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1", tenant.id);
  const shiftSummary = shift ? shiftsSvc.cashSummary(db, shift.id) : null;
  const lastClosed = db.get(
    `SELECT * FROM shifts WHERE tenant_id = ? AND status = 'closed'${branchId ? ' AND branch_id = ?' : ''} ORDER BY id DESC LIMIT 1`,
    tenant.id, ...(branchId ? [branchId] : []),
  );
  const staleShifts = db.all(
    "SELECT * FROM shifts WHERE tenant_id = ? AND status = 'open' AND opened_at < ?", tenant.id,
    new Date(Date.now() - 12 * 3600 * 1000).toISOString(),
  );

  const stockValue = inventory.stockValuation(db, tenant.id);
  const low = inventory.lowStock(db, tenant.id);
  const dead = inventory.deadStock(db, tenant.id, 30);
  const deadValue = dead.reduce((a, d) => a + Math.round(d.qty * d.cost_cents), 0);
  const waste = reports.wasteSummary(db, tenant.id, addDays(today, -29), today);
  const wasteCost = waste.reduce((a, w) => a + (w.cost_cents || 0), 0);
  const negative = negativeStock(db, tenant.id);

  const supplierRows = purchasing.suppliers(db, tenant.id);
  const payables = supplierRows.reduce((a, s) => a + s.balance_cents, 0);
  const aging = purchasing.payablesAging(db, tenant.id);
  const agingTotals = aging.reduce((a, r) => ({
    b0_30: a.b0_30 + r.b0_30, b31_60: a.b31_60 + r.b31_60, b61_90: a.b61_90 + r.b61_90, b90p: a.b90p + r.b90p,
  }), { b0_30: 0, b31_60: 0, b61_90: 0, b90p: 0 });

  const receivables = db.get('SELECT COALESCE(SUM(amount_cents),0) AS t FROM customer_ledger WHERE tenant_id = ?', tenant.id).t;
  const debtors = customersSvc.customers(db, tenant.id).filter((c) => c.balance_cents > 0);
  const overLimit = debtors.filter((c) => c.credit_limit_cents > 0 && c.balance_cents >= c.credit_limit_cents * 0.8);

  const expensesByCat = expensesSvc.expenseSummary(db, tenant.id, from, today);
  const topItems = reports.salesByItem(db, tenant.id, from, today);
  const soldIds = new Set(topItems.map((i) => i.menu_item_id));
  const quietItems = db.all('SELECT id, name, price_cents FROM menu_items WHERE tenant_id = ? AND active = 1', tenant.id)
    .filter((i) => !soldIds.has(i.id)).slice(0, 5);

  const alerts = [];
  for (const o of open) {
    if (o.minutes > 120) alerts.push({ level: 'warn', ar: `طلب ${o.number} مفتوح من ${o.minutes} دقيقة`, en: `Order ${o.number} has been open ${o.minutes} minutes` });
  }
  if (negative.length) alerts.push({ level: 'bad', ar: `${negative.length} صنف رصيده بالسالب في المخزن`, en: `${negative.length} item(s) have a negative stock balance` });
  if (low.length) alerts.push({ level: 'warn', ar: `${low.length} صنف وصل حد إعادة الطلب`, en: `${low.length} item(s) reached their reorder level` });
  for (const c of overLimit) alerts.push({ level: 'warn', ar: `العميل ${c.name} وصل ${Math.round((c.balance_cents / c.credit_limit_cents) * 100)}% من حد الائتمان`, en: `Customer ${c.name} is at ${Math.round((c.balance_cents / c.credit_limit_cents) * 100)}% of their credit limit` });
  if (staleShifts.length) alerts.push({ level: 'warn', ar: `${staleShifts.length} وردية مفتوحة أكتر من ١٢ ساعة`, en: `${staleShifts.length} shift(s) open for more than 12 hours` });
  if (agingTotals.b90p > 0) alerts.push({ level: 'bad', ar: `مستحق للموردين أكتر من ٩٠ يوم: ${(agingTotals.b90p / 100).toFixed(2)}`, en: `Supplier debt older than 90 days: ${(agingTotals.b90p / 100).toFixed(2)}` });
  if (!shift) alerts.push({ level: 'info', ar: 'مفيش وردية مفتوحة — الكاشير مش هيقدر يحصّل', en: 'No shift is open, so the cashier cannot take payment' });

  return {
    range: { from, to: today, days, branchId },
    today: {
      sales: todaySales.total, orders: todaySales.n, avgTicket: todaySales.n ? Math.round(todaySales.total / todaySales.n) : 0,
      items: itemsSold(db, tenant.id, today, today, branchId), discount: todaySales.discount,
      guests: guestsCount(db, tenant.id, today, today, branchId), tips: todaySales.tips,
      tax: todaySales.tax, cost: todaySales.cost, credit: todaySales.credit,
      voids: todayVoids.n, refunds: todayRefunds.total, refundCount: todayRefunds.n,
      cash: shiftSummary?.cash_payments_cents ?? 0,
      expectedDrawer: shiftSummary?.expected_cents ?? null,
    },
    period: {
      sales: period.total, orders: period.n, avgTicket: period.n ? Math.round(period.total / period.n) : 0,
      items: itemsSold(db, tenant.id, from, today, branchId), discount: period.discount, tax: period.tax,
      guests: guestsCount(db, tenant.id, from, today, branchId), tips: period.tips,
      cost: period.cost, credit: period.credit, returns: periodReturns.total, expenses: periodExpenses,
      serviceMinutes: avgServiceMinutes(db, tenant.id, from, today, branchId),
    },
    previous: { sales: previous.total, orders: previous.n, expenses: prevExpenses },
    delta: {
      sales: pctDelta(period.total, previous.total),
      orders: pctDelta(period.n, previous.n),
      expenses: pctDelta(periodExpenses, prevExpenses),
    },
    pnl,
    trend: trendSeries(db, tenant.id, addDays(today, -13), today, branchId),
    hourly: reports.salesByHour(db, tenant.id, today, today),
    channels: reports.salesByChannel(db, tenant.id, from, today),
    payments: reports.paymentsByMethod(db, tenant.id, from, today),
    topItems: topItems.slice(0, 6),
    quietItems,
    kitchen: {
      tickets: salesSvc.kdsTickets(db, tenant.id, branchId).length,
      oldestMinutes: open.length ? Math.max(...open.map((o) => o.minutes)) : 0,
      serviceMinutes: avgServiceMinutes(db, tenant.id, today, today, branchId),
    },
    openOrders: open,
    labour: reports.labourCost(db, tenant.id, from, today),
    targets: targetsSvc.progress(db, tenant, branchId),
    targetAlerts: targetsSvc.alerts(db, tenant, branchId),
    bookings: {
      today: db.get(
        `SELECT COUNT(*) AS n, COALESCE(SUM(party_size),0) AS guests FROM reservations
          WHERE tenant_id = ? AND date = ? AND status != 'cancelled'`, tenant.id, today,
      ),
      seated: db.get("SELECT COUNT(*) AS n FROM reservations WHERE tenant_id = ? AND date = ? AND status = 'seated'", tenant.id, today).n,
      noShows: db.get("SELECT COUNT(*) AS n FROM reservations WHERE tenant_id = ? AND date = ? AND status = 'no_show'", tenant.id, today).n,
      waiting: db.get("SELECT COUNT(*) AS n FROM waitlist WHERE tenant_id = ? AND status = 'waiting'", tenant.id).n,
      waitingGuests: db.get("SELECT COALESCE(SUM(party_size),0) AS n FROM waitlist WHERE tenant_id = ? AND status = 'waiting'", tenant.id).n,
    },
    stock: { value: stockValue.total, low, deadCount: dead.length, deadValue, wasteCost, negative },
    suppliers: { payables, aging: agingTotals, top: supplierRows.slice(0, 4) },
    customers: { receivables, top: debtors.slice(0, 4), overLimit },
    shifts: {
      open: shift, expectedDrawer: shiftSummary?.expected_cents ?? null,
      lastVariance: lastClosed?.variance_cents ?? null, stale: staleShifts.length,
      lastClosedAt: lastClosed?.closed_at ?? null,
    },
    expenses: { total: periodExpenses, prev: prevExpenses, top: expensesByCat.slice(0, 4) },
    staff: reports.staffPerformance(db, tenant.id, from, today).slice(0, 4),
    alerts,
  };
}

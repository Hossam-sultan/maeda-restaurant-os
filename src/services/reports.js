import { localDate, now, addDays } from '../util.js';

export function rangeSales(db, tenantId, from, to, branchId = null) {
  const params = [tenantId, from, to];
  let extra = '';
  if (branchId) { extra = ' AND branch_id = ?'; params.push(branchId); }
  return db.get(
    `SELECT COUNT(*) AS orders, COALESCE(SUM(total_cents),0) AS total, COALESCE(SUM(subtotal_cents),0) AS subtotal,
            COALESCE(SUM(discount_cents),0) AS discount, COALESCE(SUM(service_cents),0) AS service,
            COALESCE(SUM(tax_cents),0) AS tax, COALESCE(SUM(cost_cents),0) AS cost,
            COALESCE(SUM(credit_cents),0) AS credit
       FROM sales WHERE tenant_id = ? AND business_date BETWEEN ? AND ? AND status = 'paid'${extra}`,
    ...params,
  );
}

export function rangeReturns(db, tenantId, from, to) {
  return db.get(
    `SELECT COUNT(*) AS n, COALESCE(SUM(total_cents),0) AS total, COALESCE(SUM(tax_cents),0) AS tax,
            COALESCE(SUM((SELECT COALESCE(SUM(cost_cents),0) FROM sale_return_lines l WHERE l.return_id = sale_returns.id)),0) AS cost
       FROM sale_returns WHERE tenant_id = ? AND business_date BETWEEN ? AND ?`,
    tenantId, from, to,
  );
}

export function rangeExpenses(db, tenantId, from, to) {
  return db.get('SELECT COALESCE(SUM(amount_cents),0) AS total FROM expenses WHERE tenant_id = ? AND business_date BETWEEN ? AND ?', tenantId, from, to);
}

export function salesByDay(db, tenantId, from, to, branchId = null) {
  const params = [tenantId, from, to];
  let extra = '';
  if (branchId) { extra = ' AND branch_id = ?'; params.push(branchId); }
  return db.all(
    `SELECT business_date AS day, COUNT(*) AS orders, SUM(total_cents) AS total_cents, SUM(tax_cents) AS tax_cents,
            SUM(cost_cents) AS cost_cents, ROUND(1.0 * SUM(total_cents) / COUNT(*)) AS avg_ticket
       FROM sales WHERE tenant_id = ? AND business_date BETWEEN ? AND ? AND status = 'paid'${extra}
      GROUP BY business_date ORDER BY business_date`,
    ...params,
  );
}

export function salesByHour(db, tenantId, from, to) {
  return db.all(
    `SELECT CAST(strftime('%H', created_at) AS INTEGER) AS hour_local_utc, COUNT(*) AS orders, SUM(total_cents) AS total_cents
       FROM sales WHERE tenant_id = ? AND business_date BETWEEN ? AND ? AND status = 'paid'
      GROUP BY 1 ORDER BY 1`,
    tenantId, from, to,
  );
}

export function salesByItem(db, tenantId, from, to) {
  return db.all(
    `SELECT l.menu_item_id, l.name_snapshot AS name, SUM(l.qty) AS qty, SUM(l.line_total_cents) AS revenue_cents,
            SUM(l.cost_cents) AS cost_cents, SUM(l.line_total_cents) - SUM(l.cost_cents) AS margin_cents
       FROM sale_lines l JOIN sales s ON s.id = l.sale_id
      WHERE s.tenant_id = ? AND s.business_date BETWEEN ? AND ? AND s.status = 'paid'
      GROUP BY l.menu_item_id ORDER BY revenue_cents DESC`,
    tenantId, from, to,
  );
}

export function salesByCategory(db, tenantId, from, to) {
  return db.all(
    `SELECT COALESCE(c.name, 'بدون تصنيف') AS category, SUM(l.line_total_cents) AS revenue_cents, SUM(l.qty) AS qty
       FROM sale_lines l JOIN sales s ON s.id = l.sale_id
       JOIN menu_items m ON m.id = l.menu_item_id LEFT JOIN categories c ON c.id = m.category_id
      WHERE s.tenant_id = ? AND s.business_date BETWEEN ? AND ? AND s.status = 'paid'
      GROUP BY c.id ORDER BY revenue_cents DESC`,
    tenantId, from, to,
  );
}

export function salesByChannel(db, tenantId, from, to) {
  return db.all(
    `SELECT channel, COUNT(*) AS orders, SUM(total_cents) AS total_cents
       FROM sales WHERE tenant_id = ? AND business_date BETWEEN ? AND ? AND status = 'paid'
      GROUP BY channel ORDER BY total_cents DESC`,
    tenantId, from, to,
  );
}

export function paymentsByMethod(db, tenantId, from, to) {
  return db.all(
    `SELECT method, COUNT(*) AS count, SUM(amount_cents) AS total_cents
       FROM payments WHERE tenant_id = ? AND business_date BETWEEN ? AND ? AND sale_id IS NOT NULL
      GROUP BY method ORDER BY total_cents DESC`,
    tenantId, from, to,
  );
}

export function itemProfitability(db, tenantId, from, to) {
  const rows = salesByItem(db, tenantId, from, to);
  return rows.map((r) => ({
    ...r,
    margin_pct: r.revenue_cents ? Math.round((r.margin_cents / r.revenue_cents) * 1000) / 10 : 0,
  }));
}

export function wasteSummary(db, tenantId, from, to) {
  return db.all(
    `SELECT s.name AS item, s.unit, SUM(-m.qty) AS qty, ROUND(SUM(-m.qty * s.cost_cents)) AS cost_cents, COUNT(*) AS moves
       FROM stock_moves m JOIN stock_items s ON s.id = m.stock_item_id
      WHERE m.tenant_id = ? AND m.kind = 'waste' AND m.business_date BETWEEN ? AND ?
      GROUP BY s.id ORDER BY cost_cents DESC`,
    tenantId, from, to,
  );
}

export function staffPerformance(db, tenantId, from, to) {
  return db.all(
    `SELECT u.name AS user_name, u.role, COUNT(*) AS orders, SUM(s.total_cents) AS total_cents
       FROM sales s JOIN users u ON u.id = s.created_by
      WHERE s.tenant_id = ? AND s.business_date BETWEEN ? AND ? AND s.status = 'paid'
      GROUP BY u.id ORDER BY total_cents DESC`,
    tenantId, from, to,
  );
}

export function vatSummary(db, tenantId, from, to) {
  const sales = rangeSales(db, tenantId, from, to);
  const returns = rangeReturns(db, tenantId, from, to);
  return {
    output_tax_cents: sales.tax,
    return_tax_cents: returns.tax,
    net_tax_cents: sales.tax - returns.tax,
    taxable_sales_cents: sales.subtotal - sales.discount + sales.service,
    returns_cents: returns.total,
  };
}

export function pnl(db, tenantId, from, to) {
  const sales = rangeSales(db, tenantId, from, to);
  const returns = rangeReturns(db, tenantId, from, to);
  const expenses = rangeExpenses(db, tenantId, from, to);
  const grossRevenue = sales.total - returns.total;
  const vat = sales.tax - returns.tax;
  const revenueExVat = grossRevenue - vat;
  const cogs = sales.cost - returns.cost;
  const grossProfit = revenueExVat - cogs;
  return {
    gross_revenue_cents: grossRevenue, vat_cents: vat, revenue_ex_vat_cents: revenueExVat,
    cogs_cents: cogs, gross_profit_cents: grossProfit,
    expenses_cents: expenses.total, net_profit_cents: grossProfit - expenses.total,
    food_cost_pct: revenueExVat ? Math.round((cogs / revenueExVat) * 1000) / 10 : 0,
  };
}

export function dashboard(db, tenant, branchId = null) {
  const today = localDate(now(), tenant.timezone);
  const params = [tenant.id, today];
  let extra = '';
  if (branchId) { extra = ' AND branch_id = ?'; params.push(branchId); }
  const todaySales = db.get(
    `SELECT COUNT(*) AS orders, COALESCE(SUM(total_cents),0) AS total, COALESCE(SUM(tax_cents),0) AS tax,
            COALESCE(SUM(cost_cents),0) AS cost
       FROM sales WHERE tenant_id = ? AND business_date = ? AND status = 'paid'${extra}`,
    ...params,
  );
  const openOrdersCount = db.get(
    `SELECT COUNT(*) AS n FROM sales WHERE tenant_id = ? AND status = 'open'${extra}`,
    ...params.slice(0, 1).concat(branchId ? [branchId] : []),
  );
  const openShift = branchId
    ? db.get("SELECT * FROM shifts WHERE branch_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1", branchId)
    : null;
  const low = db.all(
    `SELECT s.id, s.name, s.unit, s.reorder_level,
            ROUND(COALESCE((SELECT SUM(sl.qty) FROM stock_levels sl JOIN warehouses w ON w.id = sl.warehouse_id WHERE w.tenant_id = s.tenant_id AND sl.stock_item_id = s.id),0), 3) AS qty
       FROM stock_items s WHERE s.tenant_id = ? AND s.active = 1`,
    tenant.id,
  ).filter((r) => r.qty <= r.reorder_level);
  const payables = db.all('SELECT id, opening_balance_cents FROM suppliers WHERE tenant_id = ? AND active = 1', tenant.id)
    .reduce((a, s) => {
      const purchased = db.get("SELECT COALESCE(SUM(total_cents),0) AS t FROM purchases WHERE supplier_id = ? AND status='received'", s.id).t;
      const paid = db.get('SELECT COALESCE(SUM(amount_cents),0) AS t FROM supplier_payments WHERE supplier_id = ?', s.id).t;
      return a + s.opening_balance_cents + purchased - paid;
    }, 0);
  const receivables = db.get('SELECT COALESCE(SUM(amount_cents),0) AS t FROM customer_ledger WHERE tenant_id = ?', tenant.id).t;
  const topItems = db.all(
    `SELECT l.name_snapshot AS name, SUM(l.qty) AS qty, SUM(l.line_total_cents) AS revenue_cents
       FROM sale_lines l JOIN sales s ON s.id = l.sale_id
      WHERE s.tenant_id = ? AND s.business_date = ? AND s.status='paid'
      GROUP BY l.name_snapshot ORDER BY revenue_cents DESC LIMIT 5`,
    tenant.id, today,
  );
  return {
    today, todaySales, openOrders: openOrdersCount.n, openShift, lowStock: low,
    payables_cents: payables, receivables_cents: receivables, topItems,
    avgTicket: todaySales.orders ? Math.round(todaySales.total / todaySales.orders) : 0,
  };
}

/** Menu engineering: popularity vs margin per item, in four classic quadrants. */
export function menuEngineering(db, tenantId, from, to) {
  const rows = salesByItem(db, tenantId, from, to);
  if (!rows.length) return [];
  const withUnit = rows.map((r) => ({
    ...r,
    unit_margin: r.qty ? r.margin_cents / r.qty : 0,
  }));
  const avgQty = withUnit.reduce((a, r) => a + r.qty, 0) / withUnit.length;
  const avgMargin = withUnit.reduce((a, r) => a + r.unit_margin, 0) / withUnit.length;
  return withUnit.map((r) => {
    const popular = r.qty >= avgQty;
    const profitable = r.unit_margin >= avgMargin;
    const klass = popular && profitable ? 'star' : popular ? 'plowhorse' : profitable ? 'puzzle' : 'dog';
    return { ...r, popular, profitable, klass };
  }).sort((a, b) => b.margin_cents - a.margin_cents);
}

/** Next-7-day projection: average of the last four same weekdays, plus the hourly shape. */
export function forecast(db, tenantId, { days = 28, horizon = 7 } = {}) {
  const today = localDate(now());
  const from = addDays(today, -(days - 1));
  const rows = db.all(
    `SELECT business_date AS day, COUNT(*) AS orders, SUM(total_cents) AS total_cents
       FROM sales WHERE tenant_id = ? AND business_date BETWEEN ? AND ? AND status = 'paid'
      GROUP BY business_date ORDER BY business_date`,
    tenantId, from, today,
  );
  const byWeekday = new Map();
  for (const r of rows) {
    const wd = new Date(r.day + 'T12:00:00Z').getUTCDay();
    if (!byWeekday.has(wd)) byWeekday.set(wd, []);
    byWeekday.get(wd).push(r);
  }
  const averages = new Map();
  for (const [wd, list] of byWeekday) {
    const last4 = list.slice(-4);
    averages.set(wd, {
      weekday: wd,
      samples: last4.length,
      avg_sales: Math.round(last4.reduce((a, r) => a + r.total_cents, 0) / last4.length),
      avg_orders: Math.round(last4.reduce((a, r) => a + r.orders, 0) / last4.length),
    });
  }
  const out = [];
  for (let i = 1; i <= horizon; i++) {
    const day = addDays(today, i);
    const wd = new Date(day + 'T12:00:00Z').getUTCDay();
    const a = averages.get(wd);
    out.push({ day, weekday: wd, expected_sales: a?.avg_sales ?? 0, expected_orders: a?.avg_orders ?? 0, samples: a?.samples ?? 0 });
  }
  const hourly = db.all(
    `SELECT CAST(strftime('%H', created_at) AS INTEGER) AS hour_utc, COUNT(*) AS orders, SUM(total_cents) AS total_cents
       FROM sales WHERE tenant_id = ? AND business_date BETWEEN ? AND ? AND status = 'paid'
      GROUP BY hour_utc ORDER BY hour_utc`,
    tenantId, from, today,
  );
  const totalExpected = out.reduce((a, r) => a + r.expected_sales, 0);
  return { days, horizon, history: rows, averages: [...averages.values()], projection: out, hourly, total_expected_cents: totalExpected };
}

// Labour cost from the time clock against an hourly rate per employee, set
// against sales for the same days. This is the number an owner runs a
// restaurant on: labour as a percentage of sales.
export function labourCost(db, tenantId, from, to) {
  // each shift is costed at the rate that was in force on the day it was worked,
  // so raising a wage today never rewrites last month's labour percentage
  const shifts = db.all(
    `SELECT c.user_id, c.work_date,
            (julianday(COALESCE(c.clock_out, datetime('now'))) - julianday(c.clock_in)) * 24 AS hours,
            COALESCE((SELECT r.rate_cents FROM user_rates r
                       WHERE r.user_id = c.user_id AND r.effective_from <= c.work_date
                       ORDER BY r.effective_from DESC, r.id DESC LIMIT 1), u.hourly_rate_cents, 0) AS rate_cents
       FROM staff_clock c JOIN users u ON u.id = c.user_id
      WHERE c.tenant_id = ? AND c.work_date BETWEEN ? AND ?
      ORDER BY c.user_id, c.work_date`,
    tenantId, from, to,
  );
  const byUser = new Map();
  for (const row of shifts) {
    const entry = byUser.get(row.user_id) || { hours: 0, cost: 0, rate: 0 };
    const hours = Number(row.hours || 0);
    entry.hours += hours;
    entry.cost += hours * row.rate_cents;
    entry.rate = row.rate_cents;
    byUser.set(row.user_id, entry);
  }
  const users = db.all("SELECT id, name, role, hourly_rate_cents FROM users WHERE tenant_id = ? AND role != 'customer'", tenantId);
  const rows = users
    .filter((u) => byUser.has(u.id))
    .map((u) => ({
      user_id: u.id, user_name: u.name, role: u.role, hourly_rate_cents: byUser.get(u.id).rate,
      shifts: shifts.filter((s) => s.user_id === u.id).length, hours: byUser.get(u.id).hours,
    }))
    .sort((a, b) => a.user_name.localeCompare(b.user_name, 'ar'));
  const people = rows.map((r) => {
    const hours = Math.round(Number(r.hours || 0) * 100) / 100;
    const cost = Math.round(byUser.get(r.user_id).cost);
    return {
      user_id: r.user_id, name: r.user_name, role: r.role,
      hours, rate_cents: r.hourly_rate_cents,
      cost_cents: cost,
      missing_rate: !r.hourly_rate_cents,
    };
  });
  const hours = Math.round(people.reduce((a, p) => a + p.hours, 0) * 100) / 100;
  const cost = people.reduce((a, p) => a + p.cost_cents, 0);
  const sales = db.get(
    "SELECT COALESCE(SUM(total_cents),0) AS t FROM sales WHERE tenant_id = ? AND business_date BETWEEN ? AND ? AND status = 'paid'",
    tenantId, from, to,
  ).t;
  const salesExVat = db.get(
    "SELECT COALESCE(SUM(subtotal_cents - discount_cents),0) AS t FROM sales WHERE tenant_id = ? AND business_date BETWEEN ? AND ? AND status = 'paid'",
    tenantId, from, to,
  ).t;
  return {
    people, hours, cost_cents: cost,
    sales_cents: sales,
    labour_pct: sales ? Math.round((cost / sales) * 1000) / 10 : 0,
    sales_per_hour_cents: hours ? Math.round(sales / hours) : 0,
    hours_per_1000_cents: sales ? Math.round((hours / (sales / 100000)) * 10) / 10 : 0,
    missing_rates: people.filter((p) => p.missing_rate).length,
    sales_ex_vat_cents: salesExVat,
  };
}

// The same thing per day, for a trend line.
export function labourByDay(db, tenantId, from, to) {
  const days = db.all(
    `SELECT c.work_date AS day,
            SUM((julianday(COALESCE(c.clock_out, datetime('now'))) - julianday(c.clock_in)) * 24) AS hours,
            SUM((julianday(COALESCE(c.clock_out, datetime('now'))) - julianday(c.clock_in)) * 24
                * COALESCE((SELECT r.rate_cents FROM user_rates r
                             WHERE r.user_id = c.user_id AND r.effective_from <= c.work_date
                             ORDER BY r.effective_from DESC, r.id DESC LIMIT 1), u.hourly_rate_cents, 0)) AS cost
       FROM staff_clock c JOIN users u ON u.id = c.user_id
      WHERE c.tenant_id = ? AND c.work_date BETWEEN ? AND ?
      GROUP BY c.work_date ORDER BY c.work_date`,
    tenantId, from, to,
  );
  const sales = db.all(
    `SELECT business_date AS day, SUM(total_cents) AS sales FROM sales
      WHERE tenant_id = ? AND business_date BETWEEN ? AND ? AND status = 'paid'
      GROUP BY business_date`,
    tenantId, from, to,
  );
  const salesMap = new Map(sales.map((s) => [s.day, s.sales]));
  return days.map((d) => {
    const cost = Math.round(d.cost || 0);
    const daySales = salesMap.get(d.day) || 0;
    return {
      day: d.day,
      hours: Math.round(Number(d.hours || 0) * 100) / 100,
      cost_cents: cost,
      sales_cents: daySales,
      labour_pct: daySales ? Math.round((cost / daySales) * 1000) / 10 : 0,
      sales_per_hour_cents: d.hours ? Math.round(daySales / d.hours) : 0,
    };
  });
}

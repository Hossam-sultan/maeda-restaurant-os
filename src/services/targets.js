// Monthly targets per branch and the progress against them. A target the owner
// sets once and never sees again is useless, so the dashboard reads these and
// says out loud when a line is crossed.
import { now, localDate, addDays, userError } from '../util.js';
import { audit } from '../db.js';
import * as reports from './reports.js';

export function monthOf(dateStr) {
  return String(dateStr || '').slice(0, 7);
}

export function monthRange(month) {
  const [year, mon] = String(month).split('-').map(Number);
  const from = `${month}-01`;
  const lastDay = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return { from, to: `${month}-${String(lastDay).padStart(2, '0')}`, days: lastDay };
}

export function get(db, tenantId, branchId, month) {
  return db.get(
    'SELECT * FROM targets WHERE tenant_id = ? AND branch_id = ? AND month = ?',
    tenantId, branchId, month,
  ) || null;
}

export function set(db, { tenant, branchId, month, salesCents = 0, foodCostPct = 0, labourPct = 0, userId = null }) {
  if (!/^\d{4}-\d{2}$/.test(String(month || ''))) throw userError('الشهر لازم يكون بالشكل YYYY-MM', 'The month has to look like YYYY-MM');
  const sales = Math.max(0, Math.round(Number(salesCents) || 0));
  const food = Math.max(0, Math.min(100, Number(foodCostPct) || 0));
  const labour = Math.max(0, Math.min(100, Number(labourPct) || 0));
  db.run(
    `INSERT INTO targets (tenant_id, branch_id, month, sales_cents, food_cost_pct, labour_pct, created_at)
     VALUES (?,?,?,?,?,?,?)
     ON CONFLICT (tenant_id, branch_id, month) DO UPDATE SET
       sales_cents = excluded.sales_cents, food_cost_pct = excluded.food_cost_pct,
       labour_pct = excluded.labour_pct, created_at = excluded.created_at`,
    tenant.id, branchId, month, sales, food, labour, now(),
  );
  audit(db, { tenantId: tenant.id, userId, action: 'targets.set', entity: 'target', entityId: 0, detail: `${month} sales ${sales}` });
  return get(db, tenant.id, branchId, month);
}

// Progress for one month: what has been sold, what the month should be pacing
// to by today, and where food cost and labour sit against their ceilings.
export function progress(db, tenant, branchId, month = null) {
  const today = localDate(now(), tenant.timezone);
  const m = month || monthOf(today);
  const target = get(db, tenant.id, branchId, m);
  const { from, to, days } = monthRange(m);
  const salesRow = db.get(
    `SELECT COALESCE(SUM(total_cents),0) AS sales, COALESCE(SUM(subtotal_cents - discount_cents),0) AS net,
            COALESCE(SUM(cost_cents),0) AS cost
       FROM sales WHERE tenant_id = ? AND business_date BETWEEN ? AND ? AND status = 'paid'
       ${branchId ? 'AND branch_id = ?' : ''}`,
    ...(branchId ? [tenant.id, from, to, branchId] : [tenant.id, from, to]),
  );
  const isCurrent = monthOf(today) === m;
  const elapsed = isCurrent ? Number(today.slice(8, 10)) : days;
  const labour = reports.labourCost(db, tenant.id, from, isCurrent ? today : to);
  const foodPct = salesRow.net ? Math.round((salesRow.cost / salesRow.net) * 1000) / 10 : 0;
  const pace = elapsed ? Math.round(salesRow.sales / elapsed) * days : 0;
  return {
    month: m, target, days, elapsed, isCurrent,
    sales_cents: salesRow.sales,
    net_cents: salesRow.net,
    food_cost_pct: foodPct,
    labour_pct: labour.labour_pct,
    labour_cost_cents: labour.cost_cents,
    projected_sales_cents: pace,
    sales_pct_of_target: target?.sales_cents ? Math.round((salesRow.sales / target.sales_cents) * 100) : null,
    projected_pct_of_target: target?.sales_cents ? Math.round((pace / target.sales_cents) * 100) : null,
    food_over: Boolean(target?.food_cost_pct && foodPct > target.food_cost_pct),
    labour_over: Boolean(target?.labour_pct && labour.labour_pct > target.labour_pct),
    sales_behind: Boolean(target?.sales_cents && isCurrent && pace < target.sales_cents),
  };
}

// The lines the dashboard raises, in the order an owner would want to read them.
export function alerts(db, tenant, branchId) {
  const out = [];
  const p = progress(db, tenant, branchId);
  if (!p.target) return out;
  if (p.food_over) {
    out.push({ kind: 'bad', ar: `تكلفة الطعام ${p.food_cost_pct}% والهدف ${p.target.food_cost_pct}%`, en: `Food cost ${p.food_cost_pct}% against a ${p.target.food_cost_pct}% target` });
  }
  if (p.labour_over) {
    out.push({ kind: 'bad', ar: `نسبة العمالة ${p.labour_pct}% والهدف ${p.target.labour_pct}%`, en: `Labour ${p.labour_pct}% against a ${p.target.labour_pct}% target` });
  }
  if (p.sales_behind) {
    out.push({
      kind: 'warn',
      ar: `المبيعات على المسار ${p.projected_sales_cents / 100} من هدف ${p.target.sales_cents / 100}`,
      en: `Sales pacing to ${(p.projected_sales_cents / 100).toFixed(0)} against a target of ${(p.target.sales_cents / 100).toFixed(0)}`,
    });
  }
  return out;
}

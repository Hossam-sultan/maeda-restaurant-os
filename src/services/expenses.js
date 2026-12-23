import { now, localDate, userError } from '../util.js';
import { audit } from '../db.js';
import { currentShift } from './shifts.js';

export const EXPENSE_CATEGORIES = [
  { key: 'rent', ar: 'إيجار', en: 'Rent' },
  { key: 'salaries', ar: 'مرتبات', en: 'Salaries' },
  { key: 'utilities', ar: 'كهربا ومياه', en: 'Utilities' },
  { key: 'gas', ar: 'غاز', en: 'Gas' },
  { key: 'maintenance', ar: 'صيانة', en: 'Maintenance' },
  { key: 'supplies', ar: 'مستلزمات تشغيل', en: 'Operating supplies' },
  { key: 'marketing', ar: 'تسويق', en: 'Marketing' },
  { key: 'delivery', ar: 'توصيل', en: 'Delivery' },
  { key: 'other', ar: 'أخرى', en: 'Other' },
];

export function categoryLabel(key, lang = 'ar') {
  const c = EXPENSE_CATEGORIES.find((x) => x.key === key);
  return c ? c[lang] : key;
}

export function createExpense(db, { tenant, branchId, category, description = '', amountCents, method = 'cash', supplierId = null, userId = null }) {
  const amount = Math.round(Number(amountCents));
  if (!Number.isFinite(amount) || amount <= 0) throw userError('المبلغ لازم يكون أكبر من صفر', 'The amount has to be more than zero');
  if (!EXPENSE_CATEGORIES.some((c) => c.key === category)) throw userError('نوع مصروف غير معروف', 'Unknown expense category');
  const ts = now();
  const shift = method === 'cash' ? currentShift(db, branchId) : null;
  const r = db.run(
    `INSERT INTO expenses (tenant_id, branch_id, category, description, amount_cents, method, shift_id, supplier_id, user_id, business_date, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    tenant.id, branchId, category, description, amount, method, shift?.id ?? null, supplierId, userId, localDate(ts, tenant.timezone), ts,
  );
  const id = Number(r.lastInsertRowid);
  audit(db, { tenantId: tenant.id, userId, action: 'expense.create', entity: 'expense', entityId: id, detail: `${category} ${amount}` });
  return id;
}

export function expenses(db, tenantId, { from = null, to = null, branchId = null, category = null, limit = 300 } = {}) {
  const params = [tenantId];
  const where = ['e.tenant_id = ?'];
  if (from) { where.push('e.business_date >= ?'); params.push(from); }
  if (to) { where.push('e.business_date <= ?'); params.push(to); }
  if (branchId) { where.push('e.branch_id = ?'); params.push(branchId); }
  if (category) { where.push('e.category = ?'); params.push(category); }
  return db.all(
    `SELECT e.*, b.name AS branch_name, u.name AS user_name
       FROM expenses e JOIN branches b ON b.id = e.branch_id LEFT JOIN users u ON u.id = e.user_id
      WHERE ${where.join(' AND ')} ORDER BY e.id DESC LIMIT ?`,
    ...params, limit,
  );
}

export function expenseSummary(db, tenantId, from, to) {
  return db.all(
    `SELECT category, COUNT(*) AS count, SUM(amount_cents) AS total_cents
       FROM expenses WHERE tenant_id = ? AND business_date BETWEEN ? AND ?
      GROUP BY category ORDER BY total_cents DESC`,
    tenantId, from, to,
  );
}

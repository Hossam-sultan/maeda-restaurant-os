import { now, localDate, userError } from '../util.js';

export function openEntry(db, userId) {
  return db.get('SELECT * FROM staff_clock WHERE user_id = ? AND clock_out IS NULL ORDER BY id DESC LIMIT 1', userId);
}

export function clockIn(db, { tenant, branchId, userId, note = '' }) {
  const open = openEntry(db, userId);
  if (open) return open.id;
  const ts = now();
  const r = db.run('INSERT INTO staff_clock (tenant_id, branch_id, user_id, clock_in, work_date, note) VALUES (?,?,?,?,?,?)',
    tenant.id, branchId, userId, ts, localDate(ts, tenant.timezone), note);
  return Number(r.lastInsertRowid);
}

export function clockOut(db, { userId }) {
  const open = openEntry(db, userId);
  if (!open) throw userError('مفيش تسجيل حضور مفتوح', 'There is no open clock-in');
  db.run('UPDATE staff_clock SET clock_out = ? WHERE id = ?', now(), open.id);
  return open.id;
}

export function todayFor(db, tenant, userId) {
  const day = localDate(now(), tenant.timezone);
  return db.all('SELECT * FROM staff_clock WHERE user_id = ? AND work_date = ? ORDER BY id', userId, day);
}

export function hoursReport(db, tenantId, from, to) {
  return db.all(
    `SELECT u.name AS user_name, u.role,
            COUNT(c.id) AS shifts,
            ROUND(SUM((julianday(COALESCE(c.clock_out, datetime('now'))) - julianday(c.clock_in)) * 24), 2) AS hours
       FROM staff_clock c JOIN users u ON u.id = c.user_id
      WHERE c.tenant_id = ? AND c.work_date BETWEEN ? AND ?
      GROUP BY c.user_id ORDER BY hours DESC`,
    tenantId, from, to,
  );
}

export function openNow(db, tenantId) {
  return db.all(
    `SELECT c.*, u.name AS user_name FROM staff_clock c JOIN users u ON u.id = c.user_id
      WHERE c.tenant_id = ? AND c.clock_out IS NULL ORDER BY c.id`, tenantId,
  );
}

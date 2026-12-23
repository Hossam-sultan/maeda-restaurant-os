import { now, addDays, userError } from '../util.js';
import { audit } from '../db.js';

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function minutes(hhmm) {
  const m = TIME_RE.exec(String(hhmm || ''));
  if (!m) throw userError('الوقت لازم يكون بالشكل HH:MM', 'The time has to look like HH:MM');
  return Number(m[1]) * 60 + Number(m[2]);
}

export function durationHours(start, end) {
  const d = minutes(end) - minutes(start);
  return d > 0 ? Math.round((d / 60) * 100) / 100 : 0;
}

// Saturday-first week, the way rotas are written in Egypt.
export function weekStart(dateStr) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  const back = (d.getUTCDay() + 1) % 7;
  return addDays(dateStr, -back);
}

export function weekDays(startStr) {
  return Array.from({ length: 7 }, (_, i) => addDays(startStr, i));
}

export function entriesBetween(db, tenantId, from, to) {
  return db.all(
    `SELECT r.*, u.name AS user_name, u.role AS user_role
       FROM rota_shifts r JOIN users u ON u.id = r.user_id
      WHERE r.tenant_id = ? AND r.work_date BETWEEN ? AND ?
      ORDER BY r.work_date, r.start_time, u.name`,
    tenantId, from, to,
  );
}

function overlaps(db, tenantId, { userId, workDate, start, end, excludeId = null }) {
  const rows = db.all(
    'SELECT * FROM rota_shifts WHERE tenant_id = ? AND user_id = ? AND work_date = ?',
    tenantId, userId, workDate,
  );
  return rows.find((r) => {
    if (excludeId && r.id === Number(excludeId)) return false;
    return minutes(start) < minutes(r.end_time) && minutes(r.start_time) < minutes(end);
  }) || null;
}

export function addEntry(db, { tenant, branchId, userId, workDate, start, end, role = '', note = '' }) {
  const uidNum = Number(userId);
  if (!uidNum) throw userError('اختار الموظف', 'Choose the employee');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(workDate || ''))) throw userError('التاريخ مش صح', 'That date is not valid');
  if (minutes(end) <= minutes(start)) throw userError('وقت النهاية لازم يكون بعد البداية', 'The end time has to be after the start');
  if (durationHours(start, end) > 16) throw userError('الوردية أطول من ١٦ ساعة', 'A shift longer than 16 hours is not allowed');
  const clash = overlaps(db, tenant.id, { userId: uidNum, workDate, start, end });
  if (clash) throw userError(`الموظف عنده وردية تانية في نفس الوقت (${clash.start_time}–${clash.end_time})`, `This employee already has a shift at that time (${clash.start_time}–${clash.end_time})`);
  const user = db.get('SELECT id, role, branch_id FROM users WHERE id = ? AND tenant_id = ?', uidNum, tenant.id);
  if (!user) throw userError('الموظف مش موجود', 'Employee not found');
  const r = db.run(
    `INSERT INTO rota_shifts (tenant_id, branch_id, user_id, work_date, start_time, end_time, role, note, created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    tenant.id, branchId || user.branch_id || null, uidNum, workDate, start, end, role || user.role, note, now(),
  );
  const id = Number(r.lastInsertRowid);
  audit(db, { tenantId: tenant.id, userId: null, action: 'rota.add', entity: 'rota_shift', entityId: id, detail: `${workDate} ${start}-${end}` });
  return id;
}

export function deleteEntry(db, { tenant, id }) {
  const row = db.get('SELECT * FROM rota_shifts WHERE id = ? AND tenant_id = ?', id, tenant.id);
  if (!row) throw userError('الوردية مش موجودة', 'Shift not found');
  db.run('DELETE FROM rota_shifts WHERE id = ?', id);
  audit(db, { tenantId: tenant.id, userId: null, action: 'rota.delete', entity: 'rota_shift', entityId: Number(id) });
  return row;
}

// Copy a whole week forward: every entry of the source week lands on the same weekday next week.
export function copyWeek(db, { tenant, branchId, fromStart, toStart }) {
  const from = weekDays(fromStart);
  const to = weekDays(toStart);
  const rows = entriesBetween(db, tenant.id, from[0], from[6]);
  let created = 0;
  const skipped = [];
  for (const r of rows) {
    const idx = from.indexOf(r.work_date);
    const target = to[idx];
    try {
      addEntry(db, {
        tenant, branchId, userId: r.user_id, workDate: target,
        start: r.start_time, end: r.end_time, role: r.role, note: r.note,
      });
      created += 1;
    } catch (e) {
      skipped.push(`${target} ${r.user_name}: ${e.message}`);
    }
  }
  return { created, skipped };
}

export function grid(entries, days) {
  const byDay = new Map(days.map((d) => [d, []]));
  for (const e of entries) {
    if (!byDay.has(e.work_date)) byDay.set(e.work_date, []);
    byDay.get(e.work_date).push(e);
  }
  return days.map((d) => ({ date: d, entries: byDay.get(d) || [] }));
}

// Coverage: does every open day have at least one cashier-capable and one manager on?
export function coverage(db, tenant, days, entries) {
  const perDay = grid(entries, days).map(({ date, entries: list }) => {
    const roles = list.map((e) => e.role);
    const hours = list.reduce((a, e) => a + durationHours(e.start_time, e.end_time), 0);
    const people = new Set(list.map((e) => e.user_id)).size;
    const issues = [];
    if (!list.length) issues.push({ ar: 'مفيش حد مجدول', en: 'nobody scheduled' });
    else {
      if (!roles.some((r) => r === 'cashier' || r === 'manager' || r === 'owner')) issues.push({ ar: 'مفيش كاشير', en: 'no cashier' });
      if (!roles.some((r) => r === 'manager' || r === 'owner')) issues.push({ ar: 'مفيش مدير', en: 'no manager' });
      if (!roles.some((r) => r === 'kitchen')) issues.push({ ar: 'مفيش مطبخ', en: 'no kitchen staff' });
    }
    return { date, people, hours: Math.round(hours * 100) / 100, issues, entries: list };
  });
  return perDay;
}

// Planned (rota) vs actual (clock-in) hours per employee for the same range.
export function plannedVsActual(db, tenant, from, to) {
  const planned = db.all(
    `SELECT u.id AS user_id, u.name AS user_name, u.role,
            COUNT(r.id) AS planned_shifts,
            SUM((CAST(substr(r.end_time,1,2) AS INTEGER)*60 + CAST(substr(r.end_time,4,2) AS INTEGER))
              - (CAST(substr(r.start_time,1,2) AS INTEGER)*60 + CAST(substr(r.start_time,4,2) AS INTEGER))) AS planned_minutes
       FROM rota_shifts r JOIN users u ON u.id = r.user_id
      WHERE r.tenant_id = ? AND r.work_date BETWEEN ? AND ?
      GROUP BY u.id ORDER BY u.name`,
    tenant.id, from, to,
  );
  const actual = db.all(
    `SELECT c.user_id, COUNT(c.id) AS actual_shifts,
            SUM((julianday(COALESCE(c.clock_out, datetime('now'))) - julianday(c.clock_in)) * 24) AS actual_hours
       FROM staff_clock c
      WHERE c.tenant_id = ? AND c.work_date BETWEEN ? AND ?
      GROUP BY c.user_id`,
    tenant.id, from, to,
  );
  const actMap = new Map(actual.map((a) => [a.user_id, a]));
  const rows = planned.map((p) => {
    const a = actMap.get(p.user_id) || { actual_shifts: 0, actual_hours: 0 };
    const plannedH = Math.round((p.planned_minutes / 60) * 100) / 100;
    const actualH = Math.round(Number(a.actual_hours || 0) * 100) / 100;
    return {
      user_id: p.user_id, user_name: p.user_name, role: p.role,
      planned_shifts: p.planned_shifts, planned_hours: plannedH,
      actual_shifts: a.actual_shifts, actual_hours: actualH,
      variance_hours: Math.round((actualH - plannedH) * 100) / 100,
    };
  });
  // people who clocked in with no rota entry at all
  for (const a of actual) {
    if (!planned.some((p) => p.user_id === a.user_id)) {
      const u = db.get('SELECT name, role FROM users WHERE id = ?', a.user_id);
      rows.push({
        user_id: a.user_id, user_name: u?.name || `#${a.user_id}`, role: u?.role || '',
        planned_shifts: 0, planned_hours: 0, actual_shifts: a.actual_shifts,
        actual_hours: Math.round(Number(a.actual_hours || 0) * 100) / 100,
        variance_hours: Math.round(Number(a.actual_hours || 0) * 100) / 100,
      });
    }
  }
  return rows;
}

export function staff(db, tenantId) {
  return db.all(
    "SELECT id, name, role, branch_id FROM users WHERE tenant_id = ? AND active = 1 AND role != 'customer' ORDER BY name",
    tenantId,
  );
}

// Bookings and the door queue. A reservation holds a table for a window; the
// waitlist is the walk-in queue with a quoted wait. Both are per branch and per
// day, which is how a host stand actually works.
import { now, localDate, userError } from '../util.js';
import { audit } from '../db.js';

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const HOLD_MINUTES = 90;

export const RES_STATUS = {
  booked: { ar: 'محجوز', en: 'Booked', kind: 'warn' },
  seated: { ar: 'قاعد', en: 'Seated', kind: 'ok' },
  cancelled: { ar: 'ملغي', en: 'Cancelled', kind: 'bad' },
  no_show: { ar: 'مجاش', en: 'No-show', kind: 'bad' },
};

function minutes(hhmm) {
  const m = TIME_RE.exec(String(hhmm || ''));
  if (!m) throw userError('الوقت لازم يكون بالشكل HH:MM', 'The time has to look like HH:MM');
  return Number(m[1]) * 60 + Number(m[2]);
}

export function dayFor(tenant, date) {
  return date || localDate(now(), tenant.timezone);
}

export function list(db, tenantId, branchId, date) {
  return db.all(
    `SELECT r.*, t.code AS table_code,
            (SELECT s.id FROM sales s WHERE s.id = r.sale_id) AS open_sale_id
       FROM reservations r LEFT JOIN tables_ t ON t.id = r.table_id
      WHERE r.tenant_id = ? AND r.branch_id = ? AND r.date = ?
      ORDER BY r.time, r.id`,
    tenantId, branchId, date,
  );
}

export function week(db, tenantId, branchId, from, to) {
  return db.all(
    `SELECT r.date, COUNT(*) AS bookings, SUM(r.party_size) AS guests,
            SUM(CASE WHEN r.status = 'no_show' THEN 1 ELSE 0 END) AS no_shows
       FROM reservations r
      WHERE r.tenant_id = ? AND r.branch_id = ? AND r.date BETWEEN ? AND ? AND r.status != 'cancelled'
      GROUP BY r.date ORDER BY r.date`,
    tenantId, branchId, from, to,
  );
}

function clash(db, tenantId, { tableId, date, time, excludeId = null }) {
  if (!tableId) return null;
  const start = minutes(time);
  const rows = db.all(
    `SELECT * FROM reservations
      WHERE tenant_id = ? AND table_id = ? AND date = ? AND status IN ('booked','seated')`,
    tenantId, tableId, date,
  );
  return rows.find((r) => {
    if (excludeId && r.id === Number(excludeId)) return false;
    const other = minutes(r.time);
    return Math.abs(other - start) < HOLD_MINUTES;
  }) || null;
}

export function create(db, { tenant, branchId, name, phone = '', partySize, date, time, tableId = null, note = '', userId = null }) {
  if (!String(name || '').trim()) throw userError('اكتب اسم الحجز', 'Enter the booking name');
  const size = Number(partySize) || 0;
  if (size < 1 || size > 60) throw userError('عدد الأفراد لازم يكون بين ١ و ٦٠', 'The party size has to be between 1 and 60');
  const day = dayFor(tenant, date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw userError('التاريخ مش صح', 'That date is not valid');
  minutes(time);
  let table = tableId ? Number(tableId) : null;
  if (table) {
    const t = db.get('SELECT * FROM tables_ WHERE id = ? AND tenant_id = ?', table, tenant.id);
    if (!t) throw userError('الطاولة مش موجودة', 'Table not found');
    if (t.seats < size) throw userError(`الطاولة ${t.code} بتاخد ${t.seats} أفراد بس`, `Table ${t.code} seats only ${t.seats}`);
    const c = clash(db, tenant.id, { tableId: table, date: day, time });
    if (c) throw userError(`الطاولة ${t.code} محجوزة ${c.time} (${c.name}) — الفرق لازم يكون ${HOLD_MINUTES} دقيقة على الأقل`, `Table ${t.code} is booked at ${c.time} (${c.name}); leave at least ${HOLD_MINUTES} minutes between them`);
  } else {
    // no table picked: give them the smallest free table that fits
    const free = db.all(
      `SELECT t.* FROM tables_ t WHERE t.tenant_id = ? AND t.branch_id = ? AND t.seats >= ? ORDER BY t.seats, t.code`,
      tenant.id, branchId, size,
    ).find((t) => !clash(db, tenant.id, { tableId: t.id, date: day, time }));
    table = free ? free.id : null;
  }
  const r = db.run(
    `INSERT INTO reservations (tenant_id, branch_id, name, phone, party_size, date, time, table_id, status, note, created_at, created_by)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    tenant.id, branchId, String(name).trim(), phone, size, day, time, table, 'booked', note, now(), userId,
  );
  const id = Number(r.lastInsertRowid);
  audit(db, { tenantId: tenant.id, userId, action: 'reservation.create', entity: 'reservation', entityId: id, detail: `${day} ${time} x${size}` });
  return id;
}

export function setStatus(db, { tenant, id, status, userId = null }) {
  const row = db.get('SELECT * FROM reservations WHERE id = ? AND tenant_id = ?', id, tenant.id);
  if (!row) throw userError('الحجز مش موجود', 'Booking not found');
  if (!['booked', 'seated', 'cancelled', 'no_show'].includes(status)) throw userError('حالة غير معروفة', 'Unknown status');
  if (row.status === 'seated' && status === 'cancelled') throw userError('الحجز قاعد بالفعل — اقفله من الفاتورة', 'The party is already seated; close it from the bill');
  db.run('UPDATE reservations SET status = ? WHERE id = ?', status, id);
  audit(db, { tenantId: tenant.id, userId, action: `reservation.${status}`, entity: 'reservation', entityId: Number(id) });
  return row;
}

export function assignTable(db, { tenant, id, tableId, userId = null }) {
  const row = db.get('SELECT * FROM reservations WHERE id = ? AND tenant_id = ?', id, tenant.id);
  if (!row) throw userError('الحجز مش موجود', 'Booking not found');
  const table = db.get('SELECT * FROM tables_ WHERE id = ? AND tenant_id = ?', Number(tableId), tenant.id);
  if (!table) throw userError('الطاولة مش موجودة', 'Table not found');
  if (table.seats < row.party_size) throw userError(`الطاولة ${table.code} بتاخد ${table.seats} أفراد بس`, `Table ${table.code} seats only ${table.seats}`);
  const c = clash(db, tenant.id, { tableId: table.id, date: row.date, time: row.time, excludeId: row.id });
  if (c) throw userError(`الطاولة ${table.code} محجوزة ${c.time} (${c.name})`, `Table ${table.code} is booked at ${c.time} (${c.name})`);
  db.run('UPDATE reservations SET table_id = ? WHERE id = ?', table.id, id);
  audit(db, { tenantId: tenant.id, userId, action: 'reservation.assign', entity: 'reservation', entityId: Number(id), detail: table.code });
  return table;
}

export function remove(db, { tenant, id, userId = null }) {
  const row = db.get('SELECT * FROM reservations WHERE id = ? AND tenant_id = ?', id, tenant.id);
  if (!row) throw userError('الحجز مش موجود', 'Booking not found');
  db.run('DELETE FROM reservations WHERE id = ?', id);
  audit(db, { tenantId: tenant.id, userId, action: 'reservation.delete', entity: 'reservation', entityId: Number(id) });
  return row;
}

// ---------- waitlist ----------

export function waitlist(db, tenantId, branchId) {
  return db.all(
    `SELECT w.* FROM waitlist w
      WHERE w.tenant_id = ? AND w.branch_id = ? AND w.status = 'waiting'
      ORDER BY w.created_at, w.id`,
    tenantId, branchId,
  );
}

export function addToWaitlist(db, { tenant, branchId, name, phone = '', partySize, quotedMinutes = 20, note = '', userId = null }) {
  if (!String(name || '').trim()) throw userError('اكتب اسم العميل', 'Enter the customer name');
  const size = Number(partySize) || 0;
  if (size < 1 || size > 60) throw userError('عدد الأفراد لازم يكون بين ١ و ٦٠', 'The party size has to be between 1 and 60');
  const r = db.run(
    `INSERT INTO waitlist (tenant_id, branch_id, name, phone, party_size, quoted_minutes, status, note, created_at, created_by)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    tenant.id, branchId, String(name).trim(), phone, size, Math.max(0, Number(quotedMinutes) || 0), 'waiting', note, now(), userId,
  );
  const id = Number(r.lastInsertRowid);
  audit(db, { tenantId: tenant.id, userId, action: 'waitlist.add', entity: 'waitlist', entityId: id, detail: `x${size}` });
  return id;
}

export function waitlistStatus(db, { tenant, id, status, userId = null }) {
  if (!['waiting', 'seated', 'left'].includes(status)) throw userError('حالة غير معروفة', 'Unknown status');
  const row = db.get('SELECT * FROM waitlist WHERE id = ? AND tenant_id = ?', id, tenant.id);
  if (!row) throw userError('الطلب مش موجود', 'Order not found');
  db.run('UPDATE waitlist SET status = ?, seated_at = ? WHERE id = ?', status, status === 'seated' ? now() : null, id);
  audit(db, { tenantId: tenant.id, userId, action: `waitlist.${status}`, entity: 'waitlist', entityId: Number(id) });
  return row;
}

export function waitlistStats(db, tenant, branchId) {
  const today = localDate(now(), tenant.timezone);
  const rows = db.all(
    `SELECT * FROM waitlist WHERE tenant_id = ? AND branch_id = ? AND substr(created_at,1,10) = ?`,
    tenant.id, branchId, today,
  );
  const waiting = rows.filter((r) => r.status === 'waiting');
  const seated = rows.filter((r) => r.status === 'seated');
  const left = rows.filter((r) => r.status === 'left');
  const waits = seated
    .filter((r) => r.seated_at)
    .map((r) => (new Date(r.seated_at) - new Date(r.created_at)) / 60000)
    .filter((n) => Number.isFinite(n) && n >= 0);
  return {
    waiting: waiting.length,
    guestsWaiting: waiting.reduce((a, r) => a + r.party_size, 0),
    seatedToday: seated.length,
    leftToday: left.length,
    avgWaitMinutes: waits.length ? Math.round(waits.reduce((a, n) => a + n, 0) / waits.length) : null,
    longestWaitMinutes: waiting.length
      ? Math.max(...waiting.map((r) => Math.round((Date.now() - new Date(r.created_at)) / 60000)))
      : 0,
  };
}

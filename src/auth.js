import crypto from 'node:crypto';
import { hashPassword, verifyPassword, now, uid, safeEqual } from './util.js';
import { audit } from './db.js';

export const ROLES = {
  owner: { ar: 'صاحب المطعم', en: 'Owner' },
  manager: { ar: 'مدير', en: 'Manager' },
  cashier: { ar: 'كاشير', en: 'Cashier' },
  waiter: { ar: 'ويتر', en: 'Waiter' },
  kitchen: { ar: 'مطبخ', en: 'Kitchen' },
  storekeeper: { ar: 'أمين مخزن', en: 'Storekeeper' },
  accountant: { ar: 'محاسب', en: 'Accountant' },
  customer: { ar: 'عميل', en: 'Customer' },
};

export const PERMS = {
  owner: ['*'],
  manager: [
    'pos.use', 'orders.view', 'orders.manage', 'orders.void', 'orders.refund', 'tables.manage', 'kds.use',
    'menu.manage', 'stock.view', 'stock.manage', 'transfers.manage', 'counts.manage',
    'purchases.view', 'purchases.manage', 'suppliers.view', 'suppliers.manage',
    'customers.view', 'customers.manage', 'expenses.view', 'expenses.manage',
    'shifts.view', 'shifts.manage', 'reports.view', 'reports.daily', 'library.view', 'diagram.view', 'audit.view',
    'users.manage',
  ],
  cashier: [
    'pos.use', 'orders.view', 'orders.manage', 'tables.manage', 'customers.view', 'customers.manage',
    'shifts.view', 'shifts.manage', 'expenses.manage', 'reports.daily', 'menu.manage', 'library.view', 'diagram.view',
  ],
  waiter: ['pos.use', 'orders.view', 'tables.manage', 'menu.manage', 'library.view', 'diagram.view'],
  kitchen: ['kds.use', 'diagram.view'],
  storekeeper: [
    'stock.view', 'stock.manage', 'transfers.manage', 'counts.manage',
    'purchases.view', 'purchases.manage', 'suppliers.view', 'suppliers.manage', 'library.view', 'diagram.view',
  ],
  accountant: [
    'orders.view', 'reports.view', 'reports.daily', 'expenses.view', 'expenses.manage',
    'purchases.view', 'suppliers.view', 'suppliers.manage', 'customers.view', 'customers.manage',
    'stock.view', 'shifts.view', 'library.view', 'diagram.view', 'audit.view',
  ],
  customer: ['portal.use'],
};

export function can(role, perm) {
  const list = PERMS[role] || [];
  if (list.includes('*')) return true;
  if (list.includes(perm)) return true;
  const [group] = perm.split('.');
  return list.includes(`${group}.*`);
}

export function canAny(role, perms) {
  return perms.some((p) => can(role, p));
}

const MAX_FAILS = 8;
const LOCK_MINUTES = 15;

export function createUser(db, { tenantId, branchId = null, customerId = null, name, email, phone = '', password, role }) {
  if (!ROLES[role]) throw new Error(`unknown role: ${role}`);
  if (!email || !password) throw new Error('email and password are required');
  const exists = db.get('SELECT id FROM users WHERE email = ?', String(email).toLowerCase());
  if (exists) throw new Error('email already in use');
  const r = db.run(
    `INSERT INTO users (tenant_id, branch_id, customer_id, name, email, phone, password_hash, role, created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    tenantId, branchId, customerId, name, String(email).toLowerCase(), phone, hashPassword(password), role, now(),
  );
  return Number(r.lastInsertRowid);
}

export function login(db, { email, password, ip = '' }) {
  const user = db.get('SELECT * FROM users WHERE email = ?', String(email || '').toLowerCase());
  if (!user || !user.active) return { ok: false, error: 'invalid' };
  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    return { ok: false, error: 'locked', until: user.locked_until };
  }
  if (!verifyPassword(password, user.password_hash)) {
    const fails = user.failed_logins + 1;
    const lockedUntil = fails >= MAX_FAILS ? new Date(Date.now() + LOCK_MINUTES * 60000).toISOString() : null;
    db.run('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?', fails, lockedUntil, user.id);
    audit(db, { tenantId: user.tenant_id, userId: user.id, action: 'login.failed', entity: 'user', entityId: user.id });
    return { ok: false, error: lockedUntil ? 'locked' : 'invalid' };
  }
  db.run('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?', user.id);
  const sid = crypto.randomBytes(24).toString('hex');
  const csrf = crypto.randomBytes(24).toString('hex');
  const created = now();
  const expires = new Date(Date.now() + 30 * 86400000).toISOString();
  db.run('INSERT INTO sessions (id, user_id, csrf, created_at, expires_at, ip) VALUES (?,?,?,?,?,?)', sid, user.id, csrf, created, expires, ip);
  audit(db, { tenantId: user.tenant_id, userId: user.id, action: 'login', entity: 'user', entityId: user.id }, created);
  return { ok: true, session: { id: sid, csrf, expires_at: expires }, user };
}

// Used by the screen lock: reopen a locked session with the user's own password.
export function verifyPasswordFor(db, userId, password) {
  const user = db.get('SELECT * FROM users WHERE id = ?', userId);
  if (!user || !user.active) return false;
  return verifyPassword(password || '', user.password_hash);
}

export function logout(db, sid) {
  if (sid) db.run('DELETE FROM sessions WHERE id = ?', sid);
}

export function sessionUser(db, sid) {
  if (!sid) return null;
  const row = db.get(
    `SELECT s.id AS sid, s.csrf, s.expires_at, s.last_seen, s.locked, u.*
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = ?`,
    sid,
  );
  if (!row) return null;
  if (new Date(row.expires_at) < new Date()) {
    db.run('DELETE FROM sessions WHERE id = ?', sid);
    return null;
  }
  if (!row.active) return null;
  return row;
}

export function csrfOk(user, token) {
  return Boolean(user && token && safeEqual(user.csrf, token));
}

export function changePassword(db, userId, newPassword) {
  db.run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(newPassword), userId);
  db.run('DELETE FROM sessions WHERE user_id = ?', userId);
}

export function setRole(db, userId, role) {
  if (!ROLES[role]) throw new Error('unknown role');
  db.run('UPDATE users SET role = ? WHERE id = ?', role, userId);
}

export function ensureCsrfCookie() {
  return uid('');
}

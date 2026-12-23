import crypto from 'node:crypto';

export const DEFAULT_TZ = 'Africa/Cairo';

export function now() {
  return new Date().toISOString();
}

const fmtCache = new Map();
function dtf(tz, opts) {
  const key = tz + JSON.stringify(opts);
  if (!fmtCache.has(key)) fmtCache.set(key, new Intl.DateTimeFormat('en-CA', { timeZone: tz, ...opts }));
  return fmtCache.get(key);
}

/** Local calendar date (YYYY-MM-DD) for an instant in a timezone. */
export function localDate(iso, tz = DEFAULT_TZ) {
  const d = iso ? new Date(iso) : new Date();
  const parts = dtf(tz, { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function localHour(iso, tz = DEFAULT_TZ) {
  const d = iso ? new Date(iso) : new Date();
  const parts = dtf(tz, { hour: '2-digit', hour12: false }).formatToParts(d);
  return Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
}

// A date string is only usable if it is a real calendar day: 2026-02-30 passes
// the shape test but not this one, and addDays() would then produce Invalid Date.
export function isDate(value) {
  const str = String(value || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const d = new Date(`${str}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return false;
  return d.toISOString().slice(0, 10) === str;
}

export function addDays(dateStr, days) {
  const d = new Date(dateStr + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function fmtDate(iso, tz = DEFAULT_TZ) {
  if (!iso) return '';
  return dtf(tz, { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

export function fmtDateTime(iso, tz = DEFAULT_TZ) {
  if (!iso) return '';
  const text = dtf(tz, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
  // A date and a time in one cell are two number runs around a comma; inside a
  // right-to-left table the browser reorders them into nonsense. Isolate the
  // whole thing so it always reads left to right.
  return `\u2066${text}\u2069`;
}

/**
 * An error a person will read. It carries both languages so the error handler
 * can show the one that matches the interface, and keeps the Arabic as
 * `message` for the log.
 */
export function userError(ar, en) {
  const err = new Error(ar);
  err.ar = ar;
  err.en = en;
  err.userFacing = true;
  return err;
}

/** The text of a caught error, in the interface language. */
export function errorText(err, lang) {
  if (err && err.userFacing) return lang === 'en' ? err.en : err.ar;
  return err?.message || String(err);
}

/** A message that follows the interface language: flash('عربي', 'English'). */
export function flash(ar, en) {
  return { ar, en };
}

/** Money: stored as integer piastres (1 EGP = 100). */
export function money(cents, currency = 'EGP') {
  const n = Number(cents || 0) / 100;
  const s = n.toLocaleString('en-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${s}`;
}

export function moneyC(cents) {
  // i18n-exempt: the currency mark printed after an amount
  return `${money(cents)} ${'ج.م'}`;
}

export function parseMoney(input) {
  if (input === null || input === undefined || input === '') return 0;
  const cleaned = String(input).replace(/[^\d.,-]/g, '').replace(/,/g, '');
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

export function parseQty(input) {
  const n = Number(String(input ?? '').replace(/,/g, ''));
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 1000) / 1000;
}

export function qty(n) {
  const v = Math.round(Number(n || 0) * 1000) / 1000;
  return String(v);
}

export function esc(v) {
  return String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function uid(prefix = '') {
  return prefix + crypto.randomBytes(12).toString('hex');
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password, stored) {
  try {
    const [scheme, salt, hash] = String(stored).split('$');
    if (scheme !== 'scrypt' || !salt || !hash) return false;
    const candidate = crypto.scryptSync(String(password), salt, 64);
    const expected = Buffer.from(hash, 'hex');
    if (candidate.length !== expected.length) return false;
    return crypto.timingSafeEqual(candidate, expected);
  } catch {
    return false;
  }
}

export function safeEqual(a, b) {
  const ab = Buffer.from(String(a ?? ''));
  const bb = Buffer.from(String(b ?? ''));
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

export function csvEscape(v) {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export function toCsv(rows, columns) {
  const head = columns.map((c) => csvEscape(c.label)).join(',');
  const body = rows.map((r) => columns.map((c) => csvEscape(typeof c.get === 'function' ? c.get(r) : r[c.key])).join(',')).join('\n');
  return '\ufeff' + head + '\n' + body + '\n';
}

export function pct(part, whole) {
  if (!whole) return 0;
  return Math.round((part / whole) * 1000) / 10;
}

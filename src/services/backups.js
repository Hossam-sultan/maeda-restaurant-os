// The database is the restaurant: sales, stock, staff, everything. One copy a
// day beside it costs nothing and is the difference between a bad afternoon and
// a closed restaurant. VACUUM INTO writes a consistent copy while the till is
// still working, so no one has to stop trading to back up.
import fs from 'node:fs';
import path from 'node:path';
import { localDate } from '../util.js';

const NAME = /^maeda-(\d{4}-\d{2}-\d{2})\.db$/;

export function backupDirFor(dbFile) {
  if (!dbFile || dbFile === ':memory:') return null;
  return path.join(path.dirname(path.resolve(dbFile)), 'backups');
}

export function listBackups(dir) {
  if (!dir || !fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .map((name) => {
      const m = name.match(NAME);
      if (!m) return null;
      const full = path.join(dir, name);
      const stat = fs.statSync(full);
      return { name, path: full, date: m[1], size: stat.size, mtime: stat.mtime.toISOString() };
    })
    .filter(Boolean)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

export function lastBackup(dir) {
  return listBackups(dir)[0] || null;
}

/**
 * How old the newest backup is, counted in days from the date in its name, and
 * whether that is too old to trust. A copy from today or yesterday is fine; two
 * days without one means the till has been running unwatched.
 */
export function backupHealth(dir, { today = null, timezone = 'Africa/Cairo', maxAgeDays = 2 } = {}) {
  const last = lastBackup(dir);
  if (!last) return { last: null, ageDays: null, stale: true };
  const day = today || localDate(new Date().toISOString(), timezone);
  const ageDays = Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${last.date}T00:00:00Z`)) / 86400000);
  return { last, ageDays, stale: ageDays >= maxAgeDays };
}

/**
 * Write today's copy if it is not there yet. Safe to call on every start: a
 * second call the same day does nothing.
 */
export function dailyBackup(db, { dbFile, timezone = 'Africa/Cairo', keep = 14, now = Date.now(), dir = null } = {}) {
  const target = dir || backupDirFor(dbFile);
  if (!target) return { skipped: 'in-memory' };
  const stamp = localDate(new Date(now).toISOString(), timezone);
  const file = path.join(target, `maeda-${stamp}.db`);
  if (fs.existsSync(file)) return { skipped: 'already-today', path: file, date: stamp };
  fs.mkdirSync(target, { recursive: true });
  const escaped = file.replaceAll("'", "''");
  db.exec(`VACUUM INTO '${escaped}'`);
  const size = fs.statSync(file).size;
  const all = listBackups(target);
  const pruned = [];
  for (const old of all.slice(keep)) {
    try { fs.rmSync(old.path); pruned.push(old.name); } catch { /* leave it */ }
  }
  return { path: file, date: stamp, size, pruned };
}

/**
 * Is the database we opened the one we think it is? A file that exists but
 * holds no restaurant is not an empty installation, it is a problem.
 */
export function inspectDatabase(db, dbFile) {
  let integrity = 'unknown';
  try {
    const rows = db.all('PRAGMA integrity_check');
    integrity = rows?.[0]?.integrity_check || 'unknown';
  } catch (e) {
    integrity = `failed: ${e.message}`;
  }
  const tenants = db.get('SELECT COUNT(*) AS n FROM tenants')?.n ?? 0;
  const users = db.get('SELECT COUNT(*) AS n FROM users')?.n ?? 0;
  let fileSize = 0;
  if (dbFile && dbFile !== ':memory:' && fs.existsSync(dbFile)) fileSize = fs.statSync(dbFile).size;
  const healthy = integrity === 'ok';
  return {
    integrity,
    healthy,
    tenants,
    users,
    fileSize,
    empty: tenants === 0 && users === 0,
    // A file with bytes in it but no restaurant means it was replaced or lost.
    suspicious: fileSize > 0 && tenants === 0 && users === 0,
  };
}

import fs from 'node:fs';
import path from 'node:path';
import * as sqlite from 'node:sqlite';

// `Database` is the current name; `DatabaseSync` is the older alias (deprecated in
// newer Node). Use whichever this Node ships so the app runs on 22 through 26.
const DatabaseSync = sqlite.Database || sqlite.DatabaseSync;
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function openDb(file = process.env.MAEDA_DB || path.join(__dirname, '..', 'data', 'maeda.db')) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON');
  if (file !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA busy_timeout = 5000');
  }
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  db.exec(schema);
  // additive migrations for databases created before a column existed
  const migrations = [
    ['sales', 'guests', 'ALTER TABLE sales ADD COLUMN guests INTEGER NOT NULL DEFAULT 0'],
    ['sales', 'tip_cents', 'ALTER TABLE sales ADD COLUMN tip_cents INTEGER NOT NULL DEFAULT 0'],
    ['sale_lines', 'discount_cents', 'ALTER TABLE sale_lines ADD COLUMN discount_cents INTEGER NOT NULL DEFAULT 0'],
    ['sale_lines', 'served_at', 'ALTER TABLE sale_lines ADD COLUMN served_at TEXT'],
    ['sale_line_addons', 'option_item_id', 'ALTER TABLE sale_line_addons ADD COLUMN option_item_id INTEGER'],
    ['customers', 'points', 'ALTER TABLE customers ADD COLUMN points INTEGER NOT NULL DEFAULT 0'],
    ['customers', 'tax_number', "ALTER TABLE customers ADD COLUMN tax_number TEXT NOT NULL DEFAULT ''"],
    ['sales', 'points_earned', 'ALTER TABLE sales ADD COLUMN points_earned INTEGER NOT NULL DEFAULT 0'],
    ['sales', 'points_redeemed', 'ALTER TABLE sales ADD COLUMN points_redeemed INTEGER NOT NULL DEFAULT 0'],
    ['staff_clock', 'work_date', "ALTER TABLE staff_clock ADD COLUMN work_date TEXT NOT NULL DEFAULT ''"],
    ['sale_lines', 'seat', 'ALTER TABLE sale_lines ADD COLUMN seat INTEGER NOT NULL DEFAULT 1'],
    ['menu_items', 'variant_of', 'ALTER TABLE menu_items ADD COLUMN variant_of INTEGER'],
    ['menu_items', 'variant_label', "ALTER TABLE menu_items ADD COLUMN variant_label TEXT NOT NULL DEFAULT ''"],
    ['sessions', 'last_seen', "ALTER TABLE sessions ADD COLUMN last_seen TEXT NOT NULL DEFAULT ''"],
    ['sessions', 'locked', 'ALTER TABLE sessions ADD COLUMN locked INTEGER NOT NULL DEFAULT 0'],
    ['menu_option_groups', 'option_item_id', 'ALTER TABLE menu_option_groups ADD COLUMN option_item_id INTEGER'],
    ['users', 'hourly_rate_cents', 'ALTER TABLE users ADD COLUMN hourly_rate_cents INTEGER NOT NULL DEFAULT 0'],
    ['stock_count_lines', 'unit_cost_cents', 'ALTER TABLE stock_count_lines ADD COLUMN unit_cost_cents INTEGER NOT NULL DEFAULT 0'],
    ['tenants', 'idle_lock_minutes', 'ALTER TABLE tenants ADD COLUMN idle_lock_minutes INTEGER NOT NULL DEFAULT 15'],
  ];
  for (const [table, column, sql] of migrations) {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all();
    if (!cols.some((c) => c.name === column)) db.exec(sql);
  }
  db.exec(`CREATE TABLE IF NOT EXISTS gift_cards (
    id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, code TEXT NOT NULL UNIQUE,
    initial_cents INTEGER NOT NULL, balance_cents INTEGER NOT NULL, customer_id INTEGER,
    note TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, issued_at TEXT NOT NULL, expires_at TEXT)`);
  db.exec(`CREATE TABLE IF NOT EXISTS menu_option_groups (
    id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, menu_item_id INTEGER NOT NULL,
    name TEXT NOT NULL, name_en TEXT NOT NULL DEFAULT '', required INTEGER NOT NULL DEFAULT 0,
    min_select INTEGER NOT NULL DEFAULT 0, max_select INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0)`);
  db.exec(`CREATE TABLE IF NOT EXISTS menu_option_items (
    id INTEGER PRIMARY KEY, group_id INTEGER NOT NULL, name TEXT NOT NULL, name_en TEXT NOT NULL DEFAULT '',
    price_cents INTEGER NOT NULL DEFAULT 0, stock_item_id INTEGER, qty REAL NOT NULL DEFAULT 0,
    sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1)`);
  db.exec(`CREATE TABLE IF NOT EXISTS supplier_prices (
    id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, supplier_id INTEGER, stock_item_id INTEGER NOT NULL,
    purchase_id INTEGER, unit_cost_cents INTEGER NOT NULL, purchased_at TEXT NOT NULL)`);
  db.exec(`CREATE TABLE IF NOT EXISTS targets (
    id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, branch_id INTEGER NOT NULL,
    month TEXT NOT NULL, sales_cents INTEGER NOT NULL DEFAULT 0,
    food_cost_pct REAL NOT NULL DEFAULT 0, labour_pct REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL, UNIQUE (tenant_id, branch_id, month))`);
  db.exec(`CREATE TABLE IF NOT EXISTS user_rates (
    id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, user_id INTEGER NOT NULL,
    effective_from TEXT NOT NULL, rate_cents INTEGER NOT NULL, created_at TEXT NOT NULL,
    UNIQUE (user_id, effective_from))`);
  db.exec(`CREATE TABLE IF NOT EXISTS reservations (
    id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, branch_id INTEGER NOT NULL,
    name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', party_size INTEGER NOT NULL DEFAULT 2,
    date TEXT NOT NULL, time TEXT NOT NULL, table_id INTEGER, status TEXT NOT NULL DEFAULT 'booked',
    note TEXT NOT NULL DEFAULT '', sale_id INTEGER, created_at TEXT NOT NULL, created_by INTEGER)`);
  db.exec(`CREATE TABLE IF NOT EXISTS waitlist (
    id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, branch_id INTEGER NOT NULL,
    name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', party_size INTEGER NOT NULL DEFAULT 2,
    quoted_minutes INTEGER NOT NULL DEFAULT 20, status TEXT NOT NULL DEFAULT 'waiting',
    note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, seated_at TEXT, created_by INTEGER)`);
  db.exec(`CREATE TABLE IF NOT EXISTS rota_shifts (
    id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL, branch_id INTEGER, user_id INTEGER NOT NULL,
    work_date TEXT NOT NULL, start_time TEXT NOT NULL, end_time TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL)`);
  db.exec(`CREATE TABLE IF NOT EXISTS staff_clock (
    id INTEGER PRIMARY KEY,
    tenant_id INTEGER NOT NULL,
    branch_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    clock_in TEXT NOT NULL,
    clock_out TEXT,
    work_date TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT ''
  )`);
  const cache = new Map();
  let depth = 0;
  const stmt = (sql) => {
    let s = cache.get(sql);
    if (!s) {
      s = db.prepare(sql);
      cache.set(sql, s);
    }
    return s;
  };
  const api = {
    raw: db,
    file,
    get: (sql, ...p) => stmt(sql).get(...p),
    all: (sql, ...p) => stmt(sql).all(...p),
    run: (sql, ...p) => stmt(sql).run(...p),
    exec: (sql) => db.exec(sql),
    tx(fn) {
      // re-entrant: a nested tx uses a savepoint so services can compose safely
      depth += 1;
      const name = `sp${depth}`;
      db.exec(depth === 1 ? 'BEGIN' : `SAVEPOINT ${name}`);
      try {
        const out = fn();
        db.exec(depth === 1 ? 'COMMIT' : `RELEASE ${name}`);
        depth -= 1;
        return out;
      } catch (err) {
        try { db.exec(depth === 1 ? 'ROLLBACK' : `ROLLBACK TO ${name}`); } catch { /* ignore */ }
        depth -= 1;
        throw err;
      }
    },
    close() {
      cache.clear();
      db.close();
    },
  };
  return api;
}

export function nextNumber(db, tenantId, name, prefix, pad = 5) {
  db.run(
    `INSERT INTO counters (tenant_id, name, value) VALUES (?, ?, 1)
     ON CONFLICT (tenant_id, name) DO UPDATE SET value = value + 1`,
    tenantId,
    name,
  );
  const row = db.get('SELECT value FROM counters WHERE tenant_id = ? AND name = ?', tenantId, name);
  return `${prefix}${String(row.value).padStart(pad, '0')}`;
}

export function audit(db, { tenantId, userId, action, entity = '', entityId = null, detail = '' }, ts = new Date().toISOString()) {
  db.run(
    'INSERT INTO audit_log (tenant_id, user_id, action, entity, entity_id, detail, created_at) VALUES (?,?,?,?,?,?,?)',
    tenantId, userId ?? null, action, entity, entityId ?? null, detail, ts,
  );
}

export function tenantSettings(db, tenantId) {
  return db.get('SELECT * FROM tenants WHERE id = ?', tenantId);
}

export function branchWarehouse(db, tenantId, branchId, kind = 'kitchen') {
  let wh = db.get(
    'SELECT * FROM warehouses WHERE tenant_id = ? AND branch_id = ? AND kind = ? ORDER BY id LIMIT 1',
    tenantId, branchId, kind,
  );
  if (!wh) {
    wh = db.get('SELECT * FROM warehouses WHERE tenant_id = ? AND branch_id = ? ORDER BY id LIMIT 1', tenantId, branchId);
  }
  return wh;
}

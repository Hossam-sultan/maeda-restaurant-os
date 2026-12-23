import { LIBRARY_CORE } from './library-core.js';
import { LIBRARY_EXTRA } from './library-extra.js';

export const LIBRARY = [...LIBRARY_CORE, ...LIBRARY_EXTRA];

export function findEntry(id) {
  return LIBRARY.find((e) => e.id === id) || null;
}

export function searchLibrary(query = '') {
  const q = String(query).trim().toLowerCase();
  if (!q) return LIBRARY;
  return LIBRARY.filter((e) =>
    [e.id, e.title_ar, e.title_en, e.answers.ar, e.answers.en, e.description.ar, e.description.en]
      .join(' ').toLowerCase().includes(q));
}

function safeParams(entry, params = {}) {
  const out = {};
  for (const p of entry.params || []) {
    const raw = params[p.name];
    if (raw === undefined || raw === '') out[p.name] = p.default ?? '';
    else out[p.name] = p.type === 'number' ? Number(raw) : String(raw);
  }
  return out;
}

/** Runs a library entry. Only the fixed SELECT statements in this library can run. */
export function runEntry(db, entry, params = {}) {
  const sql = entry.sql.trim();
  if (!/^(select|with)\b/i.test(sql)) throw new Error('only read-only statements are allowed');
  if (sql.replace(/;\s*$/, '').includes(';')) throw new Error('only a single statement is allowed');
  const values = safeParams(entry, params);
  const stmt = db.raw.prepare(sql);
  const rows = stmt.all(values);
  const columns = rows.length ? Object.keys(rows[0]) : (stmt.columns?.() ?? []).map((c) => c.name);
  const limited = rows.slice(0, 500);
  return { columns, rows: limited.map((r) => columns.map((c) => (r[c] === null || r[c] === undefined ? '' : r[c]))), truncated: rows.length > 500 };
}

export function entryCsv(entry, result) {
  const esc = (v) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return '\ufeff' + [result.columns.map(esc).join(','), ...result.rows.map((r) => r.map(esc).join(','))].join('\n') + '\n';
}

// CSV import for the two lists a restaurant arrives with: the menu and the
// stock items. A preview runs first and reports every problem by line number;
// nothing is written until the owner confirms.
import { now } from '../util.js';
import { audit } from '../db.js';

// A small CSV reader: quoted fields, doubled quotes, CRLF, and a header row we
// detect by looking for a known column name in the first line.
export function parseCsv(text) {
  const rows = [];
  let field = '';
  let row = [];
  let quoted = false;
  const src = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 1; } else { quoted = false; }
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else field += ch;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}

const MENU_HEADERS = ['name', 'price', 'category', 'name_en', 'station'];
const STOCK_HEADERS = ['name', 'unit', 'cost', 'reorder', 'qty'];

function looksLikeHeader(row, known) {
  const first = row.map((c) => String(c).trim().toLowerCase());
  return known.some((h) => first.includes(h));
}

function number(value) {
  const cleaned = String(value ?? '').replace(/[^\d.,-]/g, '').replace(/,/g, '');
  if (!/[\d]/.test(cleaned)) return null; // "abc" is not zero, it is a mistake
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function menuRow(cells) {
  const [name, price, category, nameEn, station] = cells.map((c) => String(c ?? '').trim());
  const priceNum = number(price);
  return {
    name, name_en: nameEn || '', category: category || 'عام', station: station || 'kitchen',
    price_cents: priceNum === null ? null : Math.round(priceNum * 100),
  };
}

function stockRow(cells) {
  const [name, unit, cost, reorder, qty] = cells.map((c) => String(c ?? '').trim());
  const costNum = number(cost);
  const reorderNum = number(reorder);
  const qtyNum = number(qty);
  return {
    name, unit: unit || 'pc',
    cost_cents: costNum === null ? 0 : Math.round(costNum * 100),
    reorder_level: reorderNum === null ? 0 : reorderNum,
    qty: qtyNum === null ? 0 : qtyNum,
  };
}

export function preview(db, tenantId, kind, text) {
  const rows = parseCsv(text);
  const headers = kind === 'menu' ? MENU_HEADERS : STOCK_HEADERS;
  const hasHeader = rows.length > 0 && looksLikeHeader(rows[0], headers);
  const body = hasHeader ? rows.slice(1) : rows;
  const parsed = [];
  const errors = [];
  body.forEach((cells, index) => {
    const line = index + (hasHeader ? 2 : 1);
    const item = kind === 'menu' ? menuRow(cells) : stockRow(cells);
    if (!item.name) { errors.push({ line, message: 'No name in the first column' }); return; }
    if (kind === 'menu' && (item.price_cents === null || item.price_cents < 0)) {
      errors.push({ line, message: `Price is not a number: "${cells[1] ?? ''}"` });
      return;
    }
    const duplicate = db.get(
      kind === 'menu'
        ? 'SELECT id FROM menu_items WHERE tenant_id = ? AND name = ? AND variant_of IS NULL'
        : 'SELECT id FROM stock_items WHERE tenant_id = ? AND name = ?',
      tenantId, item.name,
    );
    parsed.push({ line, ...item, exists: Boolean(duplicate) });
  });
  return { kind, hasHeader, parsed, errors, total: body.length };
}

export function commit(db, { tenant, branchId, kind, text, updateExisting = false, userId = null }) {
  const result = preview(db, tenant.id, kind, text);
  if (result.errors.length) throw new Error(`Fix ${result.errors.length} line(s) before importing`);
  const ts = now();
  return db.tx(() => {
    let created = 0;
    let updated = 0;
    let skipped = 0;
    for (const item of result.parsed) {
      if (kind === 'menu') {
        let categoryId = db.get('SELECT id FROM categories WHERE tenant_id = ? AND name = ?', tenant.id, item.category)?.id;
        if (!categoryId) {
          categoryId = Number(db.run('INSERT INTO categories (tenant_id, name, name_en, sort) VALUES (?,?,?,?)',
            tenant.id, item.category, '', 99).lastInsertRowid);
        }
        const existing = db.get('SELECT id FROM menu_items WHERE tenant_id = ? AND name = ? AND variant_of IS NULL', tenant.id, item.name);
        if (existing) {
          if (updateExisting) {
            db.run('UPDATE menu_items SET price_cents = ?, name_en = ?, category_id = ?, station = ? WHERE id = ?',
              item.price_cents, item.name_en, categoryId, item.station, existing.id);
            updated += 1;
          } else skipped += 1;
        } else {
          db.run('INSERT INTO menu_items (tenant_id, category_id, name, name_en, price_cents, station, prep_minutes, active, created_at) VALUES (?,?,?,?,?,?,?,1,?)',
            tenant.id, categoryId, item.name, item.name_en, item.price_cents, item.station, 10, ts);
          created += 1;
        }
      } else {
        const existing = db.get('SELECT id FROM stock_items WHERE tenant_id = ? AND name = ?', tenant.id, item.name);
        let stockItemId = existing?.id;
        if (stockItemId) {
          if (updateExisting) {
            db.run('UPDATE stock_items SET unit = ?, cost_cents = ?, reorder_level = ? WHERE id = ?',
              item.unit, item.cost_cents, item.reorder_level, stockItemId);
            updated += 1;
          } else skipped += 1;
        } else {
          stockItemId = Number(db.run(
            'INSERT INTO stock_items (tenant_id, name, unit, cost_cents, reorder_level, active, created_at) VALUES (?,?,?,?,?,1,?)',
            tenant.id, item.name, item.unit, item.cost_cents, item.reorder_level, ts,
          ).lastInsertRowid);
          created += 1;
        }
        if (item.qty && stockItemId) {
          const warehouse = db.get('SELECT id FROM warehouses WHERE tenant_id = ? AND branch_id = ? ORDER BY id LIMIT 1', tenant.id, branchId);
          if (warehouse) {
            const level = db.get('SELECT * FROM stock_levels WHERE warehouse_id = ? AND stock_item_id = ?', warehouse.id, stockItemId);
            if (level) db.run('UPDATE stock_levels SET qty = qty + ? WHERE id = ?', item.qty, level.id);
            else db.run('INSERT INTO stock_levels (warehouse_id, stock_item_id, qty) VALUES (?,?,?)', warehouse.id, stockItemId, item.qty);
          }
        }
      }
    }
    audit(db, {
      tenantId: tenant.id, userId, action: `import.${kind}`, entity: kind, entityId: 0,
      detail: `created ${created}, updated ${updated}, skipped ${skipped}`,
    });
    return { created, updated, skipped, errors: [] };
  });
}

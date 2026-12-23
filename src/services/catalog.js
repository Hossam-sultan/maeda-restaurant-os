import { now, parseQty, parseMoney, userError } from '../util.js';
import { audit } from '../db.js';

export function listCategories(db, tenantId, activeOnly = false) {
  return db.all(
    `SELECT * FROM categories WHERE tenant_id = ? ${activeOnly ? 'AND active = 1' : ''} ORDER BY sort, id`,
    tenantId,
  );
}

export function saveCategory(db, tenantId, data) {
  if (data.id) {
    db.run('UPDATE categories SET name = ?, name_en = ?, sort = ?, active = ? WHERE id = ? AND tenant_id = ?',
      data.name, data.name_en || '', Number(data.sort || 0), data.active === false || data.active === '0' ? 0 : 1, data.id, tenantId);
    return Number(data.id);
  }
  const r = db.run('INSERT INTO categories (tenant_id, name, name_en, sort, active) VALUES (?,?,?,?,1)',
    tenantId, data.name, data.name_en || '', Number(data.sort || 0));
  return Number(r.lastInsertRowid);
}

export function listMenu(db, tenantId, { activeOnly = true, categoryId = null } = {}) {
  const params = [tenantId];
  let where = 'm.tenant_id = ?';
  if (activeOnly) where += ' AND m.active = 1 AND m.variant_of IS NULL';
  if (categoryId) { where += ' AND m.category_id = ?'; params.push(categoryId); }
  return db.all(
    `SELECT m.*, c.name AS category_name, c.name_en AS category_name_en,
            COALESCE((SELECT SUM(r.qty * s.cost_cents) FROM recipe_lines r JOIN stock_items s ON s.id = r.stock_item_id WHERE r.menu_item_id = m.id), 0) AS recipe_cost_cents,
            (SELECT COUNT(*) FROM recipe_lines r WHERE r.menu_item_id = m.id) AS recipe_lines
       FROM menu_items m LEFT JOIN categories c ON c.id = m.category_id
      WHERE ${where}
      ORDER BY c.sort, c.id, m.name`,
    ...params,
  );
}

export function menuItem(db, tenantId, id) {
  return db.get(
    `SELECT m.*, COALESCE((SELECT SUM(r.qty * s.cost_cents) FROM recipe_lines r JOIN stock_items s ON s.id = r.stock_item_id WHERE r.menu_item_id = m.id),0) AS recipe_cost_cents
       FROM menu_items m WHERE m.id = ? AND m.tenant_id = ?`,
    id, tenantId,
  );
}

export function saveMenuItem(db, tenantId, data) {
  const fields = {
    name: data.name,
    name_en: data.name_en || '',
    category_id: data.category_id ? Number(data.category_id) : null,
    sku: data.sku || '',
    price_cents: data.price_cents !== undefined ? Number(data.price_cents) : parseMoney(data.price),
    station: data.station || 'kitchen',
    taxable: data.taxable === '0' || data.taxable === false ? 0 : 1,
    prep_minutes: Number(data.prep_minutes || 10),
    active: data.active === '0' || data.active === false ? 0 : 1,
  };
  if (data.id) {
    db.run(
      `UPDATE menu_items SET name=?, name_en=?, category_id=?, sku=?, price_cents=?, station=?, taxable=?, prep_minutes=?, active=?
        WHERE id = ? AND tenant_id = ?`,
      fields.name, fields.name_en, fields.category_id, fields.sku, fields.price_cents, fields.station,
      fields.taxable, fields.prep_minutes, fields.active, data.id, tenantId,
    );
    audit(db, { tenantId, userId: data.userId ?? null, action: 'menu.update', entity: 'menu_item', entityId: Number(data.id) });
    return Number(data.id);
  }
  const r = db.run(
    `INSERT INTO menu_items (tenant_id, category_id, sku, name, name_en, price_cents, station, taxable, prep_minutes, active, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    tenantId, fields.category_id, fields.sku, fields.name, fields.name_en, fields.price_cents, fields.station,
    fields.taxable, fields.prep_minutes, fields.active, now(),
  );
  const id = Number(r.lastInsertRowid);
  audit(db, { tenantId, userId: data.userId ?? null, action: 'menu.create', entity: 'menu_item', entityId: id });
  return id;
}

export function recipeOf(db, menuItemId) {
  return db.all(
    `SELECT r.*, s.name AS item_name, s.unit, s.cost_cents
       FROM recipe_lines r JOIN stock_items s ON s.id = r.stock_item_id
      WHERE r.menu_item_id = ? ORDER BY r.id`,
    menuItemId,
  );
}

export function setRecipe(db, tenantId, menuItemId, lines) {
  const item = db.get('SELECT * FROM menu_items WHERE id = ? AND tenant_id = ?', menuItemId, tenantId);
  if (!item) throw new Error('menu item not found');
  return db.tx(() => {
    db.run('DELETE FROM recipe_lines WHERE menu_item_id = ?', menuItemId);
    for (const l of lines) {
      const q = parseQty(l.qty);
      if (!l.stockItemId || q <= 0) continue;
      const stock = db.get('SELECT id FROM stock_items WHERE id = ? AND tenant_id = ?', l.stockItemId, tenantId);
      if (!stock) continue;
      db.run('INSERT INTO recipe_lines (menu_item_id, stock_item_id, qty) VALUES (?,?,?)', menuItemId, l.stockItemId, q);
    }
    audit(db, { tenantId, userId: null, action: 'menu.recipe', entity: 'menu_item', entityId: menuItemId });
    return true;
  });
}

export function itemCostCents(db, menuItemId) {
  const row = db.get(
    'SELECT COALESCE(SUM(r.qty * s.cost_cents),0) AS c FROM recipe_lines r JOIN stock_items s ON s.id = r.stock_item_id WHERE r.menu_item_id = ?',
    menuItemId,
  );
  return Math.round(row?.c ?? 0);
}

export function listAddons(db, tenantId, activeOnly = true) {
  return db.all(
    `SELECT a.*, s.name AS stock_item_name FROM addons a LEFT JOIN stock_items s ON s.id = a.stock_item_id
      WHERE a.tenant_id = ? ${activeOnly ? 'AND a.active = 1' : ''} ORDER BY a.id`,
    tenantId,
  );
}

export function saveAddon(db, tenantId, data) {
  const price = data.price_cents !== undefined ? Number(data.price_cents) : parseMoney(data.price);
  if (data.id) {
    db.run('UPDATE addons SET name=?, name_en=?, price_cents=?, stock_item_id=?, qty=?, active=? WHERE id=? AND tenant_id=?',
      data.name, data.name_en || '', price, data.stock_item_id || null, parseQty(data.qty || 0),
      data.active === '0' ? 0 : 1, data.id, tenantId);
    return Number(data.id);
  }
  const r = db.run('INSERT INTO addons (tenant_id, name, name_en, price_cents, stock_item_id, qty, active) VALUES (?,?,?,?,?,?,1)',
    tenantId, data.name, data.name_en || '', price, data.stock_item_id || null, parseQty(data.qty || 0));
  return Number(r.lastInsertRowid);
}

// Top-level groups belong to the menu item. A group can also hang off an option
// item (option_item_id set): that is a nested modifier, e.g. choosing "cheese"
// then having to pick which cheese.
export function optionGroups(db, menuItemId) {
  const all = db.all('SELECT * FROM menu_option_groups WHERE menu_item_id = ? ORDER BY sort, id', menuItemId);
  const items = db.all(
    `SELECT o.* FROM menu_option_items o JOIN menu_option_groups g ON g.id = o.group_id
      WHERE g.menu_item_id = ? AND o.active = 1 ORDER BY o.sort, o.id`, menuItemId,
  );
  const build = (group) => ({
    ...group,
    items: items
      .filter((i) => i.group_id === group.id)
      .map((i) => ({ ...i, children: all.filter((g) => g.option_item_id === i.id).map(build) })),
  });
  return all.filter((g) => !g.option_item_id).map(build);
}

// Every option item on the item, flat, including the nested ones.
function allOptionItems(db, menuItemId) {
  return db.all(
    `SELECT o.* FROM menu_option_items o JOIN menu_option_groups g ON g.id = o.group_id
      WHERE g.menu_item_id = ? AND o.active = 1`, menuItemId,
  );
}

// Bulk price change. Restaurants reprice a whole category at once (supplier
// raised meat by 8%, so the grill section moves with it), and every change is
// written to the audit log with the old and the new price.
export function repriceCategory(db, { tenantId, categoryId, percent, userId = null, roundTo = 100 }) {
  const pct = Number(percent);
  if (!Number.isFinite(pct) || pct === 0 || pct < -90 || pct > 300) throw userError('النسبة لازم تكون بين -٩٠ و ٣٠٠ ومش صفر', 'The percentage has to be between -90 and 300, and not zero');
  const items = db.all(
    'SELECT id, name, price_cents FROM menu_items WHERE tenant_id = ? AND category_id = ? AND active = 1 AND variant_of IS NULL',
    tenantId, Number(categoryId),
  );
  if (!items.length) throw userError('مفيش أصناف في التصنيف ده', 'There are no items in this category');
  const round = Math.max(1, Number(roundTo) || 100);
  const changes = [];
  return db.tx(() => {
    for (const it of items) {
      const raw = it.price_cents * (1 + pct / 100);
      const next = Math.max(round, Math.round(raw / round) * round);
      if (next === it.price_cents) continue;
      db.run('UPDATE menu_items SET price_cents = ? WHERE id = ?', next, it.id);
      changes.push({ id: it.id, name: it.name, from: it.price_cents, to: next });
    }
    audit(db, {
      tenantId, userId, action: 'menu.reprice', entity: 'category', entityId: Number(categoryId),
      detail: `${pct > 0 ? '+' : ''}${pct}% · ${changes.length} items`,
    });
    return changes;
  });
}

// Set exact prices in one pass, for the cases where the owner has a new price list.
export function setPrices(db, { tenantId, prices, userId = null }) {
  const changes = [];
  return db.tx(() => {
    for (const { id, priceCents } of prices) {
      const item = db.get('SELECT id, name, price_cents FROM menu_items WHERE id = ? AND tenant_id = ?', Number(id), tenantId);
      if (!item) continue;
      const next = Math.max(0, Math.round(Number(priceCents) || 0));
      if (next === item.price_cents) continue;
      db.run('UPDATE menu_items SET price_cents = ? WHERE id = ?', next, item.id);
      changes.push({ id: item.id, name: item.name, from: item.price_cents, to: next });
    }
    if (changes.length) {
      audit(db, { tenantId, userId, action: 'menu.prices', entity: 'menu_item', entityId: 0, detail: `${changes.length} items` });
    }
    return changes;
  });
}

export function itemHasOptions(db, menuItemId) {
  return Boolean(db.get('SELECT 1 AS x FROM menu_option_groups WHERE menu_item_id = ? LIMIT 1', menuItemId));
}

export function saveOptionGroup(db, tenantId, menuItemId, data) {
  const item = db.get('SELECT id FROM menu_items WHERE id = ? AND tenant_id = ?', menuItemId, tenantId);
  if (!item) throw new Error('menu item not found');
  const required = data.required === '1' || data.required === true ? 1 : 0;
  const min = required ? Math.max(1, Number(data.min_select) || 1) : Number(data.min_select) || 0;
  const max = Math.max(min || 1, Number(data.max_select) || 1);
  const r = db.run(
    'INSERT INTO menu_option_groups (tenant_id, menu_item_id, option_item_id, name, name_en, required, min_select, max_select, sort) VALUES (?,?,?,?,?,?,?,?,?)',
    tenantId, menuItemId, data.option_item_id ? Number(data.option_item_id) : null,
    data.name, data.name_en || '', required, min, max, Number(data.sort) || 0,
  );
  return Number(r.lastInsertRowid);
}

export function saveOptionItem(db, tenantId, groupId, data) {
  const g = db.get('SELECT g.* FROM menu_option_groups g JOIN menu_items m ON m.id = g.menu_item_id WHERE g.id = ? AND m.tenant_id = ?', groupId, tenantId);
  if (!g) throw new Error('option group not found');
  const r = db.run(
    'INSERT INTO menu_option_items (group_id, name, name_en, price_cents, stock_item_id, qty, sort, active) VALUES (?,?,?,?,?,?,?,1)',
    groupId, data.name, data.name_en || '', Math.round(Number(data.price_cents) || 0),
    data.stock_item_id ? Number(data.stock_item_id) : null, parseQty(data.qty || 0), Number(data.sort) || 0,
  );
  return Number(r.lastInsertRowid);
}

export function deleteOptionGroup(db, tenantId, groupId) {
  const g = db.get('SELECT g.* FROM menu_option_groups g JOIN menu_items m ON m.id = g.menu_item_id WHERE g.id = ? AND m.tenant_id = ?', groupId, tenantId);
  if (!g) throw new Error('option group not found');
  db.run('DELETE FROM menu_option_items WHERE group_id = ?', groupId);
  db.run('DELETE FROM menu_option_groups WHERE id = ?', groupId);
  return true;
}

export function validateOptions(db, menuItemId, chosen = []) {
  const groups = optionGroups(db, menuItemId);
  if (!groups.length) return [];
  const ids = chosen.map((c) => Number(c.optionItemId ?? c)).filter(Boolean);
  const known = new Set(allOptionItems(db, menuItemId).map((i) => i.id));
  const unknown = ids.filter((id) => !known.has(id));
  if (unknown.length) throw new Error('option not on this item');
  const out = [];
  const walk = (list) => {
    for (const g of list) {
      const picked = g.items.filter((i) => ids.includes(i.id));
      if (picked.length < (g.min_select || 0)) throw userError(`اختار ${g.min_select} من "${g.name}"`, `Choose ${g.min_select} from "${g.name}"`);
      if (picked.length > (g.max_select || 1)) throw userError(`أقصى عدد من "${g.name}" هو ${g.max_select}`, `At most ${g.max_select} from "${g.name}"`);
      for (const p of picked) {
        out.push({ optionItemId: p.id, name: p.name, priceCents: p.price_cents, qty: 1 });
        if (p.children?.length) walk(p.children);
      }
      // a nested group whose parent was not chosen must not be answered
      const chosenParents = g.items.filter((i) => i.children?.length && !ids.includes(i.id));
      for (const parent of chosenParents) {
        for (const child of parent.children) {
          if (child.items.some((i) => ids.includes(i.id))) throw userError(`"${child.name}" بيتظبط بعد ما تختار "${parent.name}"`, `"${child.name}" is set after you choose "${parent.name}"`);
        }
      }
    }
  };
  walk(groups);
  return out;
}

export function variantsOf(db, menuItemId) {
  return db.all('SELECT * FROM menu_items WHERE variant_of = ? AND active = 1 ORDER BY price_cents, id', menuItemId);
}

export function hasVariants(db, menuItemId) {
  return Boolean(db.get('SELECT 1 AS x FROM menu_items WHERE variant_of = ? AND active = 1 LIMIT 1', menuItemId));
}

/** Turns an option group into real variant items (own price, own recipe, own stock). */
export function makeVariants(db, tenantId, menuItemId, groupId) {
  const parent = db.get('SELECT * FROM menu_items WHERE id = ? AND tenant_id = ?', menuItemId, tenantId);
  if (!parent) throw new Error('menu item not found');
  const group = db.get('SELECT * FROM menu_option_groups WHERE id = ? AND menu_item_id = ?', groupId, menuItemId);
  if (!group) throw new Error('option group not found');
  const options = db.all('SELECT * FROM menu_option_items WHERE group_id = ? ORDER BY sort, id', groupId);
  if (!options.length) throw userError('المجموعة ملهاش اختيارات', 'This group has no options');
  const recipe = db.all('SELECT * FROM recipe_lines WHERE menu_item_id = ?', menuItemId);
  return db.tx(() => {
    const created = [];
    for (const o of options) {
      const exists = db.get('SELECT id FROM menu_items WHERE variant_of = ? AND variant_label = ?', menuItemId, o.name);
      if (exists) continue;
      const r = db.run(
        `INSERT INTO menu_items (tenant_id, category_id, sku, name, name_en, price_cents, station, taxable, prep_minutes, active, variant_of, variant_label, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,1,?,?,?)`,
        tenantId, parent.category_id, parent.sku ? `${parent.sku}-${o.id}` : '', `${parent.name} — ${o.name}`,
        parent.name_en ? `${parent.name_en} — ${o.name_en || o.name}` : '', parent.price_cents + o.price_cents,
        parent.station, parent.taxable, parent.prep_minutes, menuItemId, o.name, now(),
      );
      const id = Number(r.lastInsertRowid);
      for (const line of recipe) {
        db.run('INSERT INTO recipe_lines (menu_item_id, stock_item_id, qty) VALUES (?,?,?)', id, line.stock_item_id, line.qty);
      }
      if (o.stock_item_id && o.qty) {
        const existing = db.get('SELECT * FROM recipe_lines WHERE menu_item_id = ? AND stock_item_id = ?', id, o.stock_item_id);
        if (existing) {
          db.run('UPDATE recipe_lines SET qty = ROUND(qty + ?, 3) WHERE id = ?', o.qty, existing.id);
        } else {
          db.run('INSERT INTO recipe_lines (menu_item_id, stock_item_id, qty) VALUES (?,?,?)', id, o.stock_item_id, o.qty);
        }
      }
      created.push(id);
    }
    audit(db, { tenantId, userId: null, action: 'menu.variants', entity: 'menu_item', entityId: menuItemId, detail: `${created.length} variants from ${group.name}` });
    return created;
  });
}

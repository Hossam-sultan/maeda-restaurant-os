import { parseMoney, parseQty, localDate, flash, errorText } from '../util.js';
import * as catalog from '../services/catalog.js';
import * as inventory from '../services/inventory.js';
import * as purchasing from '../services/purchasing.js';
import * as prices from '../services/prices.js';
import {
  menuPage, menuItemPage, stockPage, movesPage, transferPage, countPage, wastePage,
  purchasesPage, purchaseNewPage, purchasePage, suppliersPage, supplierPage,
  purchasePrintPage, countSheetPage, pricesPage, priceHistoryPage,
  countHistoryPage, countDetailPage,
} from '../views/pages2.js';
import { layout } from '../views/layout.js';

function wh(db, tenantId, id) {
  return db.get('SELECT * FROM warehouses WHERE id = ? AND tenant_id = ?', Number(id), tenantId);
}

export default [
  // ---------- menu ----------
  {
    method: 'GET', path: '/menu/prices', perm: 'menu.manage',
    handler: (ctx) => {
      const categories = catalog.listCategories(ctx.db, ctx.tenant.id);
      const cat = Number(ctx.query.get('cat')) || categories[0]?.id || 0;
      return {
        html: pricesPage(ctx, {
          categories, cat,
          items: ctx.db.all(
            `SELECT m.*, c.name AS category_name, c.name_en AS category_name_en,
                    (SELECT COUNT(*) FROM recipe_lines r WHERE r.menu_item_id = m.id) AS recipe_lines,
                    (SELECT COALESCE(SUM(r.qty * s.cost_cents),0) FROM recipe_lines r JOIN stock_items s ON s.id = r.stock_item_id WHERE r.menu_item_id = m.id) AS recipe_cost_cents
               FROM menu_items m LEFT JOIN categories c ON c.id = m.category_id
              WHERE m.tenant_id = ? AND m.active = 1 AND m.variant_of IS NULL
              ORDER BY c.name, m.name`, ctx.tenant.id),
          lastChange: ctx.query.get('changed') ? JSON.parse(ctx.query.get('changed')) : null,
        }),
      };
    },
  },
  {
    method: 'POST', path: '/menu/prices', perm: 'menu.manage',
    handler: (ctx) => {
      const prices = Object.entries(ctx.body)
        .filter(([k]) => k.startsWith('price_'))
        .map(([k, v]) => ({ id: Number(k.slice('price_'.length)), priceCents: Math.round(Number(v) * 100) }))
        .filter((p) => Number.isFinite(p.priceCents));
      const changes = catalog.setPrices(ctx.db, { tenantId: ctx.tenant.id, prices, userId: ctx.user.id });
      return { redirect: '/menu/prices', msg: changes.length ? flash(`اتغيّر سعر ${changes.length} صنف`, `Prices changed for ${changes.length} item(s)`) : flash('مفيش تغيير', 'Nothing changed') };
    },
  },
  {
    method: 'POST', path: '/menu/prices/category', perm: 'menu.manage',
    handler: (ctx) => {
      try {
        const changes = catalog.repriceCategory(ctx.db, {
          tenantId: ctx.tenant.id, categoryId: ctx.body.category_id,
          percent: ctx.body.percent, userId: ctx.user.id,
          roundTo: Math.round((Number(ctx.body.round_to) || 1) * 100),
        });
        return { redirect: '/menu/prices', msg: changes.length ? flash(`اتغيّر سعر ${changes.length} صنف`, `Prices changed for ${changes.length} item(s)`) : flash('مفيش تغيير', 'Nothing changed') };
      } catch (e) {
        return { redirect: '/menu/prices?type=err', msg: errorText(e, ctx.lang) };
      }
    },
  },
  {
    method: 'GET', path: '/menu', perm: 'menu.manage',
    handler: (ctx) => ({
      html: menuPage(ctx, {
        categories: catalog.listCategories(ctx.db, ctx.tenant.id),
        items: catalog.listMenu(ctx.db, ctx.tenant.id, { activeOnly: false }),
        addons: catalog.listAddons(ctx.db, ctx.tenant.id, false),
      }),
    }),
  },
  {
    method: 'GET', path: '/menu/:id', perm: 'menu.manage',
    handler: (ctx) => {
      const item = catalog.menuItem(ctx.db, ctx.tenant.id, Number(ctx.params.id));
      if (!item) return { html: 'not found', status: 404 };
      return {
        html: menuItemPage(ctx, {
          item, recipe: catalog.recipeOf(ctx.db, item.id),
          categories: catalog.listCategories(ctx.db, ctx.tenant.id),
          groups: catalog.optionGroups(ctx.db, item.id).map((g) => ({
            ...g,
            items: g.items.map((o) => ({ ...o, stock_item_name: o.stock_item_id ? ctx.db.get('SELECT name FROM stock_items WHERE id = ?', o.stock_item_id)?.name : '' })),
          })),
        }),
      };
    },
  },
  {
    method: 'POST', path: '/menu/item', perm: 'menu.manage',
    handler: (ctx) => {
      catalog.saveMenuItem(ctx.db, ctx.tenant.id, { ...ctx.body, price_cents: parseMoney(ctx.body.price), userId: ctx.user.id });
      return { redirect: '/menu', msg: flash('تم الحفظ', 'Saved') };
    },
  },
  {
    method: 'POST', path: '/menu/category', perm: 'menu.manage',
    handler: (ctx) => {
      catalog.saveCategory(ctx.db, ctx.tenant.id, ctx.body);
      return { redirect: '/menu', msg: flash('تمت إضافة التصنيف', 'Category added') };
    },
  },
  {
    method: 'POST', path: '/menu/addon', perm: 'menu.manage',
    handler: (ctx) => {
      catalog.saveAddon(ctx.db, ctx.tenant.id, { ...ctx.body, price_cents: parseMoney(ctx.body.price) });
      return { redirect: '/menu', msg: flash('تمت الإضافة', 'Added') };
    },
  },
  {
    method: 'POST', path: '/menu/:id/option-group', perm: 'menu.manage',
    handler: (ctx) => {
      catalog.saveOptionGroup(ctx.db, ctx.tenant.id, Number(ctx.params.id), ctx.body);
      return { redirect: `/menu/${ctx.params.id}`, msg: flash('تمت إضافة المجموعة', 'Group added') };
    },
  },
  {
    method: 'POST', path: '/menu/:id/variants', perm: 'menu.manage',
    handler: (ctx) => {
      const made = catalog.makeVariants(ctx.db, ctx.tenant.id, Number(ctx.params.id), Number(ctx.body.group_id));
      return { redirect: `/menu/${ctx.params.id}`, msg: flash(`اتعمل ${made.length} صنف فرعي`, `${made.length} variant(s) created`) };
    },
  },
  {
    method: 'POST', path: '/menu/option-group/:id/option', perm: 'menu.manage',
    handler: (ctx) => {
      const groupId = Number(ctx.params.id);
      const group = ctx.db.get('SELECT * FROM menu_option_groups WHERE id = ? AND tenant_id = ?', groupId, ctx.tenant.id);
      catalog.saveOptionItem(ctx.db, ctx.tenant.id, groupId, { ...ctx.body, price_cents: parseMoney(ctx.body.price) });
      return { redirect: `/menu/${group?.menu_item_id || ''}`, msg: flash('تمت إضافة الاختيار', 'Option added') };
    },
  },
  {
    method: 'POST', path: '/menu/option-group/:id/delete', perm: 'menu.manage',
    handler: (ctx) => {
      const groupId = Number(ctx.params.id);
      const group = ctx.db.get('SELECT * FROM menu_option_groups WHERE id = ? AND tenant_id = ?', groupId, ctx.tenant.id);
      catalog.deleteOptionGroup(ctx.db, ctx.tenant.id, groupId);
      return { redirect: `/menu/${group?.menu_item_id || ''}`, msg: flash('تم الحذف', 'Deleted') };
    },
  },
  {
    method: 'POST', path: '/menu/:id/recipe', perm: 'menu.manage',
    handler: (ctx) => {
      const ids = [].concat(ctx.body.stock_item_id || []);
      const qtys = [].concat(ctx.body.qty || []);
      const lines = ids.map((id, i) => ({ stockItemId: Number(id), qty: qtys[i] })).filter((l) => l.stockItemId && parseQty(l.qty) > 0);
      catalog.setRecipe(ctx.db, ctx.tenant.id, Number(ctx.params.id), lines);
      return { redirect: `/menu/${ctx.params.id}`, msg: flash('تم حفظ الوصفة', 'Recipe saved') };
    },
  },

  // ---------- stock ----------
  {
    method: 'GET', path: '/stock', perm: 'stock.view',
    handler: (ctx) => ({
      html: stockPage(ctx, {
        items: inventory.levelsByItem(ctx.db, ctx.tenant.id, ctx.user.role === 'owner' ? null : ctx.branchId),
        valuation: inventory.stockValuation(ctx.db, ctx.tenant.id),
        warehouses: inventory.warehouses(ctx.db, ctx.tenant.id, ctx.user.role === 'owner' ? null : ctx.branchId),
        low: inventory.lowStock(ctx.db, ctx.tenant.id),
        branchId: ctx.branchId,
      }),
    }),
  },
  {
    method: 'POST', path: '/stock/items', perm: 'stock.manage',
    handler: (ctx) => {
      const r = ctx.db.run(
        'INSERT INTO stock_items (tenant_id, name, name_en, unit, cost_cents, reorder_level, active, created_at) VALUES (?,?,?,?,?,?,1,?)',
        ctx.tenant.id, ctx.body.name, ctx.body.name_en || '', ctx.body.unit || 'kg', parseMoney(ctx.body.cost),
        parseQty(ctx.body.reorder_level), new Date().toISOString(),
      );
      return { redirect: '/stock', msg: flash(`تمت إضافة الصنف #${r.lastInsertRowid}`, `Item #${r.lastInsertRowid} added`) };
    },
  },
  {
    method: 'GET', path: '/stock/moves', perm: 'stock.view',
    handler: (ctx) => ({
      html: movesPage(ctx, {
        moves: inventory.movesFeed(ctx.db, ctx.tenant.id, { itemId: ctx.query.get('item') ? Number(ctx.query.get('item')) : null, limit: 200 }),
        items: ctx.stockItems, selected: ctx.query.get('item') || '',
      }),
    }),
  },
  {
    method: 'GET', path: '/stock/transfer', perm: 'transfers.manage',
    handler: (ctx) => ({
      html: transferPage(ctx, {
        warehouses: inventory.warehouses(ctx.db, ctx.tenant.id),
        items: ctx.stockItems,
        transfers: ctx.db.all(
          `SELECT tr.*, wf.name AS from_name, wt.name AS to_name FROM transfers tr
             JOIN warehouses wf ON wf.id = tr.from_warehouse_id JOIN warehouses wt ON wt.id = tr.to_warehouse_id
            WHERE tr.tenant_id = ? ORDER BY tr.id DESC LIMIT 50`, ctx.tenant.id),
      }),
    }),
  },
  {
    method: 'POST', path: '/stock/transfer', perm: 'transfers.manage',
    handler: (ctx) => {
      const ids = [].concat(ctx.body.stock_item_id || []);
      const qtys = [].concat(ctx.body.qty || []);
      const lines = ids.map((id, i) => ({ stockItemId: Number(id), qty: qtys[i] })).filter((l) => l.stockItemId && parseQty(l.qty) > 0);
      inventory.createTransfer(ctx.db, {
        tenant: ctx.tenant, fromWarehouseId: Number(ctx.body.from_warehouse_id),
        toWarehouseId: Number(ctx.body.to_warehouse_id), lines, note: ctx.body.note || '', userId: ctx.user.id,
      });
      return { redirect: '/stock/transfer', msg: flash('تم التحويل', 'Transfer created') };
    },
  },
  {
    method: 'POST', path: '/stock/transfer/:id/receive', perm: 'transfers.manage',
    handler: (ctx) => {
      inventory.receiveTransfer(ctx.db, { tenant: ctx.tenant, transferId: Number(ctx.params.id), userId: ctx.user.id });
      return { redirect: '/stock/transfer', msg: flash('تم الاستلام', 'Received') };
    },
  },
  {
    method: 'GET', path: '/stock/prices', perm: 'stock.view',
    handler: (ctx) => {
      const onlyChanged = ctx.query.get('changed') === '1';
      const itemId = Number(ctx.query.get('item')) || null;
      const selected = itemId ? ctx.db.get('SELECT * FROM stock_items WHERE id = ? AND tenant_id = ?', itemId, ctx.tenant.id) : null;
      return {
        html: priceHistoryPage(ctx, {
          rows: prices.itemPrices(ctx.db, ctx.tenant.id, { onlyChanged }),
          onlyChanged,
          selected,
          history: selected ? prices.history(ctx.db, ctx.tenant.id, selected.id) : [],
        }),
      };
    },
  },
  {
    method: 'GET', path: '/stock/count', perm: 'counts.manage',
    handler: (ctx) => {
      const whId = Number(ctx.query.get('wh') || ctx.db.get("SELECT id FROM warehouses WHERE tenant_id = ? ORDER BY id LIMIT 1", ctx.tenant.id)?.id);
      const items = ctx.db.all(
        `SELECT s.id, s.name, s.unit, COALESCE(sl.qty,0) AS qty FROM stock_items s
           LEFT JOIN stock_levels sl ON sl.stock_item_id = s.id AND sl.warehouse_id = ?
          WHERE s.tenant_id = ? AND s.active = 1 ORDER BY s.name`, whId, ctx.tenant.id);
      return { html: countPage(ctx, { warehouses: inventory.warehouses(ctx.db, ctx.tenant.id), items, selectedWh: whId }) };
    },
  },
  {
    method: 'GET', path: '/stock/count/sheet', perm: 'counts.manage',
    handler: (ctx) => {
      const whId = Number(ctx.query.get('wh') || ctx.db.get("SELECT id FROM warehouses WHERE tenant_id = ? ORDER BY id LIMIT 1", ctx.tenant.id)?.id);
      const warehouse = ctx.db.get('SELECT * FROM warehouses WHERE id = ? AND tenant_id = ?', whId, ctx.tenant.id);
      const items = ctx.db.all(
        `SELECT s.id, s.name, s.unit, s.sku, COALESCE(sl.qty,0) AS qty
           FROM stock_items s
           LEFT JOIN stock_levels sl ON sl.stock_item_id = s.id AND sl.warehouse_id = ?
          WHERE s.tenant_id = ? AND s.active = 1 ORDER BY s.name`, whId, ctx.tenant.id);
      return {
        html: countSheetPage(ctx, {
          warehouse, items, date: localDate(new Date().toISOString(), ctx.tenant.timezone),
        }),
      };
    },
  },
  {
    method: 'POST', path: '/stock/count', perm: 'counts.manage',
    handler: (ctx) => {
      const lines = Object.entries(ctx.body)
        .filter(([k]) => k.startsWith('counted_'))
        .map(([k, v]) => ({ stockItemId: Number(k.slice('counted_'.length)), countedQty: v }))
        .filter((l) => l.countedQty !== '');
      const id = inventory.countStock(ctx.db, {
        tenant: ctx.tenant, warehouseId: Number(ctx.body.warehouse_id), lines, note: ctx.body.note || '', userId: ctx.user.id,
      });
      return { redirect: `/stock/counts/${id}`, msg: flash('تم الجرد', 'Count saved') };
    },
  },
  {
    method: 'GET', path: '/stock/counts', perm: 'counts.manage',
    handler: (ctx) => {
      const counts = inventory.counts(ctx.db, ctx.tenant.id);
      const totals = counts.reduce((a, c) => ({
        net: a.net + c.variance_cents,
        short: a.short + (c.variance_cents < 0 ? c.variance_cents : 0),
        over: a.over + (c.variance_cents > 0 ? c.variance_cents : 0),
      }), { net: 0, short: 0, over: 0 });
      return { html: countHistoryPage(ctx, { counts, totals: { ...totals, short: -totals.short } }) };
    },
  },
  {
    method: 'GET', path: '/stock/counts/:id', perm: 'counts.manage',
    handler: (ctx) => {
      const detail = inventory.countDetail(ctx.db, ctx.tenant.id, Number(ctx.params.id));
      if (!detail) return { html: 'not found', status: 404 };
      return { html: countDetailPage(ctx, detail) };
    },
  },
  {
    method: 'GET', path: '/stock/waste', perm: 'stock.manage',
    handler: (ctx) => ({
      html: wastePage(ctx, { warehouses: inventory.warehouses(ctx.db, ctx.tenant.id), items: ctx.stockItems }),
    }),
  },
  {
    method: 'POST', path: '/stock/waste', perm: 'stock.manage',
    handler: (ctx) => {
      inventory.recordWaste(ctx.db, {
        tenant: ctx.tenant, warehouseId: Number(ctx.body.warehouse_id), stockItemId: Number(ctx.body.stock_item_id),
        qty: ctx.body.qty, reason: ctx.body.reason || '', userId: ctx.user.id,
      });
      return { redirect: '/stock', msg: flash('تم تسجيل الهالك', 'Waste recorded') };
    },
  },

  // ---------- purchases ----------
  {
    method: 'GET', path: '/purchases', perm: 'purchases.view',
    handler: (ctx) => ({ html: purchasesPage(ctx, { purchases: purchasing.purchases(ctx.db, ctx.tenant.id) }) }),
  },
  {
    method: 'GET', path: '/purchases/new', perm: 'purchases.manage',
    handler: (ctx) => ({
      html: purchaseNewPage(ctx, {
        suppliers: purchasing.suppliers(ctx.db, ctx.tenant.id),
        items: ctx.stockItems, branchId: ctx.branchId,
      }),
    }),
  },
  {
    method: 'POST', path: '/purchases', perm: 'purchases.manage',
    handler: (ctx) => {
      const ids = [].concat(ctx.body.stock_item_id || []);
      const qtys = [].concat(ctx.body.qty || []);
      const costs = [].concat(ctx.body.unit_cost || []);
      const lines = ids.map((id, i) => ({ stockItemId: Number(id), qty: qtys[i], unitCostCents: parseMoney(costs[i]) }))
        .filter((l) => l.stockItemId && parseQty(l.qty) > 0);
      const id = purchasing.createPurchase(ctx.db, {
        tenant: ctx.tenant, branchId: Number(ctx.body.branch_id) || ctx.branchId, supplierId: Number(ctx.body.supplier_id),
        lines, taxRate: ctx.body.tax_rate === '' ? null : Number(ctx.body.tax_rate), notes: ctx.body.notes || '', userId: ctx.user.id,
      });
      return { redirect: `/purchases/${id}`, msg: flash('تم حفظ أمر الشراء', 'Purchase order saved') };
    },
  },
  {
    method: 'GET', path: '/purchases/:id', perm: 'purchases.view',
    handler: (ctx) => {
      const p = ctx.db.get('SELECT * FROM purchases WHERE id = ? AND tenant_id = ?', Number(ctx.params.id), ctx.tenant.id);
      if (!p) return { html: 'not found', status: 404 };
      const sup = ctx.db.get('SELECT * FROM suppliers WHERE id = ?', p.supplier_id);
      return { html: purchasePage(ctx, { purchase: p, lines: purchasing.purchaseLines(ctx.db, p.id), supplierName: sup?.name || '' }) };
    },
  },
  {
    method: 'GET', path: '/purchases/:id/print', perm: 'purchases.view',
    handler: (ctx) => {
      const p = ctx.db.get('SELECT * FROM purchases WHERE id = ? AND tenant_id = ?', Number(ctx.params.id), ctx.tenant.id);
      if (!p) return { html: 'not found', status: 404 };
      const supplier = ctx.db.get('SELECT * FROM suppliers WHERE id = ?', p.supplier_id);
      return { html: purchasePrintPage(ctx, { purchase: p, lines: purchasing.purchaseLines(ctx.db, p.id), supplier }) };
    },
  },
  {
    method: 'POST', path: '/purchases/:id/receive', perm: 'purchases.manage',
    handler: (ctx) => {
      purchasing.receivePurchase(ctx.db, { tenant: ctx.tenant, purchaseId: Number(ctx.params.id), userId: ctx.user.id });
      return { redirect: `/purchases/${ctx.params.id}`, msg: flash('تم الاستلام وتحديث المخزون', 'Received and stock updated') };
    },
  },
  {
    method: 'POST', path: '/purchases/:id/cancel', perm: 'purchases.manage',
    handler: (ctx) => {
      purchasing.cancelPurchase(ctx.db, { tenant: ctx.tenant, purchaseId: Number(ctx.params.id), userId: ctx.user.id });
      return { redirect: '/purchases', msg: flash('تم الإلغاء', 'Canceled') };
    },
  },

  // ---------- suppliers ----------
  {
    method: 'GET', path: '/suppliers', perm: 'suppliers.view',
    handler: (ctx) => ({ html: suppliersPage(ctx, { suppliers: purchasing.suppliers(ctx.db, ctx.tenant.id) }) }),
  },
  {
    method: 'POST', path: '/suppliers', perm: 'suppliers.manage',
    handler: (ctx) => {
      purchasing.saveSupplier(ctx.db, ctx.tenant.id, { ...ctx.body, opening_balance_cents: parseMoney(ctx.body.opening_balance) });
      return { redirect: '/suppliers', msg: flash('تمت إضافة المورد', 'Supplier added') };
    },
  },
  {
    method: 'GET', path: '/suppliers/:id', perm: 'suppliers.view',
    handler: (ctx) => {
      const sup = purchasing.supplier(ctx.db, ctx.tenant.id, Number(ctx.params.id));
      if (!sup) return { html: 'not found', status: 404 };
      const balance = purchasing.supplierBalance(ctx.db, ctx.tenant.id, sup.id);
      const aging = purchasing.payablesAging(ctx.db, ctx.tenant.id).filter((a) => a.supplier_id === sup.id);
      return {
        html: supplierPage(ctx, {
          supplier: sup, balance, aging,
          purchases: purchasing.purchases(ctx.db, ctx.tenant.id, { supplierId: sup.id }),
          payments: purchasing.supplierPayments(ctx.db, sup.id),
        }),
      };
    },
  },
  {
    method: 'POST', path: '/suppliers/:id/pay', perm: 'suppliers.manage',
    handler: (ctx) => {
      purchasing.paySupplier(ctx.db, {
        tenant: ctx.tenant, supplierId: Number(ctx.params.id), amountCents: parseMoney(ctx.body.amount),
        method: ctx.body.method || 'cash', note: ctx.body.note || '', userId: ctx.user.id,
      });
      return { redirect: `/suppliers/${ctx.params.id}`, msg: flash('تم تسجيل السداد', 'Payment recorded') };
    },
  },
];

import { parseMoney, localDate, money, flash } from '../util.js';
import { buildReceipt } from '../services/escpos.js';
import * as backups from '../services/backups.js';
import { DEMO, DEMO_LOGINS } from '../demo.js';
import { login, logout, verifyPasswordFor } from '../auth.js';
import { audit } from '../db.js';
import * as sales from '../services/sales.js';
import * as reports from '../services/reports.js';
import { listCategories, listMenu, optionGroups, itemHasOptions, variantsOf } from '../services/catalog.js';
import { customers as listCustomers } from '../services/customers.js';
import {
  loginPage, posPage, orderPage, ordersPage, tablesPage, kitchenPage, receiptPage, cartCard,
} from '../views/pages1.js';
import { dashboardPage } from '../views/dashboard.js';
import { optionsPage, variantsPage, lockPage } from '../views/pages1.js';
import { analytics } from '../services/analytics.js';
import { layout, t } from '../views/layout.js';

function draftOrder(db, ctx) {
  return db.get(
    "SELECT * FROM sales WHERE tenant_id = ? AND branch_id = ? AND created_by = ? AND status = 'open' ORDER BY id DESC LIMIT 1",
    ctx.tenant.id, ctx.branchId, ctx.user.id,
  );
}

function totalsOf(sale) {
  return sale ? {
    subtotal: sale.subtotal_cents, discount: sale.discount_cents, service: sale.service_cents,
    tax: sale.tax_cents, total: sale.total_cents,
  } : null;
}

export default [
  {
    // The raw bytes an 80mm thermal printer expects, for a printer that is
    // driven directly instead of through the browser's print dialog.
    method: 'GET', path: '/sales/:id/escpos', perm: 'pos.sell',
    handler: (ctx) => {
      const sale = ctx.db.get('SELECT * FROM sales WHERE id = ? AND tenant_id = ?', Number(ctx.params.id), ctx.tenant.id);
      if (!sale) return { html: 'not found', status: 404 };
      const lang = ctx.lang;
      const bytes = buildReceipt({
        tenant: ctx.tenant, sale, lang,
        lines: ctx.db.all('SELECT * FROM sale_lines WHERE sale_id = ? ORDER BY id', sale.id),
        payments: ctx.db.all('SELECT * FROM payments WHERE sale_id = ?', sale.id),
        drawer: ctx.query.get('drawer') === '1',
      });
      return {
        raw: Buffer.from(bytes),
        headers: {
          'content-type': 'application/octet-stream',
          'content-disposition': `attachment; filename="receipt-${sale.number || sale.id}.bin"`,
        },
      };
    },
  },

  {
    method: 'GET', path: '/login', public: true,
    handler: (ctx) => ({ html: loginPage(ctx) }),
  },
  {
    method: 'POST', path: '/login', public: true,
    handler: (ctx) => {
      const res = login(ctx.db, { email: ctx.body.email, password: ctx.body.password, ip: ctx.req.socket.remoteAddress || '' });
      if (!res.ok) {
        const msg = res.error === 'locked'
          ? t(ctx.lang, 'الحساب مقفول مؤقتًا بعد محاولات كتير. استنى ربع ساعة.', 'Account locked for 15 minutes after too many attempts.')
          : t(ctx.lang, 'الإيميل أو الباسورد غلط', 'Wrong email or password');
        return { html: loginPage(ctx, { error: msg, email: ctx.body.email || '' }), status: 401 };
      }
      const secure = res.user.role === 'customer' ? '/portal' : '/';
      return { redirect: secure, msg: t(ctx.lang, 'أهلًا بيك', 'Welcome'), headers: { 'set-cookie': `sid=${res.session.id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000` } };
    },
  },
  {
    method: 'GET', path: '/lock',
    handler: (ctx) => {
      if (!ctx.user) return { redirect: '/login' };
      const next = ctx.query.get('next') || '/';
      return { html: lockPage(ctx, { next, error: '' }) };
    },
  },
  {
    method: 'POST', path: '/lock', public: true,
    handler: (ctx) => {
      if (!ctx.user) return { redirect: '/login' };
      const next = String(ctx.body.next || '/');
      const res = verifyPasswordFor(ctx.db, ctx.user.id, ctx.body.password);
      if (!res) return { html: lockPage(ctx, { next, error: t(ctx.lang, 'الباسورد غلط', 'Wrong password') }), status: 401 };
      ctx.db.run('UPDATE sessions SET locked = 0, last_seen = ? WHERE id = ?', new Date().toISOString(), ctx.user.sid);
      audit(ctx.db, { tenantId: ctx.user.tenant_id, userId: ctx.user.id, action: 'session.unlock', entity: 'user', entityId: ctx.user.id });
      return { redirect: next };
    },
  },
  {
    method: 'POST', path: '/demo/login', public: true,
    handler: (ctx) => {
      if (!DEMO) return { html: 'not found', status: 404 };
      const entry = DEMO_LOGINS.find((d) => d.role === ctx.body.role);
      if (!entry) return { redirect: '/login' };
      const res = login(ctx.db, { email: entry.email, password: entry.password, ip: ctx.req.socket.remoteAddress || '' });
      if (!res.ok) return { html: loginPage(ctx, { error: t(ctx.lang, 'الدخول التجريبي مش متاح', 'Demo sign-in is not available') }), status: 401 };
      const target = res.user.role === 'customer' ? '/portal' : '/';
      return { redirect: target, msg: t(ctx.lang, 'أهلًا بيك في نسخة العرض', 'Welcome to the demo'), headers: { 'set-cookie': `sid=${res.session.id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000` } };
    },
  },
  {
    method: 'POST', path: '/logout',
    handler: (ctx) => {
      logout(ctx.db, ctx.user.sid);
      return { redirect: '/login' };
    },
  },
  {
    method: 'GET', path: '/',
    handler: (ctx) => {
      if (ctx.user.role === 'customer') return { redirect: '/portal' };
      const days = [7, 30, 90].includes(Number(ctx.query.get('days'))) ? Number(ctx.query.get('days')) : 30;
      const branch = ctx.user.role === 'owner' ? (ctx.query.get('branch') ? Number(ctx.query.get('branch')) : null) : ctx.branchId;
      const a = analytics(ctx.db, ctx.tenant, { branchId: branch, days });
      const dir = backups.backupDirFor(ctx.dbFile);
      a.backup = { ...backups.backupHealth(dir), dir, count: backups.listBackups(dir).length };
      return { html: dashboardPage(ctx, a) };
    },
  },
  {
    method: 'GET', path: '/pos', perm: 'pos.use',
    handler: (ctx) => {
      const cat = ctx.query.get('cat');
      const order = draftOrder(ctx.db, ctx);
      const lines = order ? sales.saleLines(ctx.db, order.id) : [];
      return {
        html: posPage(ctx, {
          categories: listCategories(ctx.db, ctx.tenant.id, true),
          items: listMenu(ctx.db, ctx.tenant.id, { categoryId: cat || null }),
          activeCat: cat,
          order,
          lines,
          tables: sales.tables(ctx.db, ctx.tenant.id, ctx.branchId),
          customers: listCustomers(ctx.db, ctx.tenant.id),
          totals: totalsOf(order),
        }),
      };
    },
  },
  {
    method: 'POST', path: '/pos/new', perm: 'pos.use',
    handler: (ctx) => {
      const id = sales.createOrder(ctx.db, {
        tenant: ctx.tenant, branchId: ctx.branchId, channel: ctx.body.channel || 'dine_in',
        tableId: ctx.body.table_id ? Number(ctx.body.table_id) : null,
        customerId: ctx.body.customer_id ? Number(ctx.body.customer_id) : null,
        guests: Number(ctx.body.guests) || 0,
        userId: ctx.user.id,
      });
      return { redirect: `/orders/${id}` };
    },
  },
  {
    method: 'POST', path: '/pos/add', perm: 'pos.use',
    handler: (ctx) => {
      let saleId = ctx.body.sale_id ? Number(ctx.body.sale_id) : null;
      if (!saleId) {
        const existing = draftOrder(ctx.db, ctx);
        saleId = existing ? existing.id : sales.createOrder(ctx.db, {
          tenant: ctx.tenant, branchId: ctx.branchId, channel: 'dine_in', userId: ctx.user.id,
        });
      }
      const itemId = Number(ctx.body.menu_item_id);
      if (variantsOf(ctx.db, itemId).length && !ctx.body.variant_picked) {
        return { redirect: `/pos/variants?item=${itemId}&sale=${saleId}` };
      }
      if (itemHasOptions(ctx.db, itemId) && !ctx.body.option_items) {
        return { redirect: `/pos/options?item=${itemId}&sale=${saleId}` };
      }
      sales.addLine(ctx.db, {
        tenant: ctx.tenant, saleId, menuItemId: itemId,
        qty: ctx.body.qty || 1, note: ctx.body.note || '',
        addonIds: ctx.body.addons ? [].concat(ctx.body.addons).map(Number) : [],
        options: ctx.body.option_items ? [].concat(ctx.body.option_items).map((id) => ({ optionItemId: Number(id) })) : [],
      });
      return { redirect: ctx.body.sale_id ? `/orders/${saleId}` : '/pos' };
    },
  },
  {
    method: 'GET', path: '/pos/variants', perm: 'pos.use',
    handler: (ctx) => {
      const itemId = Number(ctx.query.get('item'));
      const item = ctx.db.get('SELECT * FROM menu_items WHERE id = ? AND tenant_id = ?', itemId, ctx.tenant.id);
      if (!item) return { html: 'not found', status: 404 };
      return {
        html: variantsPage(ctx, { item, variants: variantsOf(ctx.db, itemId), saleId: Number(ctx.query.get('sale')) || null }),
      };
    },
  },
  {
    method: 'POST', path: '/pos/variants', perm: 'pos.use',
    handler: (ctx) => {
      const variantId = Number(ctx.body.variant_id);
      const variant = ctx.db.get('SELECT * FROM menu_items WHERE id = ? AND tenant_id = ? AND variant_of IS NOT NULL', variantId, ctx.tenant.id);
      if (!variant) throw new Error('variant not found');
      let saleId = Number(ctx.body.sale_id) || null;
      if (!saleId) {
        const existing = draftOrder(ctx.db, ctx);
        saleId = existing ? existing.id : sales.createOrder(ctx.db, { tenant: ctx.tenant, branchId: ctx.branchId, channel: 'dine_in', userId: ctx.user.id });
      }
      sales.addLine(ctx.db, {
        tenant: ctx.tenant, saleId, menuItemId: variant.id, qty: ctx.body.qty || 1,
        options: itemHasOptions(ctx.db, variant.id) ? [] : [],
      });
      return { redirect: ctx.body.back === 'order' ? `/orders/${saleId}` : '/pos' };
    },
  },
  {
    method: 'GET', path: '/pos/options', perm: 'pos.use',
    handler: (ctx) => {
      const itemId = Number(ctx.query.get('item'));
      const item = ctx.db.get('SELECT * FROM menu_items WHERE id = ? AND tenant_id = ?', itemId, ctx.tenant.id);
      if (!item) return { html: 'not found', status: 404 };
      const saleId = Number(ctx.query.get('sale')) || null;
      return {
        html: optionsPage(ctx, { item, groups: optionGroups(ctx.db, itemId), saleId }),
      };
    },
  },
  {
    method: 'POST', path: '/pos/options', perm: 'pos.use',
    handler: (ctx) => {
      const itemId = Number(ctx.body.menu_item_id);
      let saleId = Number(ctx.body.sale_id) || null;
      if (!saleId) {
        const existing = draftOrder(ctx.db, ctx);
        saleId = existing ? existing.id : sales.createOrder(ctx.db, { tenant: ctx.tenant, branchId: ctx.branchId, channel: 'dine_in', userId: ctx.user.id });
      }
      sales.addLine(ctx.db, {
        tenant: ctx.tenant, saleId, menuItemId: itemId, qty: ctx.body.qty || 1, note: ctx.body.note || '',
        options: [].concat(ctx.body.option_items || []).map((id) => ({ optionItemId: Number(id) })),
      });
      return { redirect: ctx.body.back === 'order' ? `/orders/${saleId}` : '/pos' };
    },
  },
  {
    method: 'GET', path: '/orders', perm: 'orders.view',
    handler: (ctx) => {
      const today = localDate(new Date().toISOString(), ctx.tenant.timezone);
      const from = ctx.query.get('from') || today;
      const to = ctx.query.get('to') || today;
      const status = ctx.query.get('status') || null;
      const orders = sales.listOrders(ctx.db, ctx.tenant.id, { status, from, to, branchId: ctx.user.role === 'owner' ? null : ctx.branchId });
      return { html: ordersPage(ctx, { orders, filters: { from, to, status } }) };
    },
  },
  {
    method: 'GET', path: '/orders/:id', perm: 'orders.view',
    handler: (ctx) => {
      const order = sales.saleRow(ctx.db, ctx.tenant.id, Number(ctx.params.id));
      if (!order) return { html: layout(ctx, '404', `<p>${t(ctx.lang, 'الطلب مش موجود', 'Order not found')}</p>`), status: 404 };
      const lines = sales.saleLines(ctx.db, order.id);
      const returns = ctx.db.all('SELECT * FROM sale_returns WHERE sale_id = ? ORDER BY id', order.id);
      return {
        html: orderPage(ctx, {
          order, lines, customers: listCustomers(ctx.db, ctx.tenant.id), totals: totalsOf(order), returns,
        }),
      };
    },
  },
  {
    method: 'POST', path: '/orders/:id/qty', perm: 'pos.use',
    handler: (ctx) => {
      sales.setLineQty(ctx.db, {
        tenant: ctx.tenant, saleId: Number(ctx.params.id),
        lineId: Number(ctx.body.line_id), qty: ctx.body.qty,
      });
      return { redirect: `/orders/${ctx.params.id}` };
    },
  },
  {
    method: 'POST', path: '/orders/:id/line-discount', perm: 'pos.use',
    handler: (ctx) => {
      sales.setLineDiscount(ctx.db, {
        tenant: ctx.tenant, saleId: Number(ctx.params.id),
        lineId: Number(ctx.body.line_id), discountCents: parseMoney(ctx.body.discount),
      });
      return { redirect: `/orders/${ctx.params.id}` };
    },
  },
  {
    method: 'POST', path: '/orders/:id/discount', perm: 'pos.use',
    handler: (ctx) => {
      sales.setDiscount(ctx.db, { tenant: ctx.tenant, saleId: Number(ctx.params.id), discountCents: parseMoney(ctx.body.discount) });
      return { redirect: `/orders/${ctx.params.id}`, msg: t(ctx.lang, 'تم تطبيق الخصم', 'Discount applied') };
    },
  },
  {
    method: 'POST', path: '/orders/:id/checkout', perm: 'pos.use',
    handler: (ctx) => {
      const payments = [];
      if (ctx.body.method1 && ctx.body.amount1) payments.push({ method: ctx.body.method1, amountCents: parseMoney(ctx.body.amount1), reference: ctx.body.gift_code || '' });
      if (ctx.body.method2 && ctx.body.amount2) payments.push({ method: ctx.body.method2, amountCents: parseMoney(ctx.body.amount2), reference: ctx.body.gift_code || '' });
      const res = sales.checkout(ctx.db, {
        tenant: ctx.tenant, saleId: Number(ctx.params.id), payments,
        userId: ctx.user.id, customerId: ctx.body.customer_id ? Number(ctx.body.customer_id) : null,
        tipCents: parseMoney(ctx.body.tip),
        pointsUsed: Number(ctx.body.points) || 0,
      });
      if (ctx.body.guests !== undefined && ctx.body.guests !== '') {
        ctx.db.run('UPDATE sales SET guests = ? WHERE id = ?', Number(ctx.body.guests) || 0, Number(ctx.params.id));
      }
      const msg = res.change ? t(ctx.lang, `تم الدفع. الباقي ${money(res.change)}`, `Paid. Change ${money(res.change)}`) : t(ctx.lang, 'تم الدفع', 'Paid');
      return { redirect: `/orders/${ctx.params.id}/print`, msg };
    },
  },
  {
    method: 'POST', path: '/orders/:id/void', perm: 'orders.void',
    handler: (ctx) => {
      sales.voidOrder(ctx.db, { tenant: ctx.tenant, saleId: Number(ctx.params.id), reason: ctx.body.reason || '', userId: ctx.user.id });
      return { redirect: '/pos', msg: t(ctx.lang, 'تم إلغاء الطلب', 'Order voided') };
    },
  },
  {
    method: 'POST', path: '/orders/:id/return', perm: 'orders.refund',
    handler: (ctx) => {
      const saleId = Number(ctx.params.id);
      const lines = sales.saleLines(ctx.db, saleId);
      const items = lines
        .map((l) => ({ saleLineId: l.id, qty: ctx.body[`qty_${l.id}`] }))
        .filter((x) => x.qty && Number(x.qty) > 0);
      const res = sales.returnSale(ctx.db, {
        tenant: ctx.tenant, saleId, lines: items,
        restock: ctx.body.restock !== '0', refundMethod: ctx.body.refund_method || 'cash',
        reason: ctx.body.reason || '', userId: ctx.user.id,
      });
      return { redirect: `/orders/${saleId}`, msg: t(ctx.lang, `تم المرتجع ${money(res.total)}`, `Refunded ${money(res.total)}`) };
    },
  },
  {
    method: 'POST', path: '/orders/:id/seat', perm: 'orders.manage',
    handler: (ctx) => {
      sales.setLineSeat(ctx.db, { saleId: Number(ctx.params.id), lineId: Number(ctx.body.line_id), seat: ctx.body.seat });
      return { redirect: `/orders/${ctx.params.id}` };
    },
  },
  {
    method: 'POST', path: '/orders/:id/split-seats', perm: 'orders.manage',
    handler: (ctx) => {
      const created = sales.splitBySeat(ctx.db, { tenant: ctx.tenant, saleId: Number(ctx.params.id), userId: ctx.user.id });
      return { redirect: `/orders/${created[0].saleId}`, msg: flash(`اتعمل ${created.length} فاتورة للمقاعد`, `${created.length} seat bill(s) created`) };
    },
  },
  {
    method: 'POST', path: '/orders/:id/split', perm: 'orders.manage',
    handler: (ctx) => {
      const ids = [].concat(ctx.body.line_ids || []).map(Number);
      const newId = sales.splitSale(ctx.db, { tenant: ctx.tenant, saleId: Number(ctx.params.id), lineIds: ids, userId: ctx.user.id });
      return { redirect: `/orders/${newId}`, msg: t(ctx.lang, 'اتعملت فاتورة منفصلة', 'Split bill created') };
    },
  },
  {
    method: 'GET', path: '/orders/:id/print', perm: 'orders.view',
    handler: (ctx) => {
      const order = sales.saleRow(ctx.db, ctx.tenant.id, Number(ctx.params.id));
      if (!order) return { html: 'not found', status: 404 };
      const branch = ctx.db.get('SELECT * FROM branches WHERE id = ?', order.branch_id);
      const tenant = { ...ctx.tenant, address: branch?.address || '', phone: branch?.phone || '' };
      const seatParam = ctx.query.get('seat');
      if (seatParam) {
        const seats = sales.seatBreakdown(ctx.db, order.id);
        const picked = seats.find((s) => s.seat === Number(seatParam));
        if (!picked) return { html: 'not found', status: 404 };
        return {
          html: receiptPage({ ...ctx, tenant }, {
            sale: order, lines: picked.lines, payments: [], seat: picked, seats,
          }),
        };
      }
      return {
        html: receiptPage({ ...ctx, tenant }, {
          sale: order, lines: sales.saleLines(ctx.db, order.id),
          payments: sales.salePayments(ctx.db, order.id), seats: sales.seatBreakdown(ctx.db, order.id),
        }),
      };
    },
  },
  {
    method: 'GET', path: '/tables', perm: 'tables.manage',
    handler: (ctx) => ({ html: tablesPage(ctx, { tables: sales.tables(ctx.db, ctx.tenant.id, ctx.branchId), branchId: ctx.branchId }) }),
  },
  {
    method: 'POST', path: '/tables', perm: 'tables.manage',
    handler: (ctx) => {
      sales.saveTable(ctx.db, ctx.tenant.id, { branchId: ctx.branchId, code: ctx.body.code, seats: ctx.body.seats, zone: ctx.body.zone });
      return { redirect: '/tables', msg: t(ctx.lang, 'تمت الإضافة', 'Added') };
    },
  },
  {
    method: 'POST', path: '/tables/:id/open', perm: 'pos.use',
    handler: (ctx) => {
      const table = ctx.db.get('SELECT * FROM tables_ WHERE id = ? AND tenant_id = ?', Number(ctx.params.id), ctx.tenant.id);
      if (!table) throw new Error('table not found');
      const id = sales.createOrder(ctx.db, {
        tenant: ctx.tenant, branchId: table.branch_id, channel: 'dine_in', tableId: table.id, userId: ctx.user.id,
      });
      return { redirect: `/orders/${id}` };
    },
  },
  {
    method: 'GET', path: '/kitchen', perm: 'kds.use',
    handler: (ctx) => ({ html: kitchenPage(ctx, { tickets: sales.kdsTickets(ctx.db, ctx.tenant.id, ctx.user.role === 'owner' ? null : ctx.branchId) }) }),
  },
  {
    method: 'POST', path: '/kitchen/:id/advance', perm: 'kds.use',
    handler: (ctx) => {
      sales.advanceKds(ctx.db, Number(ctx.params.id));
      return { redirect: '/kitchen' };
    },
  },
];

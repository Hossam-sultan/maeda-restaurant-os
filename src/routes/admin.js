import { parseMoney, parseQty, localDate, addDays, toCsv, money, isDate, now, flash, errorText } from '../util.js';
import { createUser, setRole, ROLES, can } from '../auth.js';
import * as customersSvc from '../services/customers.js';
import * as expensesSvc from '../services/expenses.js';
import * as shiftsSvc from '../services/shifts.js';
import * as reports from '../services/reports.js';
import * as inventory from '../services/inventory.js';
import * as purchasing from '../services/purchasing.js';
import * as salesSvc from '../services/sales.js';
import * as catalog from '../services/catalog.js';
import * as timeclock from '../services/timeclock.js';
import * as giftcards from '../services/giftcards.js';
import * as einvoice from '../services/einvoice.js';
import * as rota from '../services/rota.js';
import * as importer from '../services/importer.js';
import * as targetsSvc from '../services/targets.js';
import * as reservations from '../services/reservations.js';
import { LIBRARY, findEntry, searchLibrary, runEntry, entryCsv } from '../library.js';
import {
  customersPage, customerPage, expensesPage, shiftsPage, shiftPage, zReportPage, auditPage, giftCardsPage,
} from '../views/pages3.js';
import { reportsPage, reportPage, libraryPage, libraryEntryPage, diagramPage, REPORT_LIST } from '../views/pages4.js';
import { settingsPage, usersPage, portalPage, portalOrderPage, qrMenuPage, timeclockPage, einvoicePage, rotaPage, reservationsPage, importPage, targetsPage, branchComparePage, weeklyPage } from '../views/pages5.js';
import { layout, t } from '../views/layout.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function range(ctx) {
  const today = localDate(new Date().toISOString(), ctx.tenant.timezone);
  const from = ctx.query.get('from') || addDays(today, -29);
  const to = ctx.query.get('to') || today;
  return { from, to, today };
}

function reportData(db, tenantId, name, from, to, lang) {
  const money2 = (c) => (Number(c || 0) / 100).toFixed(2);
  switch (name) {
    case 'sales': {
      const rows = reports.salesByDay(db, tenantId, from, to);
      return { title: lang === 'en' ? 'Sales by day' : 'المبيعات اليومية', headers: [lang === 'en' ? 'Day' : 'اليوم', lang === 'en' ? 'Bills' : 'فواتير', lang === 'en' ? 'Sales' : 'مبيعات', lang === 'en' ? 'VAT' : 'ضريبة', lang === 'en' ? 'Food cost' : 'تكلفة', lang === 'en' ? 'Avg bill' : 'متوسط'], rows: rows.map((r) => [r.day, String(r.orders), money2(r.total_cents), money2(r.tax_cents), money2(r.cost_cents), money2(r.avg_ticket)]) };
    }
    case 'items': {
      const rows = reports.itemProfitability(db, tenantId, from, to);
      return { title: lang === 'en' ? 'Items & margin' : 'الأصناف والهامش', headers: [lang === 'en' ? 'Item' : 'الصنف', lang === 'en' ? 'Qty' : 'كمية', lang === 'en' ? 'Revenue' : 'إيراد', lang === 'en' ? 'Cost' : 'تكلفة', lang === 'en' ? 'Margin' : 'هامش', '%'], rows: rows.map((r) => [r.name, String(r.qty), money2(r.revenue_cents), money2(r.cost_cents), money2(r.margin_cents), `${r.margin_pct}%`]) };
    }
    case 'categories': {
      const rows = reports.salesByCategory(db, tenantId, from, to);
      return { title: lang === 'en' ? 'Sales by category' : 'المبيعات حسب التصنيف', headers: [lang === 'en' ? 'Category' : 'التصنيف', lang === 'en' ? 'Qty' : 'كمية', lang === 'en' ? 'Revenue' : 'إيراد'], rows: rows.map((r) => [r.category, String(r.qty), money2(r.revenue_cents)]) };
    }
    case 'channels': {
      const rows = reports.salesByChannel(db, tenantId, from, to);
      return { title: lang === 'en' ? 'Sales channels' : 'قنوات البيع', headers: [lang === 'en' ? 'Channel' : 'القناة', lang === 'en' ? 'Orders' : 'طلبات', lang === 'en' ? 'Total' : 'إجمالي'], rows: rows.map((r) => [r.channel, String(r.orders), money2(r.total_cents)]) };
    }
    case 'payments': {
      const rows = reports.paymentsByMethod(db, tenantId, from, to);
      return { title: lang === 'en' ? 'Payments by method' : 'الدفع حسب الطريقة', headers: [lang === 'en' ? 'Method' : 'الطريقة', lang === 'en' ? 'Count' : 'عدد', lang === 'en' ? 'Total' : 'إجمالي'], rows: rows.map((r) => [r.method, String(r.count), money2(r.total_cents)]) };
    }
    case 'forecast': {
      const f = reports.forecast(db, tenantId, { days: 28, horizon: 7 });
      const wd = lang === 'en' ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['الأحد', 'الاتنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
      return {
        title: lang === 'en' ? 'Sales forecast (next 7 days)' : 'توقع المبيعات (٧ أيام)',
        headers: [lang === 'en' ? 'Day' : 'اليوم', lang === 'en' ? 'Weekday' : 'اليوم', lang === 'en' ? 'Expected sales' : 'متوقع مبيعات', lang === 'en' ? 'Expected orders' : 'متوقع طلبات', lang === 'en' ? 'Based on' : 'محسوب على'],
        rows: f.projection.map((p) => [p.day, wd[p.weekday],
          p.samples ? money2(p.expected_sales) : '—',
          p.samples ? String(p.expected_orders) : '—',
          `${p.samples} ${lang === 'en' ? 'days' : 'يوم'}`]),
        note: lang === 'en'
          ? `Average of up to the last four same weekdays; a dash means that weekday has no history yet. Total for the next week: ${money2(f.total_expected_cents)}. Use it to plan prep and staff, not as a promise.`
          : `متوسط آخر ٤ أيام من نفس اليوم في الأسبوع؛ الشرطة معناها إن اليوم ده لسه ملهوش تاريخ. إجمالي الأسبوع الجاي: ${money2(f.total_expected_cents)}. استخدمه لتخطيط التحضير والعمالة، مش كوعد.`,
      };
    }
    case 'hours': {
      const rows = reports.salesByHour(db, tenantId, from, to);
      return { title: lang === 'en' ? 'Peak hours' : 'ساعات الذروة', headers: [lang === 'en' ? 'Hour (UTC)' : 'الساعة (UTC)', lang === 'en' ? 'Orders' : 'طلبات', lang === 'en' ? 'Total' : 'إجمالي'], rows: rows.map((r) => [`${String(r.hour_local_utc).padStart(2, '0')}:00`, String(r.orders), money2(r.total_cents)]) };
    }
    case 'staff': {
      const rows = reports.staffPerformance(db, tenantId, from, to);
      return { title: lang === 'en' ? 'Staff performance' : 'أداء الموظفين', headers: [lang === 'en' ? 'Staff' : 'الموظف', lang === 'en' ? 'Role' : 'الدور', lang === 'en' ? 'Orders' : 'طلبات', lang === 'en' ? 'Sales' : 'مبيعات'], rows: rows.map((r) => [r.user_name, r.role, String(r.orders), money2(r.total_cents)]) };
    }
    case 'stock': {
      const v = inventory.stockValuation(db, tenantId);
      return { title: lang === 'en' ? 'Stock & valuation' : 'المخزون والتقييم', headers: [lang === 'en' ? 'Branch' : 'الفرع', lang === 'en' ? 'Warehouse' : 'المخزن', lang === 'en' ? 'Item' : 'الصنف', lang === 'en' ? 'Qty' : 'كمية', lang === 'en' ? 'Unit cost' : 'تكلفة', lang === 'en' ? 'Value' : 'القيمة'], rows: v.rows.map((r) => [r.branch, r.warehouse, r.item, `${r.qty} ${r.unit}`, money2(r.cost_cents), money2(r.value_cents)]), note: `${lang === 'en' ? 'Total' : 'الإجمالي'}: ${money(v.total)}` };
    }
    case 'waste': {
      const rows = reports.wasteSummary(db, tenantId, from, to);
      return { title: lang === 'en' ? 'Waste' : 'الهالك', headers: [lang === 'en' ? 'Item' : 'الصنف', lang === 'en' ? 'Qty' : 'كمية', lang === 'en' ? 'Cost' : 'تكلفة', lang === 'en' ? 'Times' : 'مرات'], rows: rows.map((r) => [r.item, `${r.qty} ${r.unit}`, money2(r.cost_cents), String(r.moves)]) };
    }
    case 'payables': {
      const rows = purchasing.payablesAging(db, tenantId);
      return { title: lang === 'en' ? 'Supplier payables' : 'المستحق للموردين', headers: [lang === 'en' ? 'Supplier' : 'المورد', lang === 'en' ? 'Ref' : 'مرجع', '0-30', '31-60', '61-90', '90+', lang === 'en' ? 'Total' : 'إجمالي'], rows: rows.map((r) => [r.supplier_name, r.number, money2(r.b0_30), money2(r.b31_60), money2(r.b61_90), money2(r.b90p), money2(r.total)]) };
    }
    case 'receivables': {
      const rows = customersSvc.receivablesAging(db, tenantId);
      return { title: lang === 'en' ? 'Customer receivables' : 'المستحق من العملاء', headers: [lang === 'en' ? 'Customer' : 'العميل', lang === 'en' ? 'Phone' : 'تليفون', '0-30', '31-60', '61-90', '90+', lang === 'en' ? 'Total' : 'إجمالي'], rows: rows.map((r) => [r.name, r.phone, money2(r.b0_30), money2(r.b31_60), money2(r.b61_90), money2(r.b90p), money2(r.total)]) };
    }
    case 'expenses': {
      const rows = expensesSvc.expenses(db, tenantId, { from, to, limit: 500 });
      return { title: lang === 'en' ? 'Expenses' : 'المصروفات', headers: [lang === 'en' ? 'Date' : 'التاريخ', lang === 'en' ? 'Category' : 'النوع', lang === 'en' ? 'Description' : 'البيان', lang === 'en' ? 'Amount' : 'المبلغ', lang === 'en' ? 'Method' : 'الطريقة'], rows: rows.map((r) => [r.business_date, expensesSvc.categoryLabel(r.category, lang), r.description, money2(r.amount_cents), r.method]) };
    }
    case 'vat': {
      const v = reports.vatSummary(db, tenantId, from, to);
      return { title: lang === 'en' ? 'VAT summary' : 'ملخص الضريبة', headers: [lang === 'en' ? 'Line' : 'البيان', lang === 'en' ? 'Amount' : 'المبلغ'], rows: [
        [lang === 'en' ? 'VAT on sales' : 'ضريبة المبيعات', money2(v.output_tax_cents)],
        [lang === 'en' ? 'VAT on returns' : 'ضريبة المرتجعات', money2(v.return_tax_cents)],
        [lang === 'en' ? 'Net VAT due' : 'صافي الضريبة', money2(v.net_tax_cents)],
        [lang === 'en' ? 'Taxable sales' : 'مبيعات خاضعة', money2(v.taxable_sales_cents)],
      ] };
    }
    case 'menu-engineering': {
      const rows = reports.menuEngineering(db, tenantId, from, to);
      const label = { star: lang === 'en' ? 'Star' : 'نجم', plowhorse: lang === 'en' ? 'Plowhorse' : 'حصان شغل', puzzle: lang === 'en' ? 'Puzzle' : 'لغز', dog: lang === 'en' ? 'Dog' : 'كلب' };
      return {
        title: lang === 'en' ? 'Menu engineering' : 'هندسة المنيو',
        headers: [lang === 'en' ? 'Item' : 'الصنف', lang === 'en' ? 'Qty' : 'كمية', lang === 'en' ? 'Revenue' : 'إيراد', lang === 'en' ? 'Margin' : 'هامش', lang === 'en' ? 'Margin/unit' : 'هامش الوحدة', lang === 'en' ? 'Class' : 'التصنيف'],
        rows: rows.map((r) => [r.name, String(r.qty), money2(r.revenue_cents), money2(r.margin_cents), money2(r.unit_margin), label[r.klass]]),
        note: lang === 'en'
          ? 'Star = popular and profitable, keep it. Plowhorse = popular but thin margin, re-price or re-cost. Puzzle = profitable but slow, promote it. Dog = slow and thin, consider removing.'
          : 'نجم = بيتباع وهامشه حلو، سيبه. حصان شغل = بيتباع بس هامشه ضعيف، راجع سعره أو تكلفته. لغز = هامشه حلو بس بيتباع قليل، سوقه. كلب = بطيء وهامشه ضعيف، فكر تشيله.',
      };
    }
    case 'labour-hours': {
      const rows = timeclock.hoursReport(db, tenantId, from, to);
      return {
        title: lang === 'en' ? 'Labour hours' : 'ساعات العمل',
        headers: [lang === 'en' ? 'Staff' : 'الموظف', lang === 'en' ? 'Role' : 'الدور', lang === 'en' ? 'Shifts' : 'مرات', lang === 'en' ? 'Hours' : 'ساعات'],
        rows: rows.map((r) => [r.user_name, r.role, String(r.shifts), String(r.hours)]),
      };
    }
    case 'pnl': {
      const p = reports.pnl(db, tenantId, from, to);
      return { title: lang === 'en' ? 'Profit & loss' : 'الأرباح والخسائر', headers: [lang === 'en' ? 'Line' : 'البيان', lang === 'en' ? 'Amount' : 'المبلغ'], rows: [
        [lang === 'en' ? 'Gross revenue' : 'إجمالي الإيراد', money2(p.gross_revenue_cents)],
        [lang === 'en' ? 'VAT' : 'ضريبة', money2(p.vat_cents)],
        [lang === 'en' ? 'Revenue ex-VAT' : 'إيراد بدون ضريبة', money2(p.revenue_ex_vat_cents)],
        [lang === 'en' ? 'Cost of goods' : 'تكلفة المبيعات', money2(p.cogs_cents)],
        [lang === 'en' ? 'Gross profit' : 'ربح إجمالي', money2(p.gross_profit_cents)],
        [lang === 'en' ? 'Expenses' : 'مصروفات', money2(p.expenses_cents)],
        [lang === 'en' ? 'Net profit' : 'صافي الربح', money2(p.net_profit_cents)],
        [lang === 'en' ? 'Food cost %' : 'نسبة تكلفة الطعام', `${p.food_cost_pct}%`],
      ] };
    }
    default:
      return null;
  }
}

function qrCart(ctx) {
  try {
    const raw = ctx.req.headers.cookie || '';
    const m = raw.match(/(?:^|;\s*)qrcart=([^;]+)/);
    if (!m) return { tableId: null, items: {} };
    return JSON.parse(decodeURIComponent(m[1]));
  } catch { return { tableId: null, items: {} }; }
}

export default [
  // ---------- customers ----------
  {
    method: 'GET', path: '/customers', perm: 'customers.view',
    handler: (ctx) => ({ html: customersPage(ctx, { customers: customersSvc.customers(ctx.db, ctx.tenant.id, ctx.query.get('q') || '') }) }),
  },
  {
    method: 'POST', path: '/customers', perm: 'customers.manage',
    handler: (ctx) => {
      customersSvc.saveCustomer(ctx.db, ctx.tenant.id, { ...ctx.body, credit_limit_cents: parseMoney(ctx.body.credit_limit) });
      return { redirect: '/customers', msg: flash('تمت إضافة العميل', 'Customer added') };
    },
  },
  {
    method: 'GET', path: '/customers/:id', perm: 'customers.view',
    handler: (ctx) => {
      const cust = customersSvc.customer(ctx.db, ctx.tenant.id, Number(ctx.params.id));
      if (!cust) return { html: 'not found', status: 404 };
      return {
        html: customerPage(ctx, {
          customer: cust, ledger: customersSvc.statement(ctx.db, cust.id),
          aging: customersSvc.receivablesAging(ctx.db, ctx.tenant.id),
        }),
      };
    },
  },
  {
    method: 'POST', path: '/customers/:id/pay', perm: 'customers.manage',
    handler: (ctx) => {
      const shift = shiftsSvc.currentShift(ctx.db, ctx.branchId);
      customersSvc.receivePayment(ctx.db, {
        tenant: ctx.tenant, customerId: Number(ctx.params.id), amountCents: parseMoney(ctx.body.amount),
        method: ctx.body.method || 'cash', note: ctx.body.note || '', userId: ctx.user.id, shiftId: shift?.id ?? null,
      });
      return { redirect: `/customers/${ctx.params.id}`, msg: flash('تم التحصيل', 'Payment recorded') };
    },
  },

  // ---------- expenses ----------
  {
    method: 'GET', path: '/expenses', perm: 'expenses.view',
    handler: (ctx) => {
      const { from, to } = range(ctx);
      return {
        html: expensesPage(ctx, {
          expenses: expensesSvc.expenses(ctx.db, ctx.tenant.id, { from, to, limit: 300 }),
          summary: expensesSvc.expenseSummary(ctx.db, ctx.tenant.id, from, to),
          from, to, branches: ctx.branches, branchId: ctx.branchId,
        }),
      };
    },
  },
  {
    method: 'POST', path: '/expenses', perm: 'expenses.manage',
    handler: (ctx) => {
      expensesSvc.createExpense(ctx.db, {
        tenant: ctx.tenant, branchId: Number(ctx.body.branch_id) || ctx.branchId, category: ctx.body.category,
        description: ctx.body.description || '', amountCents: parseMoney(ctx.body.amount), method: ctx.body.method || 'cash',
        userId: ctx.user.id,
      });
      return { redirect: '/expenses', msg: flash('تم تسجيل المصروف', 'Expense recorded') };
    },
  },

  // ---------- shifts ----------
  {
    method: 'GET', path: '/shifts', perm: 'shifts.view',
    handler: (ctx) => ({
      html: shiftsPage(ctx, {
        shifts: shiftsSvc.shifts(ctx.db, ctx.tenant.id, { branchId: ctx.user.role === 'owner' ? null : ctx.branchId }),
        openShift: shiftsSvc.currentShift(ctx.db, ctx.branchId), branches: ctx.branches, branchId: ctx.branchId,
      }),
    }),
  },
  {
    method: 'POST', path: '/shifts/open', perm: 'shifts.manage',
    handler: (ctx) => {
      const id = shiftsSvc.openShift(ctx.db, {
        tenant: ctx.tenant, branchId: Number(ctx.body.branch_id) || ctx.branchId,
        userId: ctx.user.id, openingFloatCents: parseMoney(ctx.body.opening_float),
      });
      return { redirect: `/shifts/${id}`, msg: flash('تم فتح الوردية', 'Shift opened') };
    },
  },
  {
    method: 'GET', path: '/shifts/:id', perm: 'shifts.view',
    handler: (ctx) => {
      const shift = ctx.db.get('SELECT * FROM shifts WHERE id = ? AND tenant_id = ?', Number(ctx.params.id), ctx.tenant.id);
      if (!shift) return { html: 'not found', status: 404 };
      return { html: shiftPage(ctx, { shift, summary: shiftsSvc.cashSummary(ctx.db, shift.id) }) };
    },
  },
  {
    method: 'POST', path: '/shifts/:id/close', perm: 'shifts.manage',
    handler: (ctx) => {
      const res = shiftsSvc.closeShift(ctx.db, {
        tenant: ctx.tenant, shiftId: Number(ctx.params.id), countedCents: parseMoney(ctx.body.counted),
        userId: ctx.user.id, note: ctx.body.note || '',
      });
      const msg = res.variance === 0
        ? flash('الوردية اتقفلت والدرج مطابق', 'Shift closed and the drawer matches')
        : flash(`الوردية اتقفلت. الفرق ${money(res.variance)}`, `Shift closed. The difference is ${money(res.variance)}`);
      return { redirect: `/shifts/${ctx.params.id}`, msg, type: res.variance === 0 ? 'ok' : 'info' };
    },
  },
  {
    method: 'POST', path: '/shifts/:id/movement', perm: 'shifts.manage',
    handler: (ctx) => {
      shiftsSvc.addCashMovement(ctx.db, {
        tenant: ctx.tenant, shiftId: Number(ctx.params.id), kind: ctx.body.kind,
        amountCents: parseMoney(ctx.body.amount), reason: ctx.body.reason || '', userId: ctx.user.id,
      });
      return { redirect: `/shifts/${ctx.params.id}`, msg: flash('تم التسجيل', 'Recorded') };
    },
  },
  {
    method: 'GET', path: '/shifts/:id/z', perm: 'shifts.view',
    handler: (ctx) => {
      const shift = ctx.db.get('SELECT * FROM shifts WHERE id = ? AND tenant_id = ?', Number(ctx.params.id), ctx.tenant.id);
      if (!shift) return { html: 'not found', status: 404 };
      return { html: zReportPage(ctx, { shift, summary: shiftsSvc.cashSummary(ctx.db, shift.id) }) };
    },
  },

  // ---------- reports ----------
  {
    method: 'GET', path: '/reports', perm: 'reports.daily',
    handler: (ctx) => {
      const { from, to } = range(ctx);
      const dash = {
        sales: reports.rangeSales(ctx.db, ctx.tenant.id, from, to),
        returns: reports.rangeReturns(ctx.db, ctx.tenant.id, from, to),
        expenses: reports.rangeExpenses(ctx.db, ctx.tenant.id, from, to).total,
        pnl: reports.pnl(ctx.db, ctx.tenant.id, from, to),
      };
      return { html: reportsPage(ctx, { from, to, dash }) };
    },
  },
  {
    method: 'GET', path: '/reports/:name', perm: 'reports.daily',
    handler: (ctx) => {
      const { from, to } = range(ctx);
      const name = ctx.params.name;
      if (name === 'payables' || name === 'receivables' || name === 'pnl' || name === 'stock' || name === 'items' || name === 'staff') {
        if (!can(ctx.user.role, 'reports.view')) return { html: layout(ctx, '403', `<div class="flash err">${t(ctx.lang, 'مش مسموح', 'Not allowed')}</div>`), status: 403 };
      }
      const data = reportData(ctx.db, ctx.tenant.id, name, from, to, ctx.lang);
      if (!data) return { html: 'not found', status: 404 };
      if (ctx.query.get('format') === 'csv') {
        const csv = toCsv(data.rows.map((r) => Object.fromEntries(r.map((v, i) => [`c${i}`, v]))), data.headers.map((h, i) => ({ label: h, key: `c${i}` })));
        return { csv: { filename: `${name}-${from}-${to}.csv`, content: csv } };
      }
      return { html: reportPage(ctx, { name, title: data.title, from, to, headers: data.headers, rows: data.rows, note: data.note || '', totals: true }) };
    },
  },

  // ---------- gift cards ----------
  {
    method: 'GET', path: '/giftcards', perm: 'customers.manage',
    handler: (ctx) => ({
      html: giftCardsPage(ctx, {
        cards: giftcards.cards(ctx.db, ctx.tenant.id),
        customers: customersSvc.customers(ctx.db, ctx.tenant.id),
        expiring: giftcards.expiringSoon(ctx.db, ctx.tenant.id, 30),
      }),
    }),
  },
  {
    method: 'POST', path: '/giftcards', perm: 'customers.manage',
    handler: (ctx) => {
      const card = giftcards.issueCard(ctx.db, {
        tenant: ctx.tenant, amountCents: parseMoney(ctx.body.amount),
        customerId: ctx.body.customer_id ? Number(ctx.body.customer_id) : null,
        note: ctx.body.note || '', userId: ctx.user.id,
      });
      return { redirect: '/giftcards', msg: flash(`الكارت: ${card.code}`, `Card: ${card.code}`) };
    },
  },

  {
    method: 'POST', path: '/giftcards/:id/topup', perm: 'customers.manage',
    handler: (ctx) => {
      const bal = giftcards.topUp(ctx.db, { tenantId: ctx.tenant.id, cardId: Number(ctx.params.id), amountCents: parseMoney(ctx.body.amount), userId: ctx.user.id });
      return { redirect: '/giftcards', msg: flash(`الرصيد بقى ${(bal / 100).toFixed(2)}`, `Balance is now ${(bal / 100).toFixed(2)}`) };
    },
  },

  // ---------- time clock ----------
  {
    method: 'GET', path: '/timeclock',
    handler: (ctx) => {
      if (ctx.user.role === 'customer') return { html: layout(ctx, '403', `<div class="flash err">${t(ctx.lang, 'مش مسموح', 'Not allowed')}</div>`), status: 403 };
      const day = localDate(new Date().toISOString(), ctx.tenant.timezone);
      const canSeeAll = can(ctx.user.role, 'reports.daily');
      return {
        html: timeclockPage(ctx, {
          open: timeclock.openEntry(ctx.db, ctx.user.id),
          today: timeclock.todayFor(ctx.db, ctx.tenant, ctx.user.id),
          hours: canSeeAll ? timeclock.hoursReport(ctx.db, ctx.tenant.id, addDays(day, -13), day) : [],
          openNow: canSeeAll ? timeclock.openNow(ctx.db, ctx.tenant.id) : [],
          canSeeAll,
        }),
      };
    },
  },
  {
    method: 'POST', path: '/timeclock/in', 
    handler: (ctx) => {
      timeclock.clockIn(ctx.db, { tenant: ctx.tenant, branchId: ctx.branchId, userId: ctx.user.id, note: ctx.body.note || '' });
      return { redirect: '/timeclock', msg: flash('تم تسجيل الحضور', 'Clocked in') };
    },
  },
  {
    method: 'POST', path: '/timeclock/out',
    handler: (ctx) => {
      timeclock.clockOut(ctx.db, { userId: ctx.user.id });
      return { redirect: '/timeclock', msg: flash('تم تسجيل الانصراف', 'Clocked out') };
    },
  },

  // ---------- e-invoice export ----------
  {
    method: 'GET', path: '/einvoice', perm: 'reports.view',
    handler: (ctx) => {
      const { from, to } = range(ctx);
      const docs = einvoice.buildDocuments(ctx.db, ctx.tenant, from, to);
      const sums = einvoice.totals(docs);
      const format = ctx.query.get('format');
      if (format === 'json') {
        return { json: einvoice.exportPayload(docs, { tenant: ctx.tenant, from, to, lang: ctx.lang }) };
      }
      if (format === 'csv') {
        const rows = docs.map((d) => ({
          demo_export: 'yes - synthetic data, not submitted to the ETA',
          invoice: d.internalID, date: d.dateTimeIssued, customer: d.receiver.name, customer_tax: d.receiver.id,
          net: d.totalSalesAmount.toFixed(2), service: d.totalServiceAmount.toFixed(2),
          vat: d.totalTaxAmount.toFixed(2), total: d.totalAmount.toFixed(2),
        }));
        return {
          csv: {
            filename: `demo-einvoice-${from}-${to}.csv`,
            content: toCsv(rows, [
              { label: 'demo_export', key: 'demo_export' },
              { label: 'invoice', key: 'invoice' }, { label: 'date', key: 'date' }, { label: 'customer', key: 'customer' },
              { label: 'customer_tax', key: 'customer_tax' }, { label: 'net', key: 'net' }, { label: 'service', key: 'service' },
              { label: 'vat', key: 'vat' }, { label: 'total', key: 'total' },
            ]),
          },
        };
      }
      const mismatched = docs.filter((d) => !d.reconciliation.total_matches
        || !d.reconciliation.lines_match_net || !d.reconciliation.lines_match_tax || !d.reconciliation.lines_match_service);
      const salesTotal = ctx.db.get(
        "SELECT COALESCE(SUM(total_cents),0) AS t FROM sales WHERE tenant_id = ? AND business_date BETWEEN ? AND ? AND status = 'paid'",
        ctx.tenant.id, from, to,
      ).t;
      return {
        html: einvoicePage(ctx, { docs, sums, from, to, mismatched, salesTotal }),
      };
    },
  },

  // ---------- the week in numbers ----------
  {
    method: 'GET', path: '/weekly', perm: 'reports.view',
    handler: (ctx) => {
      const today = localDate(new Date().toISOString(), ctx.tenant.timezone);
      const to = /^\d{4}-\d{2}-\d{2}$/.test(ctx.query.get('to') || '') ? ctx.query.get('to') : today;
      const from = /^\d{4}-\d{2}-\d{2}$/.test(ctx.query.get('from') || '') ? ctx.query.get('from') : addDays(to, -6);
      return {
        html: weeklyPage(ctx, {
          data: reports.weeklySummary(ctx.db, ctx.tenant, { from, to, branchId: null }),
          from, to,
        }),
      };
    },
  },

  // ---------- branch against branch ----------
  {
    method: 'GET', path: '/branches/compare', perm: 'reports.view',
    handler: (ctx) => {
      const today = localDate(new Date().toISOString(), ctx.tenant.timezone);
      const month = /^\d{4}-\d{2}$/.test(ctx.query.get('month') || '') ? ctx.query.get('month') : targetsSvc.monthOf(today);
      const range = targetsSvc.monthRange(month);
      const months = [];
      for (let i = 0; i < 6; i++) {
        const d = new Date(`${month}-01T00:00:00Z`);
        d.setUTCMonth(d.getUTCMonth() - i);
        months.push(d.toISOString().slice(0, 7));
      }
      return {
        html: branchComparePage(ctx, {
          data: reports.branchCompare(ctx.db, ctx.tenant, range.from, range.to),
          month, from: range.from, to: range.to, months,
        }),
      };
    },
  },

  // ---------- monthly targets ----------
  {
    method: 'GET', path: '/targets', perm: 'reports.view',
    handler: (ctx) => {
      const branchId = ctx.user.role === 'owner' && ctx.query.get('branch')
        ? Number(ctx.query.get('branch')) : ctx.branchId;
      const month = /^\d{4}-\d{2}$/.test(ctx.query.get('month') || '')
        ? ctx.query.get('month') : targetsSvc.monthOf(localDate(new Date().toISOString(), ctx.tenant.timezone));
      return {
        html: targetsPage(ctx, {
          branches: ctx.branches, branchId, month,
          target: targetsSvc.get(ctx.db, ctx.tenant.id, branchId, month),
          progress: targetsSvc.progress(ctx.db, ctx.tenant, branchId, month),
        }),
      };
    },
  },
  {
    method: 'POST', path: '/targets', perm: 'reports.view',
    handler: (ctx) => {
      const branchId = Number(ctx.body.branch_id) || ctx.branchId;
      try {
        targetsSvc.set(ctx.db, {
          tenant: ctx.tenant, branchId, month: ctx.body.month,
          salesCents: parseMoney(ctx.body.sales || '0'),
          foodCostPct: ctx.body.food_cost_pct, labourPct: ctx.body.labour_pct,
          userId: ctx.user.id,
        });
        return { redirect: `/targets?month=${ctx.body.month}&branch=${branchId}`, msg: flash('الهدف اتحفظ', 'Target saved') };
      } catch (e) {
        return { redirect: '/targets?type=err', msg: errorText(e, ctx.lang) };
      }
    },
  },

  // ---------- CSV import ----------
  {
    method: 'GET', path: '/import', perm: 'menu.manage',
    handler: (ctx) => ({ html: importPage(ctx, { kind: ctx.query.get('kind') === 'stock' ? 'stock' : 'menu' }) }),
  },
  {
    method: 'POST', path: '/import/preview', perm: 'menu.manage',
    handler: (ctx) => {
      const kind = ctx.body.kind === 'stock' ? 'stock' : 'menu';
      const csv = String(ctx.body.csv || '');
      const preview = csv.trim() ? importer.preview(ctx.db, ctx.tenant.id, kind, csv) : null;
      return { html: importPage(ctx, { kind, preview, csv }) };
    },
  },
  {
    method: 'POST', path: '/import/commit', perm: 'menu.manage',
    handler: (ctx) => {
      const kind = ctx.body.kind === 'stock' ? 'stock' : 'menu';
      try {
        const res = importer.commit(ctx.db, {
          tenant: ctx.tenant, branchId: ctx.branchId, kind, text: String(ctx.body.csv || ''),
          updateExisting: ctx.body.update_existing === '1', userId: ctx.user.id,
        });
        return {
          redirect: '/import',
          msg: `created ${res.created}, updated ${res.updated}, skipped ${res.skipped}`,
        };
      } catch (e) {
        return { redirect: `/import?type=err`, msg: errorText(e, ctx.lang) };
      }
    },
  },

  // ---------- bookings & waitlist ----------
  {
    method: 'GET', path: '/reservations', perm: 'tables.manage',
    handler: (ctx) => {
      const today = localDate(new Date().toISOString(), ctx.tenant.timezone);
      const date = isDate(ctx.query.get('date')) ? ctx.query.get('date') : today;
      return {
        html: reservationsPage(ctx, {
          date, today,
          reservations: reservations.list(ctx.db, ctx.tenant.id, ctx.branchId, date),
          waitlist: reservations.waitlist(ctx.db, ctx.tenant.id, ctx.branchId),
          stats: reservations.waitlistStats(ctx.db, ctx.tenant, ctx.branchId),
          tables: salesSvc.tables(ctx.db, ctx.tenant.id, ctx.branchId),
          weekAhead: reservations.week(ctx.db, ctx.tenant.id, ctx.branchId, date, addDays(date, 6)),
          prev: addDays(date, -1), next: addDays(date, 1),
        }),
      };
    },
  },
  {
    method: 'POST', path: '/reservations', perm: 'tables.manage',
    handler: (ctx) => {
      const date = ctx.body.date || localDate(new Date().toISOString(), ctx.tenant.timezone);
      try {
        reservations.create(ctx.db, {
          tenant: ctx.tenant, branchId: ctx.branchId, name: ctx.body.name, phone: ctx.body.phone || '',
          partySize: ctx.body.party_size, date, time: ctx.body.time,
          tableId: ctx.body.table_id || null, note: ctx.body.note || '', userId: ctx.user.id,
        });
        return { redirect: `/reservations?date=${date}`, msg: flash('الحجز اتسجل', 'Booking saved') };
      } catch (e) {
        return { redirect: `/reservations?date=${date}&type=err`, msg: errorText(e, ctx.lang) };
      }
    },
  },
  {
    method: 'POST', path: '/reservations/:id/status', perm: 'tables.manage',
    handler: (ctx) => {
      const row = reservations.setStatus(ctx.db, { tenant: ctx.tenant, id: Number(ctx.params.id), status: ctx.body.status, userId: ctx.user.id });
      return { redirect: `/reservations?date=${row.date}`, msg: flash('اتحدّث', 'Updated') };
    },
  },
  {
    method: 'POST', path: '/reservations/:id/table', perm: 'tables.manage',
    handler: (ctx) => {
      const row = reservations.assignTable(ctx.db, { tenant: ctx.tenant, id: Number(ctx.params.id), tableId: ctx.body.table_id, userId: ctx.user.id });
      const rec = ctx.db.get('SELECT date FROM reservations WHERE id = ?', Number(ctx.params.id));
      return { redirect: `/reservations?date=${rec.date}`, msg: flash(`الطاولة ${row.code}`, `Table ${row.code}`) };
    },
  },
  {
    method: 'POST', path: '/waitlist', perm: 'tables.manage',
    handler: (ctx) => {
      try {
        reservations.addToWaitlist(ctx.db, {
          tenant: ctx.tenant, branchId: ctx.branchId, name: ctx.body.name, phone: ctx.body.phone || '',
          partySize: ctx.body.party_size, quotedMinutes: ctx.body.quoted_minutes, userId: ctx.user.id,
        });
        return { redirect: '/reservations', msg: flash('اتضاف لقائمة الانتظار', 'Added to the waitlist') };
      } catch (e) {
        return { redirect: '/reservations?type=err', msg: errorText(e, ctx.lang) };
      }
    },
  },
  {
    method: 'POST', path: '/waitlist/:id/status', perm: 'tables.manage',
    handler: (ctx) => {
      reservations.waitlistStatus(ctx.db, { tenant: ctx.tenant, id: Number(ctx.params.id), status: ctx.body.status, userId: ctx.user.id });
      return { redirect: '/reservations', msg: flash('اتحدّث', 'Updated') };
    },
  },

  // ---------- staff rota ----------
  {
    method: 'GET', path: '/rota', perm: 'shifts.view',
    handler: (ctx) => {
      const today = localDate(new Date().toISOString(), ctx.tenant.timezone);
      const start = rota.weekStart(isDate(ctx.query.get('start')) ? ctx.query.get('start') : today);
      const days = rota.weekDays(start);
      const entries = rota.entriesBetween(ctx.db, ctx.tenant.id, days[0], days[6]);
      return {
        html: rotaPage(ctx, {
          start, days, today,
          people: rota.staff(ctx.db, ctx.tenant.id),
          grid: rota.grid(entries, days),
          coverage: rota.coverage(ctx.db, ctx.tenant, days, entries),
          planned: rota.plannedVsActual(ctx.db, ctx.tenant, days[0], days[6]),
          prevStart: addDays(start, -7), nextStart: addDays(start, 7),
        }),
      };
    },
  },
  {
    method: 'POST', path: '/rota', perm: 'shifts.manage',
    handler: (ctx) => {
      const start = rota.weekStart(ctx.body.work_date || localDate(new Date().toISOString(), ctx.tenant.timezone));
      try {
        rota.addEntry(ctx.db, {
          tenant: ctx.tenant, branchId: ctx.branchId, userId: ctx.body.user_id, workDate: ctx.body.work_date,
          start: ctx.body.start, end: ctx.body.end, note: ctx.body.note || '',
        });
        return { redirect: `/rota?start=${start}`, msg: flash('الوردية اتضافت', 'Shift added') };
      } catch (e) {
        return { redirect: `/rota?start=${start}&type=err`, msg: errorText(e, ctx.lang) };
      }
    },
  },
  {
    method: 'POST', path: '/rota/copy', perm: 'shifts.manage',
    handler: (ctx) => {
      const toStart = rota.weekStart(ctx.body.to_start);
      const res = rota.copyWeek(ctx.db, {
        tenant: ctx.tenant, branchId: ctx.branchId,
        fromStart: rota.weekStart(ctx.body.from_start), toStart,
      });
      const msg = res.skipped.length
        ? flash(`اتنسخ ${res.created} وردية، و${res.skipped.length} ما اتنقلوش (تعارض): ${res.skipped.slice(0, 3).join(' | ')}`, `${res.created} shift(s) copied, ${res.skipped.length} skipped (conflict): ${res.skipped.slice(0, 3).join(' | ')}`)
        : flash(`اتنسخ ${res.created} وردية`, `${res.created} shift(s) copied`);
      return { redirect: `/rota?start=${toStart}${res.skipped.length ? '&type=err' : ''}`, msg };
    },
  },
  {
    method: 'POST', path: '/rota/:id/delete', perm: 'shifts.manage',
    handler: (ctx) => {
      const row = rota.deleteEntry(ctx.db, { tenant: ctx.tenant, id: Number(ctx.params.id) });
      return { redirect: `/rota?start=${rota.weekStart(row.work_date)}`, msg: flash('الوردية اتشالت', 'Shift removed') };
    },
  },

  // ---------- data library ----------
  {
    method: 'GET', path: '/library', perm: 'library.view',
    handler: (ctx) => ({ html: libraryPage(ctx, { entries: searchLibrary(ctx.query.get('q') || ''), query: ctx.query.get('q') || '' }) }),
  },
  {
    method: 'GET', path: '/library/:id', perm: 'library.view',
    handler: (ctx) => {
      const rawId = ctx.params.id;
      if (rawId.endsWith('.csv')) {
        const entry = findEntry(rawId.replace(/\.csv$/, ''));
        if (!entry) return { html: 'not found', status: 404 };
        const params = {};
        for (const p of entry.params || []) params[p.name] = ctx.query.get(`p_${p.name}`) ?? p.default ?? '';
        const result = runEntry(ctx.db, entry, params);
        return { csv: { filename: `${entry.id}.csv`, content: entryCsv(entry, result) } };
      }
      const entry = findEntry(rawId);
      if (!entry) return { html: 'not found', status: 404 };
      const params = {};
      for (const p of entry.params || []) params[p.name] = ctx.query.get(`p_${p.name}`) ?? p.default ?? '';
      let result = null; let error = '';
      try { result = runEntry(ctx.db, entry, params); } catch (e) { error = errorText(e, ctx.lang); }
      return { html: libraryEntryPage(ctx, { entry, result, error, params }) };
    },
  },

  // ---------- diagram ----------
  {
    method: 'GET', path: '/diagram', perm: 'diagram.view',
    handler: (ctx) => ({ html: diagramPage(ctx) }),
  },

  // ---------- settings & users ----------
  {
    method: 'GET', path: '/settings', perm: 'settings.manage',
    handler: (ctx) => ({
      html: settingsPage(ctx, {
        tenant: ctx.tenant, branches: ctx.branches,
        usersCount: ctx.db.get('SELECT COUNT(*) AS n FROM users WHERE tenant_id = ?', ctx.tenant.id).n,
      }),
    }),
  },
  {
    method: 'POST', path: '/settings', perm: 'settings.manage',
    handler: (ctx) => {
      ctx.db.run(
        'UPDATE tenants SET name=?, name_en=?, currency=?, tax_rate=?, service_rate=?, tax_number=?, receipt_footer=?, idle_lock_minutes=? WHERE id=?',
        ctx.body.name, ctx.body.name_en || '', ctx.body.currency || 'EGP', Number(ctx.body.tax_rate) || 0,
        Number(ctx.body.service_rate) || 0, ctx.body.tax_number || '', ctx.body.receipt_footer || '',
        Math.max(0, Math.min(240, Number(ctx.body.idle_lock_minutes ?? 15) || 0)), ctx.tenant.id,
      );
      return { redirect: '/settings', msg: flash('تم الحفظ', 'Saved') };
    },
  },
  {
    method: 'POST', path: '/branches', perm: 'settings.manage',
    handler: (ctx) => {
      const r = ctx.db.run('INSERT INTO branches (tenant_id, code, name, name_en, address, phone) VALUES (?,?,?,?,?,?)',
        ctx.tenant.id, ctx.body.code, ctx.body.name, ctx.body.name_en || '', ctx.body.address || '', ctx.body.phone || '');
      const branchId = Number(r.lastInsertRowid);
      ctx.db.run('INSERT INTO warehouses (tenant_id, branch_id, code, name, name_en, kind) VALUES (?,?,?,?,?,?)',
        ctx.tenant.id, branchId, `${ctx.body.code}-MAIN`, 'المخزن الرئيسي', 'Main store', 'main');
      ctx.db.run('INSERT INTO warehouses (tenant_id, branch_id, code, name, name_en, kind) VALUES (?,?,?,?,?,?)',
        ctx.tenant.id, branchId, `${ctx.body.code}-KITCHEN`, 'مخزن المطبخ', 'Kitchen store', 'kitchen');
      return { redirect: '/settings', msg: flash('تمت إضافة الفرع ومخازنه', 'Branch and its warehouses added') };
    },
  },
  {
    method: 'GET', path: '/users', perm: 'users.manage',
    handler: (ctx) => ({
      html: usersPage(ctx, {
        users: ctx.db.all(
          `SELECT u.*, b.name AS branch_name FROM users u LEFT JOIN branches b ON b.id = u.branch_id
            WHERE u.tenant_id = ? ORDER BY u.role, u.name`, ctx.tenant.id),
        branches: ctx.branches,
      }),
    }),
  },
  {
    method: 'POST', path: '/users', perm: 'users.manage',
    handler: (ctx) => {
      createUser(ctx.db, {
        tenantId: ctx.tenant.id, branchId: ctx.body.branch_id ? Number(ctx.body.branch_id) : ctx.branchId,
        name: ctx.body.name, email: ctx.body.email, password: ctx.body.password, role: ctx.body.role,
      });
      return { redirect: '/users', msg: flash('تمت إضافة المستخدم', 'User added') };
    },
  },
  {
    method: 'POST', path: '/users/:id/rate', perm: 'users.manage',
    handler: (ctx) => {
      const cents = Math.max(0, Math.round(parseMoney(ctx.body.hourly_rate || '0')));
      const from = isDate(ctx.body.effective_from)
        ? ctx.body.effective_from
        : localDate(new Date().toISOString(), ctx.tenant.timezone);
      const userId = Number(ctx.params.id);
      // the rate is effective-dated: history stays as it was, so last month's
      // labour percentage does not move when a wage changes today
      ctx.db.run(
        `INSERT INTO user_rates (tenant_id, user_id, effective_from, rate_cents, created_at) VALUES (?,?,?,?,?)
         ON CONFLICT (user_id, effective_from) DO UPDATE SET rate_cents = excluded.rate_cents`,
        ctx.tenant.id, userId, from, cents, now(),
      );
      const today = localDate(new Date().toISOString(), ctx.tenant.timezone);
      const current = ctx.db.get(
        'SELECT rate_cents FROM user_rates WHERE user_id = ? AND effective_from <= ? ORDER BY effective_from DESC LIMIT 1',
        userId, today,
      );
      ctx.db.run('UPDATE users SET hourly_rate_cents = ? WHERE id = ? AND tenant_id = ?', current?.rate_cents ?? 0, userId, ctx.tenant.id);
      return { redirect: '/users', msg: flash(`أجر الساعة ${(cents / 100).toFixed(2)} من ${from}`, `Hourly rate ${(cents / 100).toFixed(2)} from ${from}`) };
    },
  },
  {
    method: 'POST', path: '/users/:id/role', perm: 'users.manage',
    handler: (ctx) => {
      const id = Number(ctx.params.id);
      if (id === ctx.user.id) throw new Error(JSON.stringify(flash('مش تقدر تغيّر دورك انت', 'You cannot change your own role')));
      setRole(ctx.db, id, ctx.body.role);
      return { redirect: '/users', msg: flash('تم تغيير الدور', 'Role changed') };
    },
  },
  {
    method: 'GET', path: '/audit', perm: 'audit.view',
    handler: (ctx) => ({
      html: auditPage(ctx, {
        rows: ctx.db.all(
          `SELECT a.*, u.name AS user_name FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
            WHERE a.tenant_id = ? ORDER BY a.id DESC LIMIT 300`, ctx.tenant.id),
      }),
    }),
  },
  {
    method: 'GET', path: '/backup', perm: 'settings.manage',
    handler: (ctx) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maeda-'));
      const file = path.join(dir, `maeda-backup-${localDate(new Date().toISOString(), ctx.tenant.timezone)}.db`);
      ctx.db.exec(`VACUUM INTO '${file.replaceAll("'", "''")}'`);
      return { file, filename: path.basename(file) };
    },
  },

  // ---------- customer portal ----------
  {
    method: 'GET', path: '/portal', perm: 'portal.use',
    handler: (ctx) => {
      const cust = ctx.db.get('SELECT * FROM customers WHERE id = ?', ctx.user.customer_id);
      if (!cust) return { html: layout(ctx, '—', `<p>${t(ctx.lang, 'الحساب غير مربوط بعميل', 'This account is not linked to a customer')}</p>`), status: 400 };
      const salesRows = ctx.db.all("SELECT * FROM sales WHERE customer_id = ? AND status = 'paid' ORDER BY id DESC LIMIT 50", cust.id);
      return {
        html: portalPage(ctx, {
          customer: cust, sales: salesRows,
          ledger: customersSvc.statement(ctx.db, cust.id),
          balance: customersSvc.balance(ctx.db, cust.id),
        }),
      };
    },
  },
  {
    method: 'GET', path: '/portal/orders/:id', perm: 'portal.use',
    handler: (ctx) => {
      const sale = ctx.db.get('SELECT * FROM sales WHERE id = ? AND customer_id = ?', Number(ctx.params.id), ctx.user.customer_id);
      if (!sale) return { html: 'not found', status: 404 };
      return { html: portalOrderPage(ctx, { sale, lines: salesSvc.saleLines(ctx.db, sale.id) }) };
    },
  },

  // ---------- public QR menu ----------
  {
    method: 'GET', path: '/m/:token', public: true,
    handler: (ctx) => {
      const table = salesSvc.tableByQr(ctx.db, ctx.params.token);
      if (!table) return { html: layout(ctx, '—', `<p>${t(ctx.lang, 'الطاولة مش موجودة', 'Table not found')}</p>`), status: 404 };
      const tenant = ctx.db.get('SELECT * FROM tenants WHERE id = ?', table.tenant_id);
      const cart = qrCart(ctx);
      const items = catalog.listMenu(ctx.db, tenant.id, {});
      const groupsByItem = new Map();
      for (const it of items) {
        const groups = catalog.optionGroups(ctx.db, it.id);
        if (groups.length) groupsByItem.set(String(it.id), groups);
      }
      const entries = Object.values(cart.items || {});
      const lines = entries.map((e) => {
        const item = items.find((i) => String(i.id) === String(e.itemId));
        if (!item) return null;
        const opts = (e.options || []).map((id) => ctx.db.get('SELECT * FROM menu_option_items WHERE id = ?', id)).filter(Boolean);
        const extra = opts.reduce((a, o) => a + o.price_cents, 0);
        return {
          qty: e.qty, name: `${item.name}${opts.length ? ` (${opts.map((o) => o.name).join('، ')})` : ''}`,
          line_total_cents: (item.price_cents + extra) * e.qty,
        };
      }).filter(Boolean);
      const total = lines.reduce((a, l) => a + l.line_total_cents, 0);
      return {
        html: qrMenuPage({ ...ctx, tenant, lang: ctx.query.get('lang') === 'en' ? 'en' : 'ar' }, {
          table, categories: catalog.listCategories(ctx.db, tenant.id, true), items, cart: lines, total,
          message: ctx.query.get('msg') || '', groupsByItem,
        }),
      };
    },
  },
  {
    method: 'POST', path: '/m/:token/add', public: true,
    handler: (ctx) => {
      const table = salesSvc.tableByQr(ctx.db, ctx.params.token);
      if (!table) throw new Error('table not found');
      const cart = qrCart(ctx);
      cart.items = cart.items || {};
      const itemId = String(ctx.body.menu_item_id);
      const options = [].concat(ctx.body.option_items || []).map(Number).filter(Boolean).sort((a, b) => a - b);
      const key = `${itemId}|${options.join(',')}`;
      const existing = cart.items[key] || { itemId: Number(itemId), options, qty: 0 };
      existing.qty += 1;
      cart.items[key] = existing;
      const cookie = `qrcart=${encodeURIComponent(JSON.stringify(cart))}; Path=/; Max-Age=7200; SameSite=Lax`;
      return { redirect: `/m/${ctx.params.token}`, headers: { 'set-cookie': cookie } };
    },
  },
  {
    method: 'POST', path: '/m/:token/send', public: true,
    handler: (ctx) => {
      const table = salesSvc.tableByQr(ctx.db, ctx.params.token);
      if (!table) throw new Error('table not found');
      const tenant = ctx.db.get('SELECT * FROM tenants WHERE id = ?', table.tenant_id);
      const cart = qrCart(ctx);
      const entries = Object.values(cart.items || {});
      if (!entries.length) return { redirect: `/m/${ctx.params.token}`, msg: flash('السلة فاضية', 'The cart is empty') };
      const saleId = salesSvc.createOrder(ctx.db, {
        tenant, branchId: table.branch_id, channel: 'qr', tableId: table.id,
        note: `${ctx.body.name || ''} ${ctx.body.note || ''}`.trim(), userId: null,
      });
      const skipped = [];
      for (const e of entries) {
        try {
          salesSvc.addLine(ctx.db, {
            tenant, saleId, menuItemId: Number(e.itemId), qty: e.qty,
            options: (e.options || []).map((id) => ({ optionItemId: Number(id) })),
          });
        } catch (err) {
          skipped.push(`${e.itemId}: ${err.message}`);
        }
      }
      if (!ctx.db.get('SELECT COUNT(*) AS n FROM sale_lines WHERE sale_id = ?', saleId).n) {
        salesSvc.voidOrder(ctx.db, { tenant, saleId, reason: 'QR order with no valid lines' });
      }
      const cookie = 'qrcart=; Path=/; Max-Age=0; SameSite=Lax';
      const msg = skipped.length
        ? flash('بعض الأصناف محتاجة اختيار (حجم/سواء) — ابعت الطلب تاني واختارها', 'Some items need a choice (size/doneness); send the order again and pick them')
        : flash('وصل طلبك للمطبخ، استمتع', 'Your order reached the kitchen. Enjoy');
      return { redirect: `/m/${ctx.params.token}`, msg, type: skipped.length ? 'err' : 'ok', headers: { 'set-cookie': cookie } };
    },
  },
];

import { esc, money, fmtDateTime, fmtDate } from '../util.js';
import { can, canAny } from '../auth.js';

export function t(lang, ar, en) {
  return lang === 'en' ? en : ar;
}

export function layout(ctx, title, body, opts = {}) {
  const { lang, user, tenant } = ctx;
  const dir = lang === 'en' ? 'ltr' : 'rtl';
  const nav = user ? navFor(ctx) : '';
  // A flash message can be a plain string or an { ar, en } pair, so a message
  // written in a route still follows the interface language.
  const flashValue = ctx.flash && typeof ctx.flash === 'object' ? (lang === 'en' ? ctx.flash.en : ctx.flash.ar) : ctx.flash;
  const flash = flashValue ? `<div class="flash ${esc(ctx.flashType || 'ok')}">${esc(flashValue)}</div>` : '';
  return `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} — ${esc(lang === 'en' ? (tenant?.name_en || tenant?.name || 'Maeda') : (tenant?.name || 'مائدة'))}</title>
<link rel="stylesheet" href="/public/tailwind.css">
${user && !ctx.demo ? `<meta name="idle-lock" content="${Number(tenant?.idle_lock_minutes ?? 15)}">` : ''}
${opts.print ? '<link rel="stylesheet" href="/public/print.css">' : ''}
</head>
<body class="bg-bg text-ink font-sans antialiased ${opts.wide ? 'wide' : ''} ${opts.bodyClass || ''}"${opts.unsaved ? ` data-unsaved="${esc(opts.unsavedNote || t(lang, 'في طلب مفتوح فيه أصناف لسه ما اتحسبتش. لو قفلت الشاشة الأصناف دي هتفضل في الطلب.', 'This bill has items that are not paid yet. If you close the window the items stay on the open bill.'))}"` : ''}>
${user ? `<header class="topbar no-print">
  <div class="brand"><a href="/">${lang === 'en' ? 'Maeda' : 'مائدة'}<span class="dot"></span></a></div>
  <nav>${nav}</nav>
  <div class="me">
    <span class="who">${esc(user.name)} · ${esc(user.role)}</span>
    <a class="lang" href="?lang=${lang === 'en' ? 'ar' : 'en'}">${lang === 'en' ? 'العربية' : 'English'}</a>
    <form method="post" action="/logout" class="inline">${csrfField(ctx)}<button class="link">${t(lang, 'خروج', 'Sign out')}</button></form>
  </div>
</header>` : ''}
<main class="mx-auto max-w-[1180px] px-4 pb-12 pt-4">
${flash}
<h1 class="page-title">${esc(title)}</h1>
${body}
</main>
${opts.print ? '' : `<footer class="foot no-print">${lang === 'en' ? 'Maeda Restaurant OS' : 'مائدة — نظام إدارة المطاعم'}</footer>`}
<script src="/public/app.js"></script>
</body></html>`;
}

function navFor(ctx) {
  const { lang, user } = ctx;
  const items = [
    ['/', t(lang, 'الرئيسية', 'Home'), true],
    ['/pos', t(lang, 'الكاشير', 'POS'), can(user.role, 'pos.use')],
    ['/orders', t(lang, 'الطلبات', 'Orders'), can(user.role, 'orders.view')],
    ['/tables', t(lang, 'الطاولات', 'Tables'), canAny(user.role, ['tables.manage', 'pos.use'])],
    ['/kitchen', t(lang, 'المطبخ', 'Kitchen'), can(user.role, 'kds.use')],
    ['/menu', t(lang, 'المنيو', 'Menu'), can(user.role, 'menu.manage')],
    ['/import', t(lang, 'استيراد', 'Import'), can(user.role, 'menu.manage')],
    ['/stock', t(lang, 'المخزون', 'Stock'), can(user.role, 'stock.view')],
    ['/purchases', t(lang, 'المشتريات', 'Purchases'), can(user.role, 'purchases.view')],
    ['/suppliers', t(lang, 'الموردين', 'Suppliers'), can(user.role, 'suppliers.view')],
    ['/customers', t(lang, 'العملاء', 'Customers'), can(user.role, 'customers.view')],
    ['/giftcards', t(lang, 'كروت الهدايا', 'Gift cards'), can(user.role, 'customers.manage')],
    ['/expenses', t(lang, 'المصروفات', 'Expenses'), canAny(user.role, ['expenses.view', 'expenses.manage'])],
    ['/shifts', t(lang, 'الورديات', 'Shifts'), canAny(user.role, ['shifts.view', 'shifts.manage'])],
    ['/timeclock', t(lang, 'الحضور', 'Time clock'), user.role !== 'customer'],
    ['/reports', t(lang, 'التقارير', 'Reports'), canAny(user.role, ['reports.view', 'reports.daily'])],
    ['/library', t(lang, 'مكتبة التقارير', 'Data library'), can(user.role, 'library.view')],
    ['/einvoice', t(lang, 'الإيصال الإلكتروني', 'E-invoice'), can(user.role, 'reports.view')],
    ['/targets', t(lang, 'الأهداف', 'Targets'), can(user.role, 'reports.view')],
    ['/weekly', t(lang, 'ملخص الأسبوع', 'Weekly'), can(user.role, 'reports.view')],
    ['/branches/compare', t(lang, 'فرع مقابل فرع', 'Branches'), can(user.role, 'reports.view')],
    ['/rota', t(lang, 'جدول الورديات', 'Rota'), can(user.role, 'shifts.view')],
    ['/reservations', t(lang, 'الحجوزات', 'Bookings'), can(user.role, 'tables.manage')],
    ['/diagram', t(lang, 'خريطة النظام', 'How it works'), can(user.role, 'diagram.view')],
    ['/users', t(lang, 'المستخدمين', 'Users'), can(user.role, 'users.manage')],
    ['/settings', t(lang, 'الإعدادات', 'Settings'), can(user.role, 'settings.manage')],
  ];
  return items.filter(([, , show]) => show).map(([href, label]) => `<a href="${href}">${esc(label)}</a>`).join('');
}

export function csrfField(ctx) {
  return `<input type="hidden" name="_csrf" value="${esc(ctx.csrf || '')}">`;
}

export function card(title, body, opts = {}) {
  return `<section class="card ${opts.class || ''}">
  ${title ? `<h2>${title}</h2>` : ''}
  ${body}
</section>`;
}

export function stat(label, value, sub = '') {
  return `<div class="stat"><div class="label">${esc(label)}</div><div class="value">${value}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
}

export function table(headers, rows, opts = {}) {
  // the empty state follows the interface language unless a caller passes one
  const empty = opts.empty ?? (opts.lang === 'en' ? 'No data' : 'لا يوجد بيانات');
  const head = headers.map((h) => `<th>${typeof h === 'string' ? esc(h) : (h && typeof h === 'object' && 'raw' in h ? h.raw : h)}</th>`).join('');
  const body = rows.length
    ? rows.map((r) => `<tr>${r.map((c) => `<td>${c === null || c === undefined ? '' : c}</td>`).join('')}</tr>`).join('')
    : `<tr><td colspan="${headers.length}" class="empty">${esc(empty)}</td></tr>`;
  return `<div class="table-wrap"><table>${`<thead><tr>${head}</tr></thead>`}<tbody>${body}</tbody></table></div>`;
}

export function moneyCell(cents, cls = '') {
  return `<span class="num ${cls}">${money(cents)}</span>`;
}

export function badge(text, kind = '') {
  return `<span class="badge ${kind}">${esc(text)}</span>`;
}

export const STATUS_LABELS = {
  open: { ar: 'مفتوح', en: 'Open', kind: 'warn' },
  paid: { ar: 'مدفوع', en: 'Paid', kind: 'ok' },
  void: { ar: 'ملغي', en: 'Void', kind: 'bad' },
  ordered: { ar: 'أمر شراء', en: 'Ordered', kind: 'warn' },
  received: { ar: 'تم الاستلام', en: 'Received', kind: 'ok' },
  canceled: { ar: 'ملغي', en: 'Canceled', kind: 'bad' },
  sent: { ar: 'مرسل', en: 'Sent', kind: 'warn' },
  draft: { ar: 'مسودة', en: 'Draft', kind: '' },
  free: { ar: 'فاضية', en: 'Free', kind: 'ok' },
  occupied: { ar: 'مشغولة', en: 'Occupied', kind: 'warn' },
  reserved: { ar: 'محجوزة', en: 'Reserved', kind: '' },
  cleaning: { ar: 'تنظيف', en: 'Cleaning', kind: '' },
  new: { ar: 'جديد', en: 'New', kind: 'warn' },
  preparing: { ar: 'بيتحضر', en: 'Preparing', kind: 'warn' },
  ready: { ar: 'جاهز', en: 'Ready', kind: 'ok' },
  served: { ar: 'اتقدم', en: 'Served', kind: '' },
  pay_in: { ar: 'إيداع', en: 'Pay in', kind: '' },
  pay_out: { ar: 'سحب', en: 'Pay out', kind: '' },
  cash: { ar: 'كاش', en: 'Cash' },
  card: { ar: 'فيزا', en: 'Card' },
  wallet: { ar: 'محفظة', en: 'Wallet' },
  credit: { ar: 'آجل', en: 'Credit' },
  gift: { ar: 'كارت هدية', en: 'Gift card' },
  dine_in: { ar: 'صالة', en: 'Dine-in' },
  takeaway: { ar: 'تيك أواي', en: 'Takeaway' },
  delivery: { ar: 'دليفري', en: 'Delivery' },
  qr: { ar: 'QR', en: 'QR' },
};

export function statusBadge(status, lang) {
  const s = STATUS_LABELS[status] || { ar: status, en: status };
  return badge(lang === 'en' ? s.en : s.ar, s.kind || '');
}

export function select(name, options, selected, opts = {}) {
  const optHtml = options.map((o) => {
    const value = typeof o === 'object' ? o.value : o;
    const label = typeof o === 'object' ? (o.label) : o;
    return `<option value="${esc(value)}" ${String(value) === String(selected ?? '') ? 'selected' : ''}>${esc(label)}</option>`;
  }).join('');
  return `<select name="${esc(name)}" ${opts.required ? 'required' : ''}>${opts.placeholder ? `<option value="">${esc(opts.placeholder)}</option>` : ''}${optHtml}</select>`;
}

export function dateRangeForm(ctx, action, from, to) {
  const lang = ctx.lang;
  return `<form method="get" action="${action}" class="range no-print">
    <label>${t(lang, 'من', 'From')} <input type="date" name="from" value="${esc(from)}"></label>
    <label>${t(lang, 'إلى', 'To')} <input type="date" name="to" value="${esc(to)}"></label>
    <button class="btn">${t(lang, 'اعرض', 'Show')}</button>
    <a class="btn ghost" href="${action}?from=${esc(from)}&to=${esc(to)}&format=csv">CSV</a>
  </form>`;
}

export function printHead(ctx, title, sub = '') {
  return `<div class="print-head"><div class="ph-brand">${esc(ctx.tenant.name)}</div><div class="ph-title">${esc(title)}</div><div class="ph-sub">${esc(sub || fmtDateTime(new Date().toISOString(), ctx.tenant.timezone))}</div></div>`;
}

export { esc, money, fmtDateTime, fmtDate };

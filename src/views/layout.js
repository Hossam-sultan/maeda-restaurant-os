import { esc, money, fmtDateTime, fmtDate } from '../util.js';
import { can, canAny } from '../auth.js';

export function t(lang, ar, en) {
  return lang === 'en' ? en : ar;
}

export function layout(ctx, title, body, opts = {}) {
  const { lang, user, tenant } = ctx;
  const dir = lang === 'en' ? 'ltr' : 'rtl';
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
<link rel="stylesheet" href="/public/nav.css">
${user && !ctx.demo ? `<meta name="idle-lock" content="${Number(tenant?.idle_lock_minutes ?? 15)}">` : ''}
${opts.print ? '<link rel="stylesheet" href="/public/print.css">' : ''}
</head>
<body class="bg-bg text-ink font-sans antialiased ${opts.wide ? 'wide' : ''} ${opts.bodyClass || ''}"${opts.unsaved ? ` data-unsaved="${esc(opts.unsavedNote || t(lang, 'في طلب مفتوح فيه أصناف لسه ما اتحسبتش. لو قفلت الشاشة الأصناف دي هتفضل في الطلب.', 'This bill has items that are not paid yet. If you close the window the items stay on the open bill.'))}"` : ''}>
${user ? `<header class="appbar no-print">
  <div class="brand"><a href="/">${lang === 'en' ? 'Maeda' : 'مائدة'}<span class="dot"></span></a></div>
  ${branchChip(ctx)}
  <span class="spacer"></span>
  <div class="me">
    <span class="who">${esc(user.name)} · ${esc(user.role)}</span>
    <a class="lang" href="?lang=${lang === 'en' ? 'ar' : 'en'}">${lang === 'en' ? 'العربية' : 'English'}</a>
    <form method="post" action="/logout" class="inline">${csrfField(ctx)}<button class="link">${t(lang, 'خروج', 'Sign out')}</button></form>
  </div>
  <button type="button" class="sheet-open" data-sheet-open aria-label="${esc(t(lang, 'القائمة', 'Menu'))}">☰ ${t(lang, 'القائمة', 'Menu')}</button>
</header>` : ''}
<div class="shell">
${user && !opts.print ? `<aside class="rail no-print">${railHtml(ctx)}</aside>` : ''}
<main class="main">
<div class="mx-auto max-w-[1180px] px-4 pb-12 pt-4">
${flash}
<h1 class="page-title">${esc(title)}</h1>
${body}
</div>
</main>
</div>
${user && !opts.print ? bottomHtml(ctx) + sheetHtml(ctx) : ''}
${opts.print ? '' : `<footer class="foot no-print">${lang === 'en' ? 'Maeda Restaurant OS' : 'مائدة — نظام إدارة المطاعم'}</footer>`}
<script src="/public/app.js"></script>
</body></html>`;
}

// Icons for the rail. Small, one stroke weight, the same shapes on every screen
// so a cashier learns them once.
const ICONS = {
  home: 'M3 10.5 12 3l9 7.5V21H3z',
  pos: 'M3 4h18v12H3z M7 20h10',
  orders: 'M5 4h14v16H5z M9 8h6 M9 12h6',
  tables: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  kitchen: 'M4 18h16 M7 18V9a5 5 0 0 1 10 0v9',
  bookings: 'M3 5h18v16H3z M8 3v4 M16 3v4 M3 11h18',
  menu: 'M6 3v18 M12 3v8a4 4 0 0 1-4 4 M18 3c-2 2-2 6 0 8v10',
  import: 'M12 3v12 M7 11l5 5 5-5 M4 21h16',
  stock: 'M3 7l9-4 9 4-9 4z M3 7v10l9 4 9-4V7',
  purchases: 'M4 6h16l-2 10H6z M9 19a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8 M17 19a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8',
  suppliers: 'M8 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M2 20c0-3 3-5 6-5s6 2 6 5 M16 7h6 M19 4v6',
  customers: 'M12 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7 M4 21c0-4 4-6 8-6s8 2 8 6',
  gift: 'M3 8h18v13H3z M3 12h18 M12 8v13 M12 8C9 8 7 6 8 4s4 0 4 4 2-6 4-4-1 4-4 4',
  expenses: 'M6 3h9l4 4v14H6z M9 12h7 M9 16h5',
  shifts: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16 M12 8v5l3 2',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16 M12 7v5h4',
  rota: 'M3 5h18v16H3z M3 10h18 M9 5v16 M15 5v16',
  reports: 'M4 20V6 M10 20V10 M16 20V4 M22 20H2',
  library: 'M4 5h6v14H4z M14 5h6v14h-6z',
  einvoice: 'M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6',
  targets: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16 M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
  weekly: 'M3 5h18v16H3z M7 13l3 3 7-7',
  branches: 'M6 3v18 M18 3v18 M6 12h12',
  users: 'M9 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M3 20c0-3 3-5 6-5s6 2 6 5 M17 11h4 M19 9v4',
  settings: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M19 5l-2 2 M7 17l-2 2',
  diagram: 'M3 3h7v7H3z M14 14h7v7h-7z M10 6h4v11',
  more: 'M4 7h16 M4 12h16 M4 17h16',
};

function icon(name, size = 18) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name] || ''}"/></svg>`;
}

// The navigation, grouped by what the person is doing rather than by table name.
// Every route the app has lives here, once.
function navGroups(ctx) {
  const { lang, user } = ctx;
  const role = user?.role || '';
  return [
    {
      name: t(lang, 'البيع والصالة', 'Selling & floor'),
      items: [
        { href: '/', label: t(lang, 'الرئيسية', 'Home'), icon: 'home', show: true },
        { href: '/pos', label: t(lang, 'الكاشير', 'POS'), icon: 'pos', show: can(role, 'pos.use') },
        { href: '/orders', label: t(lang, 'الطلبات', 'Orders'), icon: 'orders', show: can(role, 'orders.view') },
        { href: '/tables', label: t(lang, 'الطاولات', 'Tables'), icon: 'tables', show: canAny(role, ['tables.manage', 'pos.use']) },
        { href: '/kitchen', label: t(lang, 'المطبخ', 'Kitchen'), icon: 'kitchen', show: can(role, 'kds.use') },
        { href: '/reservations', label: t(lang, 'الحجوزات', 'Bookings'), icon: 'bookings', show: can(role, 'tables.manage') },
      ],
    },
    {
      name: t(lang, 'المخزون والمشتريات', 'Stock & purchasing'),
      items: [
        { href: '/menu', label: t(lang, 'المنيو', 'Menu'), icon: 'menu', show: can(role, 'menu.manage') },
        { href: '/import', label: t(lang, 'استيراد', 'Import'), icon: 'import', show: can(role, 'menu.manage') },
        { href: '/stock', label: t(lang, 'المخزون', 'Stock'), icon: 'stock', show: can(role, 'stock.view') },
        { href: '/purchases', label: t(lang, 'المشتريات', 'Purchases'), icon: 'purchases', show: can(role, 'purchases.view') },
        { href: '/suppliers', label: t(lang, 'الموردين', 'Suppliers'), icon: 'suppliers', show: can(role, 'suppliers.view') },
      ],
    },
    {
      name: t(lang, 'المال والورديات', 'Money & shifts'),
      items: [
        { href: '/customers', label: t(lang, 'العملاء', 'Customers'), icon: 'customers', show: can(role, 'customers.view') },
        { href: '/giftcards', label: t(lang, 'كروت الهدايا', 'Gift cards'), icon: 'gift', show: can(role, 'customers.manage') },
        { href: '/expenses', label: t(lang, 'المصروفات', 'Expenses'), icon: 'expenses', show: canAny(role, ['expenses.view', 'expenses.manage']) },
        { href: '/shifts', label: t(lang, 'الورديات', 'Shifts'), icon: 'shifts', show: canAny(role, ['shifts.view', 'shifts.manage']) },
        { href: '/timeclock', label: t(lang, 'الحضور', 'Time clock'), icon: 'clock', show: role !== 'customer' },
        { href: '/rota', label: t(lang, 'جدول الورديات', 'Rota'), icon: 'rota', show: can(role, 'shifts.view') },
      ],
    },
    {
      name: t(lang, 'التقارير', 'Reports'),
      items: [
        { href: '/reports', label: t(lang, 'التقارير', 'Reports'), icon: 'reports', show: canAny(role, ['reports.view', 'reports.daily']) },
        { href: '/library', label: t(lang, 'مكتبة التقارير', 'Data library'), icon: 'library', show: can(role, 'library.view') },
        { href: '/einvoice', label: t(lang, 'الإيصال الإلكتروني', 'E-invoice'), icon: 'einvoice', show: can(role, 'reports.view') },
        { href: '/targets', label: t(lang, 'الأهداف', 'Targets'), icon: 'targets', show: can(role, 'reports.view') },
        { href: '/weekly', label: t(lang, 'ملخص الأسبوع', 'Weekly'), icon: 'weekly', show: can(role, 'reports.view') },
        { href: '/branches/compare', label: t(lang, 'فرع مقابل فرع', 'Branches'), icon: 'branches', show: can(role, 'reports.view') },
      ],
    },
    {
      name: t(lang, 'الإدارة', 'Admin'),
      items: [
        { href: '/users', label: t(lang, 'المستخدمين', 'Users'), icon: 'users', show: can(role, 'users.manage') },
        { href: '/settings', label: t(lang, 'الإعدادات', 'Settings'), icon: 'settings', show: can(role, 'settings.manage') },
        { href: '/diagram', label: t(lang, 'خريطة النظام', 'How it works'), icon: 'diagram', show: can(role, 'diagram.view') },
      ],
    },
  ]
    .map((g) => ({ ...g, items: g.items.filter((i) => i.show) }))
    .filter((g) => g.items.length);
}

// Which branch the person is looking at, so the rail never leaves them guessing.
function branchChip(ctx) {
  const { lang, branches = [], branchId } = ctx;
  const branch = branches.find((b) => b.id === branchId) || branches[0];
  if (!branch) return '';
  const name = lang === 'en' && branch.name_en ? branch.name_en : branch.name;
  const many = branches.length > 1;
  const inner = `${esc(name)}`;
  return many
    ? `<a class="chip" href="/targets?branch=${branch.id}" title="${esc(t(lang, 'الفرع الحالي', 'Current branch'))}">${inner}</a>`
    : `<span class="chip">${inner}</span>`;
}

function currentPath(ctx) {
  const raw = ctx.req?.url || '/';
  return raw.split('?')[0] || '/';
}

function isActive(path, href) {
  if (href === '/') return path === '/';
  return path === href || path.startsWith(`${href}/`);
}

function railHtml(ctx) {
  const path = currentPath(ctx);
  return navGroups(ctx).map((group) => `<div class="sect">${esc(group.name)}</div>`
    + group.items.map((item) => `<a href="${item.href}"${isActive(path, item.href) ? ' class="active"' : ''} title="${esc(item.label)}">${icon(item.icon)}<span>${esc(item.label)}</span></a>`).join('')).join('');
}

function sheetHtml(ctx) {
  const { lang } = ctx;
  const path = currentPath(ctx);
  return `<div class="sheet" id="nav-sheet">
    <div class="box">
      <div class="top"><b>${lang === 'en' ? 'Menu' : 'القائمة'}</b><button type="button" data-sheet-close>${t(lang, 'إغلاق ✕', 'Close ✕')}</button></div>
      ${navGroups(ctx).map((group) => `<h3>${esc(group.name)}</h3><div class="grid">`
        + group.items.map((item) => `<a href="${item.href}"${isActive(path, item.href) ? ' class="active"' : ''}>${icon(item.icon, 16)}${esc(item.label)}</a>`).join('')
        + '</div>').join('')}
    </div>
  </div>`;
}

// The four destinations a phone user reaches for, plus everything else.
function bottomHtml(ctx) {
  const { lang } = ctx;
  const path = currentPath(ctx);
  const primary = [
    { href: '/', label: t(lang, 'الرئيسية', 'Home'), icon: 'home' },
    { href: '/pos', label: t(lang, 'الكاشير', 'POS'), icon: 'pos' },
    { href: '/orders', label: t(lang, 'الطلبات', 'Orders'), icon: 'orders' },
    { href: '/stock', label: t(lang, 'المخزون', 'Stock'), icon: 'stock' },
  ].filter((item) => navGroups(ctx).some((g) => g.items.some((i) => i.href === item.href)));
  return `<nav class="bottombar no-print">
    ${primary.map((item) => `<a href="${item.href}"${isActive(path, item.href) ? ' class="active"' : ''}>${icon(item.icon, 20)}<span>${esc(item.label)}</span></a>`).join('')}
    <button type="button" data-sheet-open>${icon('more', 20)}<span>${t(lang, 'المزيد', 'More')}</span></button>
  </nav>`;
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

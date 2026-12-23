import { esc, money, fmtDate, fmtDateTime } from '../util.js';
import { layout, card, stat, table, statusBadge, t, csrfField, select, badge } from './layout.js';
import { ROLES } from '../auth.js';
import { CHANNELS } from '../services/sales.js';
import { RES_STATUS } from '../services/reservations.js';

export function settingsPage(ctx, { tenant, branches, usersCount }) {
  const lang = ctx.lang;
  return layout(ctx, t(lang, 'الإعدادات', 'Settings'), `
    ${card(t(lang, 'بيانات المطعم', 'Restaurant profile'), `<form method="post" action="/settings" class="row">${csrfField(ctx)}
      <div class="field"><label>${t(lang, 'الاسم بالعربي', 'Name (AR)')}</label><input name="name" value="${esc(tenant.name)}" required></div>
      <div class="field"><label>${t(lang, 'الاسم بالإنجليزي', 'Name (EN)')}</label><input name="name_en" value="${esc(tenant.name_en)}" dir="ltr"></div>
      <div class="field small"><label>${t(lang, 'العملة', 'Currency')}</label><input name="currency" value="${esc(tenant.currency)}"></div>
      <div class="field small"><label>${t(lang, 'ضريبة %', 'VAT %')}</label><input name="tax_rate" value="${tenant.tax_rate}"></div>
      <div class="field small"><label>${t(lang, 'خدمة %', 'Service %')}</label><input name="service_rate" value="${tenant.service_rate}"></div>
      <div class="field"><label>${t(lang, 'الرقم الضريبي', 'Tax number')}</label><input name="tax_number" value="${esc(tenant.tax_number)}" dir="ltr"></div>
      <div class="field"><label>${t(lang, 'آخر سطر في الفاتورة', 'Receipt footer')}</label><input name="receipt_footer" value="${esc(tenant.receipt_footer)}"></div>
      <div class="field small"><label>${t(lang, 'قفل الشاشة بعد (دقيقة، ٠ = مقفول)', 'Lock screen after (min, 0 = off)')}</label><input name="idle_lock_minutes" value="${Number(tenant.idle_lock_minutes ?? 15)}" dir="ltr"></div>
      <button class="btn">${t(lang, 'حفظ', 'Save')}</button>
    </form>`)}
    ${card(t(lang, 'الفروع', 'Branches'), table(
      [t(lang, 'الكود', 'Code'), t(lang, 'الاسم', 'Name'), t(lang, 'العنوان', 'Address'), t(lang, 'التليفون', 'Phone')],
      branches.map((b) => [esc(b.code), esc(b.name), esc(b.address), esc(b.phone)]),
    ) + `<form method="post" action="/branches" class="row">${csrfField(ctx)}
      <div class="field small"><label>${t(lang, 'كود', 'Code')}</label><input name="code" required></div>
      <div class="field"><label>${t(lang, 'اسم الفرع', 'Branch name')}</label><input name="name" required></div>
      <div class="field"><label>${t(lang, 'العنوان', 'Address')}</label><input name="address"></div>
      <button class="btn">${t(lang, 'ضيف فرع', 'Add branch')}</button></form>`)}
    ${card(t(lang, 'النسخ الاحتياطي', 'Backup'), `<p class="small muted">${t(lang, 'النسخة بتتنزيل كملف قاعدة بيانات كامل وسليم، تقدر تحتفظ بيه أو ترجعه بأمر واحد.', 'The backup downloads a complete, consistent database file you can keep or restore with one command.')}</p>
      <a class="btn" href="/backup">${t(lang, 'نزّل نسخة', 'Download backup')}</a>
      <p class="small muted" style="margin-top:.5rem">${t(lang, 'عدد المستخدمين', 'Users')}: ${usersCount}</p>`)}
  `);
}

export function usersPage(ctx, { users, branches }) {
  const lang = ctx.lang;
  const rows = users.map((u) => [
    esc(u.name), esc(u.email), esc(lang === 'en' ? ROLES[u.role]?.en : ROLES[u.role]?.ar) || esc(u.role), esc(u.branch_name || '-'),
    `<form method="post" action="/users/${u.id}/rate" class="row" style="margin:0">${csrfField(ctx)}
      <input name="hourly_rate" value="${((u.hourly_rate_cents || 0) / 100).toFixed(2)}" dir="ltr" style="width:90px" title="${t(lang, 'أجر الساعة', 'Hourly rate')}">
      <button class="btn sm ghost">${t(lang, 'حفظ', 'Save')}</button></form>`,
    u.active ? badge(t(lang, 'نشط', 'Active'), 'ok') : badge(t(lang, 'موقوف', 'Disabled'), 'bad'),
    `<form method="post" action="/users/${u.id}/role" class="row" style="margin:0">${csrfField(ctx)}
      ${select('role', Object.entries(ROLES).map(([k, v]) => ({ value: k, label: lang === 'en' ? v.en : v.ar })), u.role)}
      <button class="btn sm ghost">${t(lang, 'غيّر', 'Set')}</button></form>`,
  ]);
  return layout(ctx, t(lang, 'المستخدمين', 'Users'), `
    ${card(t(lang, 'المستخدمين والصلاحيات', 'Users & roles'), table(
      [t(lang, 'الاسم', 'Name'), t(lang, 'الإيميل', 'Email'), t(lang, 'الدور', 'Role'), t(lang, 'الفرع', 'Branch'), t(lang, 'أجر الساعة', 'Hourly rate'), t(lang, 'الحالة', 'Status'), ''],
      rows,
    ))}
    ${card(t(lang, 'مستخدم جديد', 'New user'), `<form method="post" action="/users" class="row">${csrfField(ctx)}
      <div class="field"><label>${t(lang, 'الاسم', 'Name')}</label><input name="name" required></div>
      <div class="field"><label>${t(lang, 'الإيميل', 'Email')}</label><input name="email" type="email" required dir="ltr"></div>
      <div class="field small"><label>${t(lang, 'باسورد مبدئي', 'Temp password')}</label><input name="password" required dir="ltr"></div>
      <div class="field small"><label>${t(lang, 'الدور', 'Role')}</label>${select('role', Object.entries(ROLES).filter(([k]) => k !== 'customer').map(([k, v]) => ({ value: k, label: lang === 'en' ? v.en : v.ar })), 'cashier')}</div>
      <div class="field small"><label>${t(lang, 'الفرع', 'Branch')}</label>${select('branch_id', branches.map((b) => ({ value: b.id, label: b.name })), ctx.branchId)}</div>
      <button class="btn">${t(lang, 'ضيف', 'Add')}</button></form>`)}
    ${card(t(lang, 'صلاحيات كل دور', 'What each role can do'), table(
      [t(lang, 'الدور', 'Role'), t(lang, 'الصلاحيات', 'Permissions')],
      Object.entries(ROLES).map(([k, v]) => [esc(lang === 'en' ? v.en : v.ar), `<span class="small">${esc((ctx.perms[k] || []).join(' · '))}</span>`]),
    ))}
  `);
}

export function portalPage(ctx, { customer, sales, ledger, balance }) {
  const lang = ctx.lang;
  const rows = sales.map((s) => [
    `<a href="/portal/orders/${s.id}">${esc(s.number)}</a>`,
    esc(fmtDateTime(s.created_at, ctx.tenant.timezone)),
    `<span class="num">${money(s.total_cents)}</span>`,
    statusBadge(s.status, lang),
  ]);
  const led = ledger.map((l) => [esc(fmtDate(l.business_date)), esc(l.kind), `<span class="num">${money(l.amount_cents)}</span>`]);
  return layout(ctx, t(lang, 'حسابي', 'My account'), `
    <div class="grid stats">
      ${stat(t(lang, 'الرصيد', 'Balance'), money(balance), '', balance > 0 ? 'warn' : 'ok')}
      ${stat(t(lang, 'طلباتي', 'My orders'), String(sales.length))}
      ${stat(t(lang, 'حد الائتمان', 'Credit limit'), money(customer.credit_limit_cents))}
    </div>
    ${card(t(lang, 'طلباتي', 'My orders'), table([t(lang, 'رقم', 'No.'), t(lang, 'التاريخ', 'Date'), t(lang, 'الإجمالي', 'Total'), t(lang, 'الحالة', 'Status')], rows, { empty: t(lang, 'مفيش طلبات', 'No orders yet') }))}
    ${card(t(lang, 'حركة الحساب', 'Account statement'), table([t(lang, 'التاريخ', 'Date'), t(lang, 'النوع', 'Type'), t(lang, 'المبلغ', 'Amount')], led, { empty: '-' }))}
  `);
}

export function portalOrderPage(ctx, { sale, lines }) {
  const lang = ctx.lang;
  return layout(ctx, `${t(lang, 'طلب', 'Order')} ${sale.number}`, card('', `
    <p class="muted">${esc(fmtDateTime(sale.created_at, ctx.tenant.timezone))} · ${statusBadge(sale.status, lang)}</p>
    ${table([t(lang, 'الصنف', 'Item'), t(lang, 'الكمية', 'Qty'), t(lang, 'الإجمالي', 'Total')],
      lines.map((l) => [esc(l.name_snapshot), String(l.qty), money(l.line_total_cents)]))}
    <div class="cart-totals">
      <div class="line"><span>${t(lang, 'قبل الضريبة', 'Subtotal')}</span><span>${money(sale.subtotal_cents)}</span></div>
      <div class="line"><span>${t(lang, 'ضريبة', 'VAT')}</span><span>${money(sale.tax_cents)}</span></div>
      <div class="line grand"><span>${t(lang, 'الإجمالي', 'Total')}</span><span>${money(sale.total_cents)}</span></div>
    </div>`));
}

export function qrMenuPage(ctx, { table, categories, items, cart = [], total = 0, message = '', groupsByItem = new Map() }) {
  const lang = ctx.lang;
  const sections = categories.map((c) => {
    const list = items.filter((i) => i.category_id === c.id);
    if (!list.length) return '';
    return card(esc(lang === 'en' && c.name_en ? c.name_en : c.name), `<div class="pos-grid">
      ${list.map((i) => {
        const groups = groupsByItem.get(String(i.id)) || [];
        return `<div class="pos-item">
        <div class="nm">${esc(lang === 'en' && i.name_en ? i.name_en : i.name)}</div>
        <div class="pr">${money(i.price_cents)}</div>
        <form method="post" action="/m/${table.qr_token}/add">${csrfField(ctx)}
          <input type="hidden" name="menu_item_id" value="${i.id}">
          ${groups.map((g) => `<div class="small">${esc(lang === 'en' && g.name_en ? g.name_en : g.name)}
            <select name="option_items">
              ${g.min_select ? '' : `<option value="">${t(lang, 'بدون', 'None')}</option>`}
              ${g.items.map((o) => `<option value="${o.id}">${esc(lang === 'en' && o.name_en ? o.name_en : o.name)}${o.price_cents ? ` (+${money(o.price_cents)})` : ''}</option>`).join('')}
            </select></div>`).join('')}
          <button class="btn sm">${t(lang, 'ضيف', 'Add')}</button></form>
      </div>`;
      }).join('')}
    </div>`);
  }).join('');
  const cartHtml = cart.length ? `<div class="card"><h2>${t(lang, 'طلبك', 'Your order')}</h2>
    ${cart.map((l) => `<div class="cart-line"><span>${l.qty} × ${esc(l.name)}</span><span class="num">${money(l.line_total_cents)}</span></div>`).join('')}
    <div class="cart-totals"><div class="line grand"><span>${t(lang, 'الإجمالي', 'Total')}</span><span>${money(total)}</span></div></div>
    <form method="post" action="/m/${table.qr_token}/send">${csrfField(ctx)}
      <div class="field" style="margin:.5rem 0"><label>${t(lang, 'اسمك (اختياري)', 'Your name (optional)')}</label><input name="name"></div>
      <div class="field" style="margin:.5rem 0"><label>${t(lang, 'ملاحظة', 'Note')}</label><input name="note"></div>
      <button class="btn" style="width:100%">${t(lang, 'ابعت الطلب للمطبخ', 'Send to kitchen')}</button></form></div>` : '';
  return layout(ctx, `${t(lang, 'منيو', 'Menu')} · ${table.code}`, `
    <p class="muted">${t(lang, 'إنت بتطلب من طاولة', 'Ordering from table')} <b>${esc(table.code)}</b></p>
    ${message ? `<div class="flash ok">${esc(message)}</div>` : ''}
    ${cartHtml}${sections}`);
}

export function timeclockPage(ctx, { open, today, hours, openNow, canSeeAll }) {
  const lang = ctx.lang;
  const fmtHours = (row) => {
    if (!row.clock_out) return t(lang, 'شغال دلوقتي', 'on the clock');
    const mins = Math.round((new Date(row.clock_out) - new Date(row.clock_in)) / 60000);
    return `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}`;
  };
  return layout(ctx, t(lang, 'الحضور والانصراف', 'Time clock'), `
    ${card(t(lang, 'تسجيلي النهاردة', 'My day'), open
      ? `<p>${t(lang, 'مسجل حضور من', 'Clocked in since')} <span dir="ltr">${esc(fmtDateTime(open.clock_in, ctx.tenant.timezone))}</span></p>
         <form method="post" action="/timeclock/out">${csrfField(ctx)}<button class="btn">${t(lang, 'انصراف', 'Clock out')}</button></form>`
      : `<form method="post" action="/timeclock/in" class="row">${csrfField(ctx)}
           <div class="field"><label>${t(lang, 'ملاحظة', 'Note')}</label><input name="note"></div>
           <button class="btn">${t(lang, 'حضور', 'Clock in')}</button></form>`)}
    ${card(t(lang, 'سجلي', 'My entries'), table(
      [t(lang, 'حضور', 'In'), t(lang, 'انصراف', 'Out'), t(lang, 'المدة', 'Duration')],
      today.map((r) => [esc(fmtDateTime(r.clock_in, ctx.tenant.timezone)), r.clock_out ? esc(fmtDateTime(r.clock_out, ctx.tenant.timezone)) : '—', esc(fmtHours(r))]),
      { empty: t(lang, 'مفيش تسجيل النهاردة', 'Nothing today') },
    ))}
    ${canSeeAll ? card(t(lang, 'ساعات العمل — ١٤ يوم', 'Labour hours — 14 days'), table(
      [t(lang, 'الموظف', 'Staff'), t(lang, 'الدور', 'Role'), t(lang, 'مرات', 'Shifts'), t(lang, 'ساعات', 'Hours')],
      hours.map((r) => [esc(r.user_name), esc(r.role), String(r.shifts), String(r.hours)]),
      { empty: t(lang, 'مفيش بيانات', 'No data') },
    )) : ''}
    ${canSeeAll && openNow.length ? card(t(lang, 'على الشغل دلوقتي', 'On the clock now'), table(
      [t(lang, 'الموظف', 'Staff'), t(lang, 'من', 'Since')],
      openNow.map((r) => [esc(r.user_name), esc(fmtDateTime(r.clock_in, ctx.tenant.timezone))]),
    )) : ''}
  `);
}

export function einvoicePage(ctx, { docs, sums, from, to, mismatched = [], salesTotal = null }) {
  const lang = ctx.lang;
  const rows = docs.slice(0, 200).map((d) => [
    `<a href="/orders/${d.saleId}" class="mono">${esc(d.internalID)}</a>`,
    `<span dir="ltr">${esc(fmtDateTime(d.dateTimeIssued, ctx.tenant.timezone))}</span>`,
    esc(d.receiver.name || '—'),
    `<span class="num">${d.totalSalesAmount.toFixed(2)}</span>`,
    `<span class="num">${d.totalServiceAmount.toFixed(2)}</span>`,
    `<span class="num">${d.totalTaxAmount.toFixed(2)}</span>`,
    `<span class="num strong">${d.totalAmount.toFixed(2)}</span>`,
    d.reconciliation.total_matches && d.reconciliation.lines_match_net && d.reconciliation.lines_match_tax && d.reconciliation.lines_match_service
      ? badge(t(lang, 'مظبوط', 'Adds up'), 'ok')
      : badge(t(lang, 'فرق', 'Off'), 'bad'),
  ]);
  const balanced = sums.sales + sums.service + sums.tax === sums.total;
  const dashMatch = salesTotal === null || salesTotal === sums.total;
  return layout(ctx, t(lang, 'ملف الإيصال الإلكتروني', 'E-invoice export'), `
    <div class="alerts">
      <div class="alert warn">${t(lang, 'ده ملف تجريبي ببيانات وهمية من نسخة العرض. مش موقّع ومش مقدّم لمنظومة مصلحة الضرائب — التوقيع والتقديم الفعلي محتاجين شهادة العميل على المنظومة.', 'This is a demo export with synthetic data from the demo build. It is not signed and not submitted to the Egyptian Tax Authority. Signing and submission need the client\'s own ETA certificate.')}</div>
      <div class="alert info">${t(lang, 'الإجمالي = الصافي + الخدمة + الضريبة. الخدمة بتتحسب على الصافي، والضريبة بتتحسب على (الصافي + الخدمة)، عشان كده الصافي + الضريبة لوحدهم ما بيساووش الإجمالي.', 'Total = net + service + VAT. Service is charged on the net, and VAT is charged on net + service, which is why net + VAT alone does not reach the total.')}</div>
      ${balanced ? `<div class="alert ok">${t(lang, 'الأربعة أرقام مظبوطة على مستوى كل فاتورة: سطور الأصناف بتجمع على الصافي والخدمة والضريبة، ومجموع الفواتير بيساوي إجمالي المبيعات في لوحة التحكم.', 'The four figures reconcile on every invoice: line amounts add up to net, service and VAT, and the invoice totals equal the dashboard sales figure.')}</div>`
        : `<div class="alert err">${t(lang, 'فيه فرق في الحساب — راجع الفواتير المعلّمة بـ«فرق».', 'The arithmetic does not close - check the invoices marked Off.')}</div>`}
      ${mismatched.length ? `<div class="alert err">${esc(String(mismatched.length))} ${t(lang, 'فاتورة فيها فرق في السطور أو الإجمالي.', 'invoice(s) with a line or total difference.')}</div>` : ''}
      ${dashMatch ? '' : `<div class="alert err">${t(lang, 'إجمالي الملف مش مطابق لإجمالي المبيعات في لوحة التحكم.', 'The file total does not match the dashboard sales total.')}</div>`}
    </div>
    <div class="grid stats">
      ${stat(t(lang, 'فواتير', 'Invoices'), String(sums.documents))}
      ${stat(t(lang, 'صافي', 'Net'), money(sums.sales))}
      ${stat(t(lang, 'خدمة', 'Service'), money(sums.service))}
      ${stat(t(lang, 'ضريبة', 'VAT'), money(sums.tax))}
      ${stat(t(lang, 'الإجمالي', 'Total'), money(sums.total))}
    </div>
    ${card(t(lang, 'الفواتير', 'Invoices'), table(
      [t(lang, 'رقم', 'Invoice'), t(lang, 'التاريخ', 'Issued'), t(lang, 'العميل', 'Customer'),
        t(lang, 'صافي', 'Net'), t(lang, 'خدمة', 'Service'), t(lang, 'ضريبة', 'VAT'),
        t(lang, 'إجمالي', 'Total'), t(lang, 'الحساب', 'Arithmetic')],
      rows, { empty: t(lang, 'مفيش فواتير في الفترة', 'No invoices in this range') },
    ))}
    <div class="actions">
      <a class="btn" href="/einvoice?from=${esc(from)}&to=${esc(to)}&format=json">${t(lang, 'نزّل JSON (تجريبي)', 'Download JSON (demo)')}</a>
      <a class="btn ghost" href="/einvoice?from=${esc(from)}&to=${esc(to)}&format=csv">${t(lang, 'نزّل CSV (تجريبي)', 'Download CSV (demo)')}</a>
      <a class="btn ghost" href="/einvoice?from=${esc(from)}&to=${esc(to)}&format=json" target="_blank">${t(lang, 'اعرض الملف', 'Open the file')}</a>
    </div>
  `);
}

// i18n-exempt: weekday names used only when the interface is Arabic
const AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const EN_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function dayLabel(dateStr, lang) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  const name = lang === 'en' ? EN_DAYS[d.getUTCDay()] : AR_DAYS[d.getUTCDay()];
  return { name, day: String(d.getUTCDate()).padStart(2, '0'), month: String(d.getUTCMonth() + 1).padStart(2, '0') };
}

export function rotaPage(ctx, { start, days, people, grid, coverage, planned, prevStart, nextStart, today }) {
  const lang = ctx.lang;
  const hoursOf = (list) => list.reduce((a, e) => a + rotaHours(e), 0);
  const rotaHours = (e) => {
    const [sh, sm] = e.start_time.split(':').map(Number);
    const [eh, em] = e.end_time.split(':').map(Number);
    const mins = eh * 60 + em - (sh * 60 + sm);
    return mins > 0 ? mins / 60 : 0;
  };

  const head = [
    t(lang, 'الموظف', 'Employee'),
    ...days.map((d) => {
      const l = dayLabel(d, lang);
      const cls = d === today ? ' class="today"' : '';
      return { raw: `<span${cls}>${esc(l.name)}<br><span class="mono small" dir="ltr">${l.day}/${l.month}</span></span>` };
    }),
    t(lang, 'ساعات', 'Hours'),
  ];

  const rows = people.map((p) => {
    const cells = days.map((d) => {
      const list = grid.find((g) => g.date === d)?.entries.filter((e) => e.user_id === p.id) || [];
      if (!list.length) return `<span class="muted small">—</span>`;
      return list.map((e) => `<div class="rota-chip">
        <span class="mono" dir="ltr">${esc(e.start_time)}–${esc(e.end_time)}</span>
        <form method="post" action="/rota/${e.id}/delete" style="display:inline">${csrfField(ctx)}<button class="link-x" title="${t(lang, 'احذف الوردية', 'Delete this shift')}">✕</button></form>
      </div>`).join('');
    });
    const total = days.reduce((a, d) => a + hoursOf(grid.find((g) => g.date === d)?.entries.filter((e) => e.user_id === p.id) || []), 0);
    const roleLabel = ROLES[p.role]?.[lang] || p.role;
    const sub = p.name.includes(roleLabel) ? '' : `<div class="small muted">${esc(roleLabel)}</div>`;
    return [esc(p.name) + sub, ...cells, `<span class="num">${total.toFixed(1)}</span>`];
  });

  const issues = coverage.filter((c) => c.issues.length);
  const totalPlanned = coverage.reduce((a, c) => a + c.hours, 0);
  const plannedRows = planned.map((r) => [
    esc(r.user_name), esc(ROLES[r.role]?.[lang] || r.role),
    `<span class="num">${r.planned_hours.toFixed(1)}</span>`,
    `<span class="num">${r.actual_hours.toFixed(1)}</span>`,
    `<span class="num ${r.variance_hours < -0.05 ? 'neg' : ''}">${r.variance_hours > 0 ? '+' : ''}${r.variance_hours.toFixed(1)}</span>`,
  ]);

  const l0 = dayLabel(days[0], lang);
  const l6 = dayLabel(days[6], lang);

  return layout(ctx, t(lang, 'جدول الورديات', 'Staff rota'), `
    <div class="actions no-print">
      <a class="btn ghost sm" href="/rota?start=${esc(prevStart)}">${t(lang, '← الأسبوع اللي فات', '← Previous week')}</a>
      <span class="badge">${t(lang, 'الأسبوع', 'Week')}: ${esc(days[0])} → ${esc(days[6])}</span>
      <a class="btn ghost sm" href="/rota?start=${esc(nextStart)}">${t(lang, 'الأسبوع الجاي →', 'Next week →')}</a>
      <form method="post" action="/rota/copy" class="inline">${csrfField(ctx)}
        <input type="hidden" name="from_start" value="${esc(prevStart)}">
        <input type="hidden" name="to_start" value="${esc(start)}">
        <button class="btn sm ghost">${t(lang, 'انسخ الأسبوع اللي فات', 'Copy last week')}</button>
      </form>
    </div>

    ${issues.length ? `<div class="alerts">${issues.map((c) => `<div class="alert warn">${esc(dayLabel(c.date, lang).name)} ${esc(c.date)}: ${esc(c.issues.map((i) => (lang === 'en' ? i.en : i.ar)).join(' · '))}</div>`).join('')}</div>` : `<div class="alerts"><div class="alert ok">${t(lang, 'كل الأيام مغطاة: كاشير ومدير ومطبخ في كل يوم.', 'Every day is covered: a cashier, a manager and kitchen staff.')}</div></div>`}

    <div class="grid stats">
      ${stat(t(lang, 'ساعات مجدولة', 'Planned hours'), totalPlanned.toFixed(1))}
      ${stat(t(lang, 'موظفين', 'Employees'), String(people.length))}
      ${stat(t(lang, 'ورديات', 'Shifts'), String(grid.reduce((a, g) => a + g.entries.length, 0)))}
      ${stat(t(lang, 'أيام ناقصة', 'Days short'), String(issues.length))}
    </div>

    ${card(t(lang, 'الجدول', 'The rota'), `<div class="rota-grid">${table(head, rows, { empty: t(lang, 'مفيش ورديات في الأسبوع ده', 'No shifts this week') })}</div>`)}

    ${card(t(lang, 'ضيف وردية', 'Add a shift'), `<form method="post" action="/rota" class="row">${csrfField(ctx)}
      <div class="field"><label>${t(lang, 'الموظف', 'Employee')}</label>
        ${select('user_id', people.map((p) => ({ value: p.id, label: p.name })), '', { placeholder: t(lang, 'اختار', 'Pick one'), required: true })}</div>
      <div class="field small"><label>${t(lang, 'التاريخ', 'Date')}</label><input type="date" name="work_date" value="${esc(today)}" required></div>
      <div class="field small"><label>${t(lang, 'من', 'From')}</label><input type="time" name="start" value="09:00" required></div>
      <div class="field small"><label>${t(lang, 'لـ', 'To')}</label><input type="time" name="end" value="17:00" required></div>
      <div class="field"><label>${t(lang, 'ملاحظة', 'Note')}</label><input name="note"></div>
      <button class="btn">${t(lang, 'ضيف', 'Add')}</button>
    </form>
    <p class="small muted">${t(lang, 'النظام بيرفض أي وردية متداخلة لنفس الموظف في نفس اليوم.', 'Overlapping shifts for the same employee on the same day are refused.')}</p>`)}

    ${card(t(lang, 'مجدول مقابل فعلي', 'Planned vs actual hours'), table(
      [t(lang, 'الموظف', 'Employee'), t(lang, 'الدور', 'Role'), t(lang, 'مجدول', 'Planned'), t(lang, 'فعلي (بصمة)', 'Actual (clock)'), t(lang, 'الفرق', 'Difference')],
      plannedRows, { empty: t(lang, 'مفيش بيانات حضور في الفترة', 'No clock data in this range') },
    ))}
  `);
}

export function reservationsPage(ctx, { date, reservations, waitlist, stats, tables, weekAhead, prev, next, today }) {
  const lang = ctx.lang;
  const st = (s) => RES_STATUS[s] || { ar: s, en: s, kind: '' };
  const rows = reservations.map((r) => [
    `<span class="mono" dir="ltr">${esc(r.time)}</span>`,
    `${esc(r.name)}${r.phone ? `<div class="small muted" dir="ltr">${esc(r.phone)}</div>` : ''}`,
    `<span class="num">${r.party_size}</span>`,
    esc(r.table_code || '—'),
    badge(lang === 'en' ? st(r.status).en : st(r.status).ar, st(r.status).kind),
    `<div class="actions" style="margin:0;gap:.25rem">
      ${r.status === 'booked' ? `<form method="post" action="/reservations/${r.id}/status" style="margin:0">${csrfField(ctx)}<input type="hidden" name="status" value="seated"><button class="btn sm">${t(lang, 'قعّد', 'Seat')}</button></form>
        <form method="post" action="/reservations/${r.id}/status" style="margin:0">${csrfField(ctx)}<input type="hidden" name="status" value="no_show"><button class="btn sm ghost">${t(lang, 'مجاش', 'No-show')}</button></form>
        <form method="post" action="/reservations/${r.id}/status" style="margin:0">${csrfField(ctx)}<input type="hidden" name="status" value="cancelled"><button class="btn sm ghost">${t(lang, 'ألغي', 'Cancel')}</button></form>` : ''}
      ${r.status === 'booked' && !r.table_code ? `<form method="post" action="/reservations/${r.id}/table" class="inline" style="margin:0">${csrfField(ctx)}
        ${select('table_id', tables.map((x) => ({ value: x.id, label: `${x.code} · ${x.seats}` })), '', { placeholder: t(lang, 'طاولة', 'Table') })}
        <button class="btn sm ghost">${t(lang, 'ظبط', 'Set')}</button></form>` : ''}
    </div>`,
  ]);

  const wl = waitlist.map((w, i) => {
    const waited = Math.max(0, Math.round((Date.now() - new Date(w.created_at)) / 60000));
    const late = w.quoted_minutes && waited > w.quoted_minutes;
    return [
      `<span class="num">${i + 1}</span>`,
      `${esc(w.name)}${w.phone ? `<div class="small muted" dir="ltr">${esc(w.phone)}</div>` : ''}`,
      `<span class="num">${w.party_size}</span>`,
      `<span class="num">${waited}</span>`,
      `<span class="num">${w.quoted_minutes || '—'}</span>`,
      late ? badge(t(lang, 'فات وقته', 'Over'), 'bad') : badge(t(lang, 'مستني', 'Waiting'), 'warn'),
      `<div class="actions" style="margin:0;gap:.25rem">
        <form method="post" action="/waitlist/${w.id}/status" style="margin:0">${csrfField(ctx)}<input type="hidden" name="status" value="seated"><button class="btn sm">${t(lang, 'قعّد', 'Seat')}</button></form>
        <form method="post" action="/waitlist/${w.id}/status" style="margin:0">${csrfField(ctx)}<input type="hidden" name="status" value="left"><button class="btn sm ghost">${t(lang, 'مشي', 'Left')}</button></form>
      </div>`,
    ];
  });

  return layout(ctx, t(lang, 'الحجوزات والانتظار', 'Bookings & waitlist'), `
    <div class="actions no-print">
      <a class="btn ghost sm" href="/reservations?date=${esc(prev)}">← ${t(lang, 'اليوم اللي فات', 'Previous day')}</a>
      <span class="badge">${esc(date)}${date === today ? ` · ${t(lang, 'النهاردة', 'today')}` : ''}</span>
      <a class="btn ghost sm" href="/reservations?date=${esc(next)}">${t(lang, 'اليوم اللي بعده', 'Next day')} →</a>
      <a class="btn ghost sm" href="/reservations?date=${esc(today)}">${t(lang, 'النهاردة', 'Today')}</a>
    </div>

    <div class="grid stats">
      ${stat(t(lang, 'حجوزات اليوم', "Today's bookings"), String(reservations.filter((r) => r.status !== 'cancelled').length))}
      ${stat(t(lang, 'أفراد محجوزين', 'Guests booked'), String(reservations.filter((r) => r.status !== 'cancelled').reduce((a, r) => a + r.party_size, 0)))}
      ${stat(t(lang, 'مجاش', 'No-shows'), String(reservations.filter((r) => r.status === 'no_show').length), '', reservations.some((r) => r.status === 'no_show') ? 'bad' : '')}
      ${stat(t(lang, 'مستنيين دلوقتي', 'Waiting now'), String(stats.waiting), `${stats.guestsWaiting} ${t(lang, 'فرد', 'guests')}`)}
      ${stat(t(lang, 'متوسط الانتظار', 'Average wait'), stats.avgWaitMinutes === null ? '—' : `${stats.avgWaitMinutes} ${t(lang, 'دقيقة', 'min')}`)}
      ${stat(t(lang, 'أطول انتظار', 'Longest wait'), `${stats.longestWaitMinutes} ${t(lang, 'دقيقة', 'min')}`, '', stats.longestWaitMinutes > 30 ? 'warn' : '')}
    </div>

    ${card(t(lang, 'حجوزات اليوم', "The day's bookings"), table(
      [t(lang, 'الوقت', 'Time'), t(lang, 'الاسم', 'Name'), t(lang, 'أفراد', 'Party'), t(lang, 'الطاولة', 'Table'), t(lang, 'الحالة', 'Status'), ''],
      rows, { empty: t(lang, 'مفيش حجوزات في اليوم ده', 'No bookings this day') },
    ))}

    ${card(t(lang, 'احجز', 'Take a booking'), `<form method="post" action="/reservations" class="row">${csrfField(ctx)}
      <input type="hidden" name="date" value="${esc(date)}">
      <div class="field"><label>${t(lang, 'الاسم', 'Name')}</label><input name="name" required></div>
      <div class="field"><label>${t(lang, 'التليفون', 'Phone')}</label><input name="phone" dir="ltr"></div>
      <div class="field small"><label>${t(lang, 'أفراد', 'Party')}</label><input name="party_size" value="2" dir="ltr"></div>
      <div class="field small"><label>${t(lang, 'الوقت', 'Time')}</label><input type="time" name="time" value="20:00" required></div>
      <div class="field small"><label>${t(lang, 'الطاولة', 'Table')}</label>
        ${select('table_id', tables.map((x) => ({ value: x.id, label: `${x.code} · ${x.seats}` })), '', { placeholder: t(lang, 'تلقائي', 'Automatic') })}</div>
      <div class="field"><label>${t(lang, 'ملاحظة', 'Note')}</label><input name="note"></div>
      <button class="btn">${t(lang, 'احجز', 'Book')}</button>
    </form>
    <p class="small muted">${t(lang, 'لو مفيش طاولة متاحة في نفس الوقت، النظام بيدور على أصغر طاولة فاضية تكفي العدد. الحجز بيمسك الطاولة ساعة ونص.', 'If no table is free at that time the system picks the smallest one that fits. A booking holds its table for 90 minutes.')}</p>`)}

    ${card(t(lang, 'قائمة الانتظار', 'The door queue'), table(
      [t(lang, 'الدور', '#'), t(lang, 'الاسم', 'Name'), t(lang, 'أفراد', 'Party'), t(lang, 'مستني (د)', 'Waited (min)'), t(lang, 'قالنا (د)', 'Quoted (min)'), t(lang, 'الحالة', 'Status'), ''],
      wl, { empty: t(lang, 'مفيش حد مستني', 'Nobody waiting') },
    ) + `<form method="post" action="/waitlist" class="row">${csrfField(ctx)}
      <div class="field"><label>${t(lang, 'الاسم', 'Name')}</label><input name="name" required></div>
      <div class="field"><label>${t(lang, 'التليفون', 'Phone')}</label><input name="phone" dir="ltr"></div>
      <div class="field small"><label>${t(lang, 'أفراد', 'Party')}</label><input name="party_size" value="2" dir="ltr"></div>
      <div class="field small"><label>${t(lang, 'الانتظار المتوقع (د)', 'Quoted wait (min)')}</label><input name="quoted_minutes" value="20" dir="ltr"></div>
      <button class="btn">${t(lang, 'ضيف للانتظار', 'Add to queue')}</button>
    </form>`)}

    ${weekAhead.length ? card(t(lang, 'الأسبوع الجاي', 'The week ahead'), table(
      [t(lang, 'اليوم', 'Day'), t(lang, 'حجوزات', 'Bookings'), t(lang, 'أفراد', 'Guests'), t(lang, 'مجاش', 'No-shows')],
      weekAhead.map((w) => [esc(w.date), String(w.bookings), String(w.guests), String(w.no_shows)]),
    )) : ''}
  `);
}

export function importPage(ctx, { kind = 'menu', preview = null, csv = '', done = null }) {
  const lang = ctx.lang;
  // i18n-exempt: sample file contents, not interface text
  const sample = kind === 'menu'
    ? 'name,price,category,name_en,station\nكفتة,180,مشويات,Kofta,grill\nبيبسي,25,مشروبات,Pepsi,bar'
    : 'name,unit,cost,reorder,qty\nلحمة مفرومة,kg,320,10,25\nجبنة شيدر,kg,280,5,12';
  const rows = preview ? preview.parsed.slice(0, 100).map((p) => [
    String(p.line), esc(p.name), esc(p.name_en || ''),
    kind === 'menu' ? money(p.price_cents) : esc(p.unit),
    kind === 'menu' ? esc(p.category) : money(p.cost_cents),
    kind === 'menu' ? esc(p.station) : String(p.qty || 0),
    p.exists ? badge(t(lang, 'موجود', 'exists'), 'warn') : badge(t(lang, 'جديد', 'new'), 'ok'),
  ]) : [];
  return layout(ctx, t(lang, 'استيراد من ملف', 'Import from a file'), `
    ${done ? `<div class="alerts"><div class="alert ok">${t(lang, 'تم', 'Done')}: ${esc(done)}</div></div>` : ''}
    ${card(t(lang, 'استيراد', 'Import'), `<form method="post" action="/import/preview">
      ${csrfField(ctx)}
      <div class="row">
        <div class="field"><label>${t(lang, 'بتستورد إيه؟', 'What are you importing?')}</label>
          ${select('kind', [{ value: 'menu', label: t(lang, 'أصناف المنيو', 'Menu items') }, { value: 'stock', label: t(lang, 'أصناف المخزون', 'Stock items') }], kind)}</div>
      </div>
      <div class="field"><label>${t(lang, 'الصق محتوى الملف هنا', 'Paste the file contents here')}</label>
        <textarea name="csv" rows="10" dir="ltr" style="width:100%;font-family:monospace">${esc(csv || '')}</textarea></div>
      <button class="btn">${t(lang, 'راجع قبل الحفظ', 'Preview before saving')}</button>
      <p class="small muted">${t(lang, 'الأعمدة:', 'Columns:')} <span dir="ltr">${esc(kind === 'menu' ? 'name, price, category, name_en, station' : 'name, unit, cost, reorder, qty')}</span></p>
      <p class="small muted">${t(lang, 'مثال:', 'Example:')}</p>
      <pre class="sql" dir="ltr">${esc(sample)}</pre>
    </form>`)}

    ${preview ? card(t(lang, 'المراجعة', 'Preview'), `
      <div class="grid stats">
        ${stat(t(lang, 'سطور', 'Rows'), String(preview.total))}
        ${stat(t(lang, 'جاهزة', 'Ready'), String(preview.parsed.length), '', 'ok')}
        ${stat(t(lang, 'فيها مشكلة', 'With a problem'), String(preview.errors.length), '', preview.errors.length ? 'bad' : '')}
        ${stat(t(lang, 'موجودة قبل كده', 'Already exist'), String(preview.parsed.filter((p) => p.exists).length))}
      </div>
      ${preview.errors.length ? `<div class="alerts">${preview.errors.slice(0, 20).map((e) => `<div class="alert err">${t(lang, 'سطر', 'Line')} ${e.line}: ${esc(e.message)}</div>`).join('')}</div>` : ''}
      ${table(
        [t(lang, 'سطر', 'Line'), t(lang, 'الاسم', 'Name'), t(lang, 'إنجليزي', 'English'),
          kind === 'menu' ? t(lang, 'السعر', 'Price') : t(lang, 'الوحدة', 'Unit'),
          kind === 'menu' ? t(lang, 'التصنيف', 'Category') : t(lang, 'التكلفة', 'Cost'),
          kind === 'menu' ? t(lang, 'المحطة', 'Station') : t(lang, 'الكمية', 'Qty'),
          t(lang, 'الحالة', 'Status')],
        rows, { empty: t(lang, 'مفيش سطور صالحة', 'No usable rows') },
      )}
      <form method="post" action="/import/commit" class="row" style="margin-top:.6rem">
        ${csrfField(ctx)}
        <input type="hidden" name="kind" value="${esc(kind)}">
        <input type="hidden" name="csv" value="${esc(csv)}">
        <div class="field small"><label>${t(lang, 'لو الصنف موجود', 'If the item exists')}</label>
          ${select('update_existing', [{ value: '0', label: t(lang, 'سيبه زي ما هو', 'Leave it alone') }, { value: '1', label: t(lang, 'حدّثه من الملف', 'Update it from the file') }], '0')}</div>
        <button class="btn" ${preview.errors.length ? 'disabled' : ''}>${t(lang, 'استورد', 'Import')}</button>
      </form>`) : ''}
  `);
}

export function targetsPage(ctx, { branches, branchId, month, progress, target }) {
  const lang = ctx.lang;
  const pct = progress.sales_pct_of_target;
  const bar = pct === null ? '' : `<div style="background:#e5e7eb;border-radius:6px;height:10px;overflow:hidden;margin:.4rem 0">
    <div style="height:10px;width:${Math.min(100, pct)}%;background:${pct >= 100 ? '#15803d' : pct >= 70 ? '#ca8a04' : '#b91c1c'}"></div></div>`;
  return layout(ctx, t(lang, 'الأهداف الشهرية', 'Monthly targets'), `
    ${card(t(lang, 'هدف الشهر', 'This month\'s target'), `<form method="post" action="/targets" class="row">
      ${csrfField(ctx)}
      <div class="field"><label>${t(lang, 'الفرع', 'Branch')}</label>
        ${select('branch_id', branches.map((b) => ({ value: b.id, label: b.name })), branchId)}</div>
      <div class="field small"><label>${t(lang, 'الشهر', 'Month')}</label><input name="month" value="${esc(month)}" dir="ltr" placeholder="2026-12"></div>
      <div class="field small"><label>${t(lang, 'هدف المبيعات', 'Sales target')}</label><input name="sales" value="${target ? (target.sales_cents / 100).toFixed(0) : ''}" dir="ltr"></div>
      <div class="field small"><label>${t(lang, 'أقصى تكلفة طعام %', 'Food cost ceiling %')}</label><input name="food_cost_pct" value="${target ? target.food_cost_pct : 35}" dir="ltr"></div>
      <div class="field small"><label>${t(lang, 'أقصى نسبة عمالة %', 'Labour ceiling %')}</label><input name="labour_pct" value="${target ? target.labour_pct : 25}" dir="ltr"></div>
      <button class="btn">${t(lang, 'احفظ الهدف', 'Save target')}</button>
    </form>
    <p class="small muted">${t(lang, 'الهدف بيتقارن بالواقع كل يوم، ولما أي خط يتعدى بيظهر تنبيه على لوحة التحكم.', 'The target is compared with reality every day, and the dashboard raises a line when one is crossed.')}</p>`)}

    ${target ? card(`${t(lang, 'المسار', 'Pacing')} · ${esc(progress.month)}`, `
      <div class="grid stats">
        ${stat(t(lang, 'المبيعات', 'Sales so far'), money(progress.sales_cents), `${pct}% ${t(lang, 'من الهدف', 'of target')}`, pct >= 100 ? 'ok' : pct >= 70 ? 'warn' : 'bad')}
        ${stat(t(lang, 'على المسار', 'Pacing to'), money(progress.projected_sales_cents), `${progress.elapsed}/${progress.days} ${t(lang, 'يوم', 'days')}`, progress.sales_behind ? 'warn' : 'ok')}
        ${stat(t(lang, 'تكلفة الطعام', 'Food cost'), `${progress.food_cost_pct}%`, `${t(lang, 'الحد', 'ceiling')} ${target.food_cost_pct}%`, progress.food_over ? 'bad' : 'ok')}
        ${stat(t(lang, 'نسبة العمالة', 'Labour'), `${progress.labour_pct}%`, `${t(lang, 'الحد', 'ceiling')} ${target.labour_pct}%`, progress.labour_over ? 'bad' : 'ok')}
      </div>
      ${bar}
      ${progress.food_over || progress.labour_over || progress.sales_behind ? `<div class="alerts">
        ${progress.food_over ? `<div class="alert err">${t(lang, 'تكلفة الطعام عدّت الحد', 'Food cost is over the ceiling')}</div>` : ''}
        ${progress.labour_over ? `<div class="alert err">${t(lang, 'نسبة العمالة عدّت الحد', 'Labour is over the ceiling')}</div>` : ''}
        ${progress.sales_behind ? `<div class="alert warn">${t(lang, 'المبيعات ورا المسار المطلوب للهدف', 'Sales are behind the pace the target needs')}</div>` : ''}
      </div>` : `<div class="alerts"><div class="alert ok">${t(lang, 'كله داخل الحدود', 'Everything is inside its line')}</div></div>`}
    `) : card(t(lang, 'مفيش هدف', 'No target yet'), `<p class="muted">${t(lang, 'حدد هدف الشهر فوق عشان النظام يتابع المسار ويطلع تنبيه.', 'Set a target above so the system can follow the pace and raise an alert.')}</p>`)}
  `);
}

// Branch against branch: the same month side by side, so an owner can see which
// one carries the other and where the money is going.
export function branchComparePage(ctx, { data, month, from, to, months }) {
  const lang = ctx.lang;
  const m = (c) => money(c);
  const pct = (v) => `${v}%`;
  const cell = (v, target, good) => {
    const cls = target ? (good ? 'ok' : 'bad') : '';
    return cls ? `<span class="num ${cls === 'bad' ? 'neg' : ''}">${v}</span>` : `<span class="num">${v}</span>`;
  };
  const rows = data.rows.map((r) => [
    `<a href="/targets?branch=${r.id}&month=${month}">${esc(lang === 'en' && r.name_en ? r.name_en : r.name)}</a>`,
    `<span class="num">${m(r.sales_cents)}</span>`,
    `<span class="num">${r.orders}</span>`,
    `<span class="num">${m(r.avg_ticket_cents)}</span>`,
    cell(pct(r.food_cost_pct), r.target_food_pct, r.food_cost_pct <= r.target_food_pct),
    cell(pct(r.labour_pct), r.target_labour_pct, r.labour_pct <= r.target_labour_pct),
    `<span class="num">${m(r.expenses_cents)}</span>`,
    `<span class="num ${r.net_cents < 0 ? 'neg' : ''}">${m(r.net_cents)}</span>`,
    `<span class="num ${r.net_pct < 0 ? 'neg' : ''}">${pct(r.net_pct)}</span>`,
    r.target_sales_cents ? `<span class="num">${m(r.target_sales_cents)}</span><div class="small muted">${Math.round((r.sales_cents / r.target_sales_cents) * 100)}%</div>` : `<span class="muted small">—</span>`,
  ]);
  const t = data.total;
  rows.push([
    `<strong>${t_('الإجمالي', 'Total')}</strong>`,
    `<strong class="num">${m(t.sales_cents)}</strong>`,
    `<strong class="num">${t.orders}</strong>`,
    `<strong class="num">${m(t.avg_ticket_cents)}</strong>`,
    `<strong class="num">${pct(t.food_cost_pct)}</strong>`,
    `<strong class="num">${pct(t.labour_pct)}</strong>`,
    `<strong class="num">${m(t.expenses_cents)}</strong>`,
    `<strong class="num ${t.net_cents < 0 ? 'neg' : ''}">${m(t.net_cents)}</strong>`,
    `<strong class="num ${t.net_pct < 0 ? 'neg' : ''}">${pct(t.net_pct)}</strong>`,
    '',
  ]);
  function t_(ar, en) { return lang === 'en' ? en : ar; }
  const monthPicker = `<form method="get" action="/branches/compare" class="row no-print">
    <div class="field small"><label>${t_( 'الشهر', 'Month')}</label>
      <select name="month">${months.map((mo) => `<option value="${mo}"${mo === month ? ' selected' : ''}>${mo}</option>`).join('')}</select></div>
    <button class="btn">${t_('اعرض', 'Show')}</button></form>`;
  return layout(ctx, t_('فرع مقابل فرع', 'Branch against branch'), `
    <div class="actions no-print" style="margin-bottom:.8rem">
      <a class="btn ghost sm" href="/targets">${t_('الأهداف', 'Targets')}</a>
      <a class="btn ghost sm" href="/reports/profit">${t_('الأرباح', 'Profit')}</a>
    </div>
    ${monthPicker}
    ${card(`${t_('الفروع', 'Branches')} · \u2066${from} → ${to}\u2069`, table(
      [t_('الفرع', 'Branch'), t_('المبيعات', 'Sales'), t_('أوردرات', 'Orders'), t_('متوسط الفاتورة', 'Avg ticket'),
        t_('تكلفة الأكل', 'Food cost'), t_('العمالة', 'Labour'), t_('مصروفات', 'Expenses'),
        t_('الصافي', 'Net'), t_('هامش الصافي', 'Net %'), t_('الهدف', 'Target')],
      rows, { empty: t_('مفيش فروع', 'No branches') },
    ))}
    <p class="small muted">${t_('الصافي = المبيعات − المرتجعات − تكلفة المكونات − العمالة − المصروفات − الهالك. الأرقام كلها بعد خصم ضريبة القيمة المضافة حيث تنطبق.',
      'Net = sales − returns − ingredient cost − labour − expenses − waste. Targets come from the monthly target page and are compared where they are set.')}</p>
  `);
}

// The Monday-morning page: last seven days against the seven before, then the
// few things that need a decision this week.
export function weeklyPage(ctx, { data, from, to }) {
  const lang = ctx.lang;
  const w = data.thisWeek;
  const p = data.lastWeek;
  const delta = (now, before) => {
    if (!before) return `<span class="small muted">—</span>`;
    const diff = Math.round(((now - before) / before) * 1000) / 10;
    if (!Number.isFinite(diff) || diff === 0) return `<span class="small muted">${t(lang, 'زيها', 'flat')}</span>`;
    return `<span class="small ${diff < 0 ? 'neg' : 'ok'}">${diff > 0 ? '+' : ''}${diff}%</span>`;
  };
  const kpi = (label, value, before, sub = '') => `<div class="stat"><div class="small muted">${label}</div>
    <div class="num" style="font-size:1.5rem;font-weight:700">${value}</div>
    <div>${delta(typeof value === 'string' ? 0 : value, before)} ${sub}</div></div>`;
  return layout(ctx, t(lang, 'ملخص الأسبوع', 'The week in numbers'), `
    <div class="actions no-print" style="margin-bottom:.8rem">
      <a class="btn ghost sm" href="/branches/compare">${t(lang, 'فرع مقابل فرع', 'Branches')}</a>
      <a class="btn ghost sm" href="/reports/profit">${t(lang, 'الأرباح', 'Profit')}</a>
      <button class="btn ghost sm" onclick="window.print()">${t(lang, 'اطبع', 'Print')}</button>
    </div>
    <div class="grid stats">
      <div class="stat"><div class="small muted">${t(lang, 'المبيعات', 'Sales')}</div>
        <div class="num" style="font-size:1.5rem;font-weight:700">${money(w.sales_cents)}</div>
        <div>${delta(w.sales_cents, p.sales_cents)} <span class="small muted">${t(lang, 'عن الأسبوع اللي فات', 'vs last week')}</span></div></div>
      <div class="stat"><div class="small muted">${t(lang, 'أوردرات', 'Orders')}</div>
        <div class="num" style="font-size:1.5rem;font-weight:700">${w.orders}</div>
        <div>${delta(w.orders, p.orders)}</div></div>
      <div class="stat"><div class="small muted">${t(lang, 'متوسط الفاتورة', 'Average ticket')}</div>
        <div class="num" style="font-size:1.5rem;font-weight:700">${money(w.avg_ticket_cents)}</div>
        <div>${delta(w.avg_ticket_cents, p.avg_ticket_cents)}</div></div>
      <div class="stat"><div class="small muted">${t(lang, 'الصافي', 'Net')}</div>
        <div class="num ${w.net_cents < 0 ? 'neg' : ''}" style="font-size:1.5rem;font-weight:700">${money(w.net_cents)}</div>
        <div>${delta(w.net_cents, p.net_cents)} <span class="small muted">${w.net_pct}%</span></div></div>
    </div>
    ${card(`${t(lang, 'الأسبوع', 'Week')} · \u2066${from} → ${to}\u2069`, table(
      [t(lang, '', ''), t(lang, 'الأسبوع', 'This week'), t(lang, 'اللي فات', 'Last week')],
      [
        [t(lang, 'المبيعات', 'Sales'), `<span class="num">${money(w.sales_cents)}</span>`, `<span class="num">${money(p.sales_cents)}</span>`],
        [t(lang, 'تكلفة المكونات', 'Food cost'), `<span class="num">${money(w.cost_cents)} (${w.food_cost_pct}%)</span>`, `<span class="num">${money(p.cost_cents)} (${p.food_cost_pct}%)</span>`],
        [t(lang, 'العمالة', 'Labour'), `<span class="num">${money(w.labour_cents)} (${w.labour_pct}%)</span>`, `<span class="num">${money(p.labour_cents)} (${p.labour_pct}%)</span>`],
        [t(lang, 'مصروفات', 'Expenses'), `<span class="num">${money(w.expenses_cents)}</span>`, `<span class="num">${money(p.expenses_cents)}</span>`],
        [t(lang, 'هالك', 'Waste'), `<span class="num">${money(w.waste_cents)}</span>`, `<span class="num">${money(p.waste_cents)}</span>`],
        [t(lang, 'مرتجعات', 'Returns'), `<span class="num">${money(w.returns_cents)}</span>`, `<span class="num">${money(p.returns_cents)}</span>`],
        [`<strong>${t(lang, 'الصافي', 'Net')}</strong>`, `<strong class="num ${w.net_cents < 0 ? 'neg' : ''}">${money(w.net_cents)}</strong>`, `<strong class="num ${p.net_cents < 0 ? 'neg' : ''}">${money(p.net_cents)}</strong>`],
      ],
    ))}
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:1rem">
      ${card(t(lang, 'أكتر ٥ أصناف مبيعاً', 'Top five items'), table(
        [t(lang, 'الصنف', 'Item'), t(lang, 'كمية', 'Qty'), t(lang, 'إيراد', 'Revenue')],
        data.topItems.map((r) => [esc(r.name), `<span class="num">${r.qty}</span>`, `<span class="num">${money(r.revenue_cents)}</span>`]),
        { empty: t(lang, 'مفيش مبيعات', 'No sales') },
      ))}
      ${card(t(lang, 'محتاج طلب', 'Needs ordering'), table(
        [t(lang, 'الصنف', 'Item'), t(lang, 'الرصيد', 'On hand'), t(lang, 'حد الطلب', 'Reorder at')],
        data.lowStock.slice(0, 8).map((r) => [esc(r.name), `<span class="num">${r.qty} ${esc(r.unit)}</span>`, `<span class="num">${r.reorder_level}</span>`]),
        { empty: t(lang, 'كله فوق الحد', 'Everything above its reorder level') },
      ))}
      ${card(t(lang, 'هالك الأسبوع', 'Waste this week'), table(
        [t(lang, 'الصنف', 'Item'), t(lang, 'كمية', 'Qty'), t(lang, 'تكلفة', 'Cost')],
        data.wasteRows.map((r) => [esc(r.item), `<span class="num">${r.qty}</span>`, `<span class="num">${money(r.cost_cents)}</span>`]),
        { empty: t(lang, 'مفيش هالك مسجل', 'Nothing recorded') },
      ))}
      ${card(t(lang, 'جرد الأسبوع', 'Counts this week'), table(
        [t(lang, 'المخزن', 'Warehouse'), t(lang, 'الفرق', 'Difference')],
        data.counts.map((r) => [`<a href="/stock/counts/${r.id}">${esc(r.warehouse || '')}</a>`,
          `<span class="num ${r.variance_cents < 0 ? 'neg' : ''}">${money(r.variance_cents)}</span>`]),
        { empty: t(lang, 'مفيش جرد', 'No counts') },
      ))}
    </div>
  `);
}

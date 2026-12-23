import { esc, money, fmtDateTime, fmtDate, localDate } from '../util.js';
import { layout, card, stat, table, statusBadge, t, csrfField } from './layout.js';
import { can, canAny } from '../auth.js';

function sparkline(trend, lang) {
  if (!trend.length) return '';
  const w = 720; const h = 120; const pad = 8;
  const max = Math.max(...trend.map((d) => d.total), 1);
  const step = trend.length > 1 ? (w - pad * 2) / (trend.length - 1) : 0;
  const pts = trend.map((d, i) => {
    const x = pad + i * step;
    const y = h - pad - (d.total / max) * (h - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  const area = `${pad},${h - pad} ${pts} ${w - pad},${h - pad}`;
  const last = trend[trend.length - 1];
  return `<div class="spark">
    <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${lang === 'en' ? 'Sales trend' : 'اتجاه المبيعات'}">
      <polygon points="${area}" fill="#e8f2ec"/>
      <polyline points="${pts}" fill="none" stroke="#157347" stroke-width="2.5" stroke-linejoin="round"/>
    </svg>
    <div class="spark-labels"><span>${esc(fmtDate(trend[0].day, 'UTC'))}</span><span class="muted">${lang === 'en' ? 'peak' : 'أعلى يوم'}: ${money(max)}</span><span>${esc(fmtDate(last.day, 'UTC'))} · ${money(last.total)}</span></div>
  </div>`;
}

function bars(rows, { label, value, lang, money: isMoney = true, total = null }) {
  const sum = total ?? rows.reduce((a, r) => a + r[value], 0);
  if (!rows.length) return `<p class="muted small">${lang === 'en' ? 'No data' : 'مفيش بيانات'}</p>`;
  return `<div class="barlist">${rows.map((r) => {
    const pct = sum ? Math.round((r[value] / sum) * 100) : 0;
    return `<div class="barrow"><span class="bl">${esc(label(r))}</span><span class="bar"><span style="width:${pct}%"></span></span><span class="bv num">${isMoney ? money(r[value]) : r[value]}${pct ? ` <em>${pct}%</em>` : ''}</span></div>`;
  }).join('')}</div>`;
}

const CH_LABEL = { dine_in: { ar: 'صالة', en: 'Dine-in' }, takeaway: { ar: 'تيك أواي', en: 'Takeaway' }, delivery: { ar: 'دليفري', en: 'Delivery' }, qr: { ar: 'QR', en: 'QR' } };
const PM_LABEL = { cash: { ar: 'كاش', en: 'Cash' }, card: { ar: 'فيزا', en: 'Card' }, wallet: { ar: 'محفظة', en: 'Wallet' }, credit: { ar: 'آجل', en: 'Credit' } };

export function dashboardPage(ctx, a) {
  const lang = ctx.lang;
  const m = (c) => money(c);
  const tr = (ar, en) => t(lang, ar, en);
  const rangeLinks = [7, 30, 90].map((d) => `<a class="btn ${a.range.days === d ? '' : 'ghost'} sm" href="/?days=${d}">${d} ${tr('يوم', 'days')}</a>`).join(' ');

  const targetAlerts = (a.targetAlerts || []).map((al) => ({ level: al.kind, text: tr(al.ar, al.en) }));
  const systemAlerts = (a.alerts || []).map((al) => ({ level: al.level, text: tr(al.ar, al.en) }));
  const backupAlerts = a.backup && a.backup.stale
    ? [{
      level: 'bad',
      text: a.backup.last
        ? tr(`آخر نسخة احتياطية من ${a.backup.ageDays} يوم — خد نسخة النهاردة`,
          `The last backup is ${a.backup.ageDays} days old. Take one today`)
        : tr('مفيش نسخة احتياطية جانب قاعدة البيانات', 'There is no backup beside the database'),
    }]
    : [];
  const allAlerts = [...systemAlerts, ...backupAlerts, ...targetAlerts];
  const backupLine = a.backup
    ? `<p class="small muted" style="margin:.2rem 0 .7rem">${tr('آخر نسخة احتياطية', 'Last backup')}: ${a.backup.last
      ? `${esc(fmtDateTime(a.backup.last.mtime, ctx.tenant.timezone))} · ${(a.backup.last.size / 1024).toFixed(0)} KB · ${a.backup.count} ${tr('نسخة محفوظة', 'kept')}`
      : tr('مفيش', 'none')}</p>`
    : '';
  const alerts = allAlerts.length ? `<div class="alerts">${allAlerts.map((al) => `<div class="alert ${esc(al.level)}">${esc(al.text)}</div>`).join('')}</div>` : '';

  const kpis = `<div class="grid stats">
    ${stat(tr('مبيعات النهاردة', "Today's sales"), m(a.today.sales), `${a.today.orders} ${tr('طلب', 'orders')} · ${m(a.today.avgTicket)} ${tr('متوسط', 'avg')}`)}
    ${stat(tr('مبيعات الفترة', 'Period sales'), m(a.period.sales), `${a.delta.sales >= 0 ? '+' : ''}${a.delta.sales}% ${tr('عن الفترة السابقة', 'vs previous')}`, a.delta.sales >= 0 ? 'ok' : 'bad')}
    ${stat(tr('طلبات الفترة', 'Orders'), String(a.period.orders), `${a.period.items} ${tr('صنف اتباع', 'items sold')}`)}
    ${stat(tr('الدرج المتوقع', 'Expected drawer'), a.shifts.expectedDrawer === null ? '—' : m(a.shifts.expectedDrawer), a.shifts.open ? tr('وردية مفتوحة', 'shift open') : tr('مفيش وردية', 'no shift'), a.shifts.expectedDrawer === null ? 'warn' : 'ok')}
    ${stat(tr('تكلفة الطعام', 'Food cost'), `${a.pnl.food_cost_pct}%`, m(a.pnl.cogs_cents), a.pnl.food_cost_pct > 35 ? 'bad' : 'ok')}
    ${stat(tr('نسبة العمالة', 'Labour %'), `${a.labour.labour_pct}%`, `${m(a.labour.cost_cents)} · ${a.labour.hours} ${tr('ساعة', 'hours')}`, a.labour.labour_pct > 30 ? 'bad' : a.labour.labour_pct ? 'ok' : 'warn')}
    ${stat(tr('مبيعات لكل ساعة عمل', 'Sales per labour hour'), a.labour.sales_per_hour_cents ? m(a.labour.sales_per_hour_cents) : '—', a.labour.missing_rates ? `${a.labour.missing_rates} ${tr('موظف من غير أجر/ساعة', 'staff with no hourly rate')}` : '', a.labour.missing_rates ? 'warn' : '')}
    ${stat(tr('صافي الربح', 'Net profit'), m(a.pnl.net_profit_cents), `${tr('إيراد بدون ضريبة', 'ex-VAT')} ${m(a.pnl.revenue_ex_vat_cents)}`, a.pnl.net_profit_cents >= 0 ? 'ok' : 'bad')}
    ${stat(tr('مستحق للموردين', 'Owed to suppliers'), m(a.suppliers.payables), `${tr('أكبر من ٩٠ يوم', 'over 90d')}: ${m(a.suppliers.aging.b90p)}`, a.suppliers.payables ? 'warn' : '')}
    ${stat(tr('مستحق من العملاء', 'Owed by customers'), m(a.customers.receivables), `${a.customers.top.length} ${tr('عميل', 'customers')}`)}
    ${stat(tr('قيمة المخزون', 'Stock value'), m(a.stock.value), `${a.stock.low.length} ${tr('تحت الحد', 'low')} · ${a.stock.deadCount} ${tr('بائر', 'dead')}`, a.stock.negative.length ? 'bad' : '')}
    ${stat(tr('حجوزات النهاردة', "Today's bookings"), String(a.bookings.today.n), `${a.bookings.today.guests} ${tr('فرد', 'guests')} · ${a.bookings.seated} ${tr('قاعد', 'seated')}${a.bookings.noShows ? ` · ${a.bookings.noShows} ${tr('مجاش', 'no-show')}` : ''}`, a.bookings.noShows ? 'warn' : '')}
    ${stat(tr('مستنيين على الباب', 'Waiting at the door'), String(a.bookings.waiting), `${a.bookings.waitingGuests} ${tr('فرد', 'guests')}`, a.bookings.waiting > 0 ? 'warn' : '')}
    ${stat(tr('طلبات مفتوحة', 'Open orders'), String(a.openOrders.length), a.openOrders.length ? `${tr('أقدم طلب', 'oldest')} ${a.openOrders[0].minutes} ${tr('دقيقة', 'min')}` : tr('مفيش', 'none'), a.openOrders.some((o) => o.minutes > 120) ? 'warn' : '')}
  </div>`;

  const quick = `<div class="actions">
    ${can(ctx.user.role, 'pos.use') ? `<a class="btn" href="/pos">${tr('كاشير جديد', 'New order')}</a>` : ''}
    ${can(ctx.user.role, 'tables.manage') ? `<a class="btn ghost" href="/reservations">${tr('الحجوزات والانتظار', 'Bookings & waitlist')}</a>` : ''}
    ${can(ctx.user.role, 'kds.use') ? `<a class="btn ghost" href="/kitchen">${tr('شاشة المطبخ', 'Kitchen')}</a>` : ''}
    ${canAny(ctx.user.role, ['shifts.manage']) ? `<a class="btn ghost" href="/shifts">${tr('الورديات', 'Shifts')}</a>` : ''}
    ${can(ctx.user.role, 'reports.daily') ? `<a class="btn ghost" href="/reports">${tr('التقارير', 'Reports')}</a>` : ''}
    ${can(ctx.user.role, 'library.view') ? `<a class="btn ghost" href="/library">${tr('مكتبة البيانات', 'Data library')}</a>` : ''}
    <a class="btn ghost" href="/diagram">${tr('خريطة النظام', 'System map')}</a>
  </div>`;

  const trendCard = card(`${tr('اتجاه المبيعات — ١٤ يوم', 'Sales trend — 14 days')} <span class="hint">${m(a.period.sales)} ${tr('في', 'in')} ${a.range.days} ${tr('يوم', 'days')}</span>`, sparkline(a.trend, lang));

  const mix = `<div class="grid three">
    ${card(tr('قنوات البيع', 'Sales channels'), bars(a.channels, { label: (r) => (lang === 'en' ? CH_LABEL[r.channel]?.en : CH_LABEL[r.channel]?.ar) || r.channel, value: 'total_cents', lang }))}
    ${card(tr('طرق الدفع', 'Payment methods'), bars(a.payments, { label: (r) => (lang === 'en' ? PM_LABEL[r.method]?.en : PM_LABEL[r.method]?.ar) || r.method, value: 'total_cents', lang }))}
    ${card(tr('ساعات النهاردة', 'Today by hour'), bars(a.hourly, { label: (r) => `${String(r.hour_local_utc).padStart(2, '0')}:00`, value: 'total_cents', lang }))}
  </div>`;

  const items = table(
    [tr('الصنف', 'Item'), tr('كمية', 'Qty'), tr('إيراد', 'Revenue'), tr('هامش', 'Margin'), '%'],
    a.topItems.map((i) => [esc(i.name), `<span class="num">${i.qty}</span>`, `<span class="num">${m(i.revenue_cents)}</span>`, `<span class="num">${m(i.margin_cents)}</span>`, `<span class="num">${i.revenue_cents ? Math.round((i.margin_cents / i.revenue_cents) * 100) : 0}%</span>`]),
    { empty: tr('مفيش مبيعات في الفترة', 'No sales in the range') },
  );
  const quiet = a.quietItems.length
    ? `<p class="small muted">${tr('أصناف على المنيو ومباعتش خالص في الفترة', 'On the menu, zero sales in the range')}: ${a.quietItems.map((i) => esc(i.name)).join(' · ')}</p>` : '';

  const stockCard = card(tr('المخزون', 'Stock'), `
    <div class="grid stats">
      ${stat(tr('قيمة', 'Value'), m(a.stock.value))}
      ${stat(tr('تحت الحد', 'Low'), String(a.stock.low.length), '', a.stock.low.length ? 'warn' : 'ok')}
      ${stat(tr('بائر', 'Dead'), m(a.stock.deadValue), `${a.stock.deadCount} ${tr('صنف', 'items')}`, a.stock.deadCount ? 'warn' : '')}
      ${stat(tr('هالك ٣٠ يوم', 'Waste 30d'), m(a.stock.wasteCost), '', a.stock.wasteCost ? 'bad' : 'ok')}
    </div>
    ${a.stock.low.length ? table([tr('صنف', 'Item'), tr('متاح', 'On hand'), tr('حد', 'Reorder')],
      a.stock.low.slice(0, 5).map((r) => [esc(r.name), `<span class="num">${r.qty} ${esc(r.unit)}</span>`, `<span class="num">${r.reorder_level}</span>`])) : ''}
    ${a.stock.negative.length ? `<p class="small" style="color:#b91c1c">${tr('أصناف بالسالب', 'Negative')}: ${a.stock.negative.map((n) => esc(n.name)).join(' · ')}</p>` : ''}`);

  const supplierCard = card(tr('الموردين', 'Suppliers'), `
    <p class="muted small">${tr('إجمالي اللي علينا', 'Total owed')}: <b>${m(a.suppliers.payables)}</b></p>
    ${table([tr('المورد', 'Supplier'), tr('الرصيد', 'Balance')], a.suppliers.top.map((s) => [`<a href="/suppliers/${s.id}">${esc(s.name)}</a>`, `<span class="num">${m(s.balance_cents)}</span>`]), { empty: tr('مفيش مستحقات', 'Nothing owed') })}
    <p class="small muted">0-30: ${m(a.suppliers.aging.b0_30)} · 31-60: ${m(a.suppliers.aging.b31_60)} · 61-90: ${m(a.suppliers.aging.b61_90)} · 90+: ${m(a.suppliers.aging.b90p)}</p>`);

  const customerCard = card(tr('العملاء', 'Customers'), `
    <p class="muted small">${tr('إجمالي اللي لينا', 'Total owed to us')}: <b>${m(a.customers.receivables)}</b></p>
    ${table([tr('العميل', 'Customer'), tr('عليه', 'Owes')], a.customers.top.map((c) => [`<a href="/customers/${c.id}">${esc(c.name)}</a>`, `<span class="num">${m(c.balance_cents)}</span>`]), { empty: tr('مفيش مديونيات', 'Nothing outstanding') })}`);

  const shiftCard = card(tr('الوردية والخزنة', 'Shift & drawer'), `
    ${a.shifts.open ? `<p>${tr('وردية مفتوحة من', 'Open since')} <span dir="ltr">${esc(fmtDateTime(a.shifts.open.opened_at, ctx.tenant.timezone))}</span></p>
      <p class="muted small">${tr('المتوقع في الدرج', 'Expected in drawer')}: <b>${m(a.shifts.expectedDrawer || 0)}</b></p>` : `<p class="muted small">${tr('مفيش وردية مفتوحة', 'No shift open')}</p>`}
    <p class="small muted">${tr('آخر وردية اتقفلت', 'Last closed')}: ${a.shifts.lastVariance === null ? '—' : `${tr('فرق', 'variance')} ${m(a.shifts.lastVariance)}`}${a.shifts.stale ? ` · ${a.shifts.stale} ${tr('وردية قديمة مفتوحة', 'stale open shifts')}` : ''}</p>`);

  const expenseCard = card(tr('المصروفات', 'Expenses'), `
    <p class="muted small">${tr('الفترة', 'Period')}: <b>${m(a.expenses.total)}</b> (${a.delta.expenses >= 0 ? '+' : ''}${a.delta.expenses}%)</p>
    ${bars(a.expenses.top, { label: (r) => esc(expenseLabel(r.category, lang)), value: 'total_cents', lang, total: a.expenses.total })}`);

  const staffCard = card(tr('الموظفين', 'Staff'), table(
    [tr('الموظف', 'Staff'), tr('طلبات', 'Orders'), tr('مبيعات', 'Sales')],
    a.staff.map((s) => [esc(s.user_name), `<span class="num">${s.orders}</span>`, `<span class="num">${m(s.total_cents)}</span>`]),
    { empty: '—' },
  ));

  const kitchenCard = card(tr('المطبخ والخدمة', 'Kitchen & service'), `
    <div class="grid stats">
      ${stat(tr('تذاكر مفتوحة', 'Open tickets'), String(a.kitchen.tickets))}
      ${stat(tr('أقدم طلب', 'Oldest order'), `${a.kitchen.oldestMinutes} ${tr('دقيقة', 'min')}`, '', a.kitchen.oldestMinutes > 120 ? 'bad' : '')}
      ${stat(tr('متوسط الخدمة', 'Avg service'), `${a.period.serviceMinutes} ${tr('دقيقة', 'min')}`)}
    </div>
    <p class="small muted">${tr('متوسط الوقت من فتح الطلب لحد الدفع، في الفترة', 'Average time from opening an order to payment, over the period')}.</p>`);

  const body = `${alerts}${backupLine}
    <div class="dash-head no-print"><div class="actions">${rangeLinks}</div><div class="muted small">${tr('الفترة', 'Range')}: ${esc(a.range.from)} → ${esc(a.range.to)}</div></div>
    ${kpis}
    ${card('', quick)}
    ${trendCard}
    ${mix}
    <div class="grid two">${card(tr('الأكثر مبيعًا وربحًا', 'Best sellers & margin'), items + quiet)}${kitchenCard}</div>
    <div class="grid two">${stockCard}${supplierCard}</div>
    <div class="grid two">${customerCard}${shiftCard}</div>
    <div class="grid two">${expenseCard}${staffCard}</div>`;
  return layout(ctx, tr('لوحة التحكم', 'Dashboard'), body, { wide: true });
}

const EXPENSE_LABELS = {
  rent: { ar: 'إيجار', en: 'Rent' }, salaries: { ar: 'مرتبات', en: 'Salaries' }, utilities: { ar: 'كهربا ومياه', en: 'Utilities' },
  gas: { ar: 'غاز', en: 'Gas' }, maintenance: { ar: 'صيانة', en: 'Maintenance' }, supplies: { ar: 'مستلزمات', en: 'Supplies' },
  marketing: { ar: 'تسويق', en: 'Marketing' }, delivery: { ar: 'توصيل', en: 'Delivery' }, other: { ar: 'أخرى', en: 'Other' },
};
function expenseLabel(key, lang) {
  return (EXPENSE_LABELS[key] || {})[lang] || key;
}

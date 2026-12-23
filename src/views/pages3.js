import { esc, money, fmtDate, fmtDateTime } from '../util.js';
import { layout, card, stat, table, statusBadge, t, csrfField, select, badge } from './layout.js';
import { EXPENSE_CATEGORIES, categoryLabel } from '../services/expenses.js';

export function customersPage(ctx, { customers }) {
  const lang = ctx.lang;
  const rows = customers.map((c) => [
    `<a href="/customers/${c.id}">${esc(c.name)}</a>`,
    esc(c.phone),
    `<span class="num">${money(c.balance_cents)}</span>`,
    `<span class="num">${money(c.credit_limit_cents)}</span>`,
    String(c.orders_count),
    `<a class="btn sm ghost" href="/customers/${c.id}">${t(lang, 'كشف حساب', 'Statement')}</a>`,
  ]);
  const form = `<form method="post" action="/customers" class="row">${csrfField(ctx)}
    <div class="field"><label>${t(lang, 'الاسم', 'Name')}</label><input name="name" required></div>
    <div class="field"><label>${t(lang, 'التليفون', 'Phone')}</label><input name="phone" dir="ltr"></div>
    <div class="field small"><label>${t(lang, 'حد الائتمان', 'Credit limit')}</label><input name="credit_limit" value="0"></div>
    <div class="field"><label>${t(lang, 'العنوان', 'Address')}</label><input name="address"></div>
    <button class="btn">${t(lang, 'ضيف عميل', 'Add customer')}</button></form>`;
  return layout(ctx, t(lang, 'العملاء', 'Customers'), card(t(lang, 'العملاء والأرصدة', 'Customers & balances'), table(
    [t(lang, 'الاسم', 'Name'), t(lang, 'التليفون', 'Phone'), t(lang, 'عليه', 'Owes'), t(lang, 'حد الائتمان', 'Limit'), t(lang, 'طلبات', 'Orders'), ''],
    rows, { empty: t(lang, 'مفيش عملاء', 'No customers') },
  )) + card(t(lang, 'عميل جديد', 'New customer'), form));
}

export function customerPage(ctx, { customer, ledger, aging }) {
  const lang = ctx.lang;
  const rows = ledger.map((l) => [
    esc(fmtDate(l.business_date)), esc(l.kind), esc(l.sale_number || ''), esc(l.note),
    `<span class="num ${l.amount_cents < 0 ? 'muted' : ''}">${money(l.amount_cents)}</span>`,
  ]);
  const agingRow = aging.find((a) => a.customer_id === customer.id);
  const bal = ledger.reduce((a, l) => a + l.amount_cents, 0);
  return layout(ctx, customer.name, `
    <div class="grid stats">
      ${stat(t(lang, 'الرصيد', 'Balance'), money(bal), '', bal > 0 ? 'warn' : 'ok')}
      ${stat(t(lang, 'حد الائتمان', 'Credit limit'), money(customer.credit_limit_cents))}
      ${stat(t(lang, 'متاح ياخد', 'Available credit'), money(Math.max(0, customer.credit_limit_cents - bal)))}
      ${stat(t(lang, 'متأخر', 'Overdue'), agingRow ? money(agingRow.b61_90 + agingRow.b90p) : money(0), '', agingRow && (agingRow.b61_90 + agingRow.b90p) ? 'bad' : '')}
      ${stat(t(lang, 'نقاط الولاء', 'Loyalty points'), String(customer.points || 0), `${t(lang, 'قيمتها', 'worth')} ${money((customer.points || 0) * 100)}`)}
    </div>
    ${card(t(lang, 'تحصيل', 'Receive payment'), `<form method="post" action="/customers/${customer.id}/pay" class="row">${csrfField(ctx)}
      <div class="field small"><label>${t(lang, 'المبلغ', 'Amount')}</label><input name="amount" value="${(Math.max(bal, 0) / 100).toFixed(2)}"></div>
      <div class="field small"><label>${t(lang, 'الطريقة', 'Method')}</label>${select('method', [{ value: 'cash', label: t(lang, 'كاش', 'Cash') }, { value: 'card', label: t(lang, 'فيزا', 'Card') }, { value: 'wallet', label: t(lang, 'محفظة', 'Wallet') }], 'cash')}</div>
      <div class="field"><label>${t(lang, 'ملاحظة', 'Note')}</label><input name="note"></div>
      <button class="btn">${t(lang, 'تحصيل', 'Collect')}</button></form>`)}
    ${card(t(lang, 'كشف الحساب', 'Statement'), table([t(lang, 'التاريخ', 'Date'), t(lang, 'النوع', 'Type'), t(lang, 'الطلب', 'Order'), t(lang, 'ملاحظة', 'Note'), t(lang, 'المبلغ', 'Amount')], rows, { empty: t(lang, 'مفيش حركة', 'No entries') }))}
  `);
}

export function expensesPage(ctx, { expenses, summary, from, to, branches, branchId }) {
  const lang = ctx.lang;
  const rows = expenses.map((e) => [
    esc(fmtDate(e.business_date)), esc(categoryLabel(e.category, lang)), esc(e.description),
    `<span class="num">${money(e.amount_cents)}</span>`, esc(e.method), esc(e.user_name || ''), esc(e.branch_name),
  ]);
  const sumRows = summary.map((s) => [esc(categoryLabel(s.category, lang)), String(s.count), `<span class="num">${money(s.total_cents)}</span>`]);
  const total = summary.reduce((a, s) => a + s.total_cents, 0);
  const form = `<form method="post" action="/expenses" class="row">${csrfField(ctx)}
    <input type="hidden" name="branch_id" value="${branchId}">
    <div class="field small"><label>${t(lang, 'النوع', 'Category')}</label>
      ${select('category', EXPENSE_CATEGORIES.map((c) => ({ value: c.key, label: lang === 'en' ? c.en : c.ar })), 'other')}</div>
    <div class="field"><label>${t(lang, 'البيان', 'Description')}</label><input name="description"></div>
    <div class="field small"><label>${t(lang, 'المبلغ', 'Amount')}</label><input name="amount" value=""></div>
    <div class="field small"><label>${t(lang, 'الطريقة', 'Method')}</label>${select('method', [{ value: 'cash', label: t(lang, 'كاش', 'Cash') }, { value: 'card', label: t(lang, 'تحويل', 'Transfer') }], 'cash')}</div>
    <button class="btn">${t(lang, 'سجّل مصروف', 'Add expense')}</button></form>`;
  return layout(ctx, t(lang, 'المصروفات', 'Expenses'), `
    <div class="grid stats">${stat(t(lang, 'إجمالي الفترة', 'Period total'), money(total))}</div>
    ${card(t(lang, 'مصروف جديد', 'New expense'), form)}
    ${card(t(lang, 'حسب النوع', 'By category'), table([t(lang, 'النوع', 'Category'), t(lang, 'عدد', 'Count'), t(lang, 'الإجمالي', 'Total')], sumRows, { empty: '-' }))}
    ${card(t(lang, 'المصروفات', 'Expenses'), table([t(lang, 'التاريخ', 'Date'), t(lang, 'النوع', 'Category'), t(lang, 'البيان', 'Description'), t(lang, 'المبلغ', 'Amount'), t(lang, 'الطريقة', 'Method'), t(lang, 'بواسطة', 'By'), t(lang, 'الفرع', 'Branch')], rows, { empty: t(lang, 'مفيش مصروفات', 'No expenses') }))}
  `);
}

export function shiftsPage(ctx, { shifts, openShift, branches, branchId }) {
  const lang = ctx.lang;
  const rows = shifts.map((s) => [
    `<a href="/shifts/${s.id}">#${s.id}</a>`, esc(s.branch_name), esc(fmtDateTime(s.opened_at, ctx.tenant.timezone)),
    s.closed_at ? esc(fmtDateTime(s.closed_at, ctx.tenant.timezone)) : badge(t(lang, 'مفتوحة', 'Open'), 'warn'),
    `<span class="num">${money(s.opening_float_cents)}</span>`,
    s.expected_cents === null ? '-' : `<span class="num">${money(s.expected_cents)}</span>`,
    s.counted_cents === null ? '-' : `<span class="num">${money(s.counted_cents)}</span>`,
    s.variance_cents === null ? '-' : `<span class="num ${s.variance_cents < 0 ? 'badge bad' : s.variance_cents > 0 ? 'badge warn' : ''}">${money(s.variance_cents)}</span>`,
  ]);
  const openForm = openShift ? `<p class="muted">${t(lang, 'فيه وردية مفتوحة', 'A shift is open')}: <a href="/shifts/${openShift.id}">#${openShift.id}</a></p>` : `<form method="post" action="/shifts/open" class="row">${csrfField(ctx)}
    <input type="hidden" name="branch_id" value="${branchId}">
    <div class="field small"><label>${t(lang, 'عهدة البداية', 'Opening float')}</label><input name="opening_float" value="0"></div>
    <button class="btn">${t(lang, 'افتح وردية', 'Open shift')}</button></form>`;
  return layout(ctx, t(lang, 'الورديات', 'Shifts'), card(t(lang, 'افتح وردية', 'Open a shift'), openForm)
    + card(t(lang, 'الورديات', 'Shifts'), table([t(lang, 'رقم', 'No.'), t(lang, 'الفرع', 'Branch'), t(lang, 'فتح', 'Opened'), t(lang, 'قفل', 'Closed'), t(lang, 'عهدة', 'Float'), t(lang, 'المتوقع', 'Expected'), t(lang, 'العدّ', 'Counted'), t(lang, 'الفرق', 'Variance')], rows, { empty: t(lang, 'مفيش ورديات', 'No shifts') })));
}

export function shiftPage(ctx, { summary, shift }) {
  const lang = ctx.lang;
  const methodRows = summary.by_method.map((m) => [esc(m.method), `<span class="num">${money(m.amount)}</span>`]);
  const movementRows = summary.movements.map((m) => [esc(fmtDateTime(m.created_at, ctx.tenant.timezone)), m.kind === 'pay_in' ? t(lang, 'إيداع', 'Pay in') : t(lang, 'سحب', 'Pay out'), money(m.amount_cents), esc(m.reason)]);
  const closeForm = shift.status === 'open' ? `<form method="post" action="/shifts/${shift.id}/close" class="row">${csrfField(ctx)}
    <div class="field small"><label>${t(lang, 'العدّ الفعلي في الدرج', 'Cash counted')}</label><input name="counted" value="${(summary.expected_cents / 100).toFixed(2)}"></div>
    <div class="field"><label>${t(lang, 'ملاحظة', 'Note')}</label><input name="note"></div>
    <button class="btn">${t(lang, 'اقفل الوردية', 'Close shift')}</button></form>` : '';
  const moveForm = shift.status === 'open' ? `<form method="post" action="/shifts/${shift.id}/movement" class="row">${csrfField(ctx)}
    <div class="field small"><label>${t(lang, 'النوع', 'Type')}</label>${select('kind', [{ value: 'pay_in', label: t(lang, 'إيداع', 'Pay in') }, { value: 'pay_out', label: t(lang, 'سحب', 'Pay out') }], 'pay_in')}</div>
    <div class="field small"><label>${t(lang, 'المبلغ', 'Amount')}</label><input name="amount"></div>
    <div class="field"><label>${t(lang, 'السبب', 'Reason')}</label><input name="reason"></div>
    <button class="btn ghost">${t(lang, 'تسجيل', 'Record')}</button></form>` : '';
  return layout(ctx, `${t(lang, 'وردية', 'Shift')} #${shift.id}`, `
    <div class="grid stats">
      ${stat(t(lang, 'المتوقع في الدرج', 'Expected in drawer'), money(summary.expected_cents))}
      ${stat(t(lang, 'عهدة البداية', 'Opening float'), money(summary.opening_float_cents))}
      ${stat(t(lang, 'كاش داخل', 'Cash in'), money(summary.cash_payments_cents))}
      ${stat(t(lang, 'مصروفات كاش', 'Cash expenses'), money(summary.expenses_cents), '', 'warn')}
      ${stat(t(lang, 'طلبات', 'Orders'), String(summary.sales.orders))}
      ${stat(t(lang, 'مبيعات', 'Sales'), money(summary.sales.total))}
    </div>
    ${shift.status === 'open' ? card(t(lang, 'اقفل الوردية', 'Close shift'), closeForm + moveForm) : card(t(lang, 'الوردية مقفولة', 'Shift closed'), `<p>${t(lang, 'العدّ', 'Counted')}: <b>${money(shift.counted_cents)}</b> · ${t(lang, 'الفرق', 'Variance')}: <b>${money(shift.variance_cents)}</b></p>`)}
    <div class="grid two">
      ${card(t(lang, 'الدفع حسب الطريقة', 'Payments by method'), table([t(lang, 'الطريقة', 'Method'), t(lang, 'المبلغ', 'Amount')], methodRows, { empty: '-' }))}
      ${card(t(lang, 'حركة الدرج', 'Cash movements'), table([t(lang, 'الوقت', 'Time'), t(lang, 'النوع', 'Type'), t(lang, 'المبلغ', 'Amount'), t(lang, 'السبب', 'Reason')], movementRows, { empty: '-' }))}
    </div>
    <div class="actions no-print"><a class="btn ghost" href="/shifts/${shift.id}/z" target="_blank">${t(lang, 'تقرير Z للطباعة', 'Print Z report')}</a></div>
  `);
}

export function zReportPage(ctx, { summary, shift }) {
  const lang = ctx.lang;
  const rows = summary.by_method.map((m) => [`${m.method}`, money(m.amount)]);
  return layout(ctx, `Z #${shift.id}`, `<div class="receipt">
    <h3>${esc(ctx.tenant.name)}</h3>
    <div style="text-align:center">Z-REPORT · #${shift.id}</div>
    <div class="r-sep"></div>
    <div class="r-line"><span>${t(lang, 'فتح', 'Opened')}</span><span dir="ltr">${esc(fmtDateTime(shift.opened_at, ctx.tenant.timezone))}</span></div>
    <div class="r-line"><span>${t(lang, 'قفل', 'Closed')}</span><span dir="ltr">${esc(shift.closed_at ? fmtDateTime(shift.closed_at, ctx.tenant.timezone) : '-')}</span></div>
    <div class="r-sep"></div>
    <div class="r-line"><span>${t(lang, 'عهدة', 'Float')}</span><span>${money(summary.opening_float_cents)}</span></div>
    ${rows.map(([k, v]) => `<div class="r-line"><span>${esc(k)}</span><span>${v}</span></div>`).join('')}
    <div class="r-sep"></div>
    <div class="r-line"><span>${t(lang, 'طلبات', 'Orders')}</span><span>${summary.sales.orders}</span></div>
    <div class="r-line"><span>${t(lang, 'مبيعات', 'Sales')}</span><span>${money(summary.sales.total)}</span></div>
    <div class="r-line"><span>${t(lang, 'مرتجعات', 'Returns')}</span><span>${money(summary.returns.total)}</span></div>
    <div class="r-line"><span>${t(lang, 'مصروفات', 'Expenses')}</span><span>${money(summary.expenses_all_cents)}</span></div>
    <div class="r-sep"></div>
    <div class="r-line"><strong>${t(lang, 'المتوقع', 'Expected')}</strong><strong>${money(summary.expected_cents)}</strong></div>
    ${shift.counted_cents !== null ? `<div class="r-line"><span>${t(lang, 'العدّ', 'Counted')}</span><span>${money(shift.counted_cents)}</span></div>
    <div class="r-line"><strong>${t(lang, 'الفرق', 'Variance')}</strong><strong>${money(shift.variance_cents)}</strong></div>` : ''}
    <div style="text-align:center;margin-top:8px"><button class="btn sm no-print" data-print>${t(lang, 'طباعة', 'Print')}</button></div>
  </div>`, { print: true });
}

export function auditPage(ctx, { rows }) {
  const lang = ctx.lang;
  return layout(ctx, t(lang, 'سجل النشاط', 'Audit log'), card('', table(
    [t(lang, 'الوقت', 'Time'), t(lang, 'المستخدم', 'User'), t(lang, 'العملية', 'Action'), t(lang, 'التفاصيل', 'Detail')],
    rows.map((r) => [esc(fmtDateTime(r.created_at, ctx.tenant.timezone)), esc(r.user_name || '-'), esc(r.action), esc(r.detail)]),
    { empty: '-' },
  )));
}

export function giftCardsPage(ctx, { cards, customers, expiring = [] }) {
  const lang = ctx.lang;
  const rows = cards.map((c) => [
    `<span class="mono">${esc(c.code)}</span>`, money(c.initial_cents), money(c.balance_cents),
    esc(c.customer_name || '-'), esc(c.note || ''),
    c.expires_at ? esc(fmtDate(c.expires_at)) : t(lang, 'بدون تاريخ', 'No expiry'),
    c.balance_cents === 0 ? badge(t(lang, 'خلص', 'Used up'), 'bad') : badge(t(lang, 'شغال', 'Active'), 'ok'),
    `<form method="post" action="/giftcards/${c.id}/topup" class="row" style="margin:0">${csrfField(ctx)}
      <input name="amount" value="" placeholder="${t(lang, 'شحن', 'Top up')}" style="width:90px">
      <button class="btn sm ghost">+</button></form>`,
  ]);
  return layout(ctx, t(lang, 'كروت الهدايا', 'Gift cards'), `
    ${card(t(lang, 'إصدار كارت', 'Issue a card'), `<form method="post" action="/giftcards" class="row">${csrfField(ctx)}
      <div class="field small"><label>${t(lang, 'القيمة', 'Value')}</label><input name="amount" value="0"></div>
      <div class="field"><label>${t(lang, 'العميل (اختياري)', 'Customer (optional)')}</label>
        ${select('customer_id', customers.map((c) => ({ value: c.id, label: c.name })), '', { placeholder: t(lang, 'بدون', 'None') })}</div>
      <div class="field"><label>${t(lang, 'ملاحظة', 'Note')}</label><input name="note"></div>
      <button class="btn">${t(lang, 'أصدر', 'Issue')}</button></form>`)}
    ${expiring.length ? `<div class="alerts">${expiring.map((c) => `<div class="alert warn">${t(lang, 'كارت', 'Card')} <span class="mono">${esc(c.code)}</span> ${t(lang, 'بينتهي', 'expires')} ${esc(fmtDate(c.expires_at))} · ${money(c.balance_cents)}</div>`).join('')}</div>` : ''}
    ${card(t(lang, 'الكروت', 'Cards'), table(
      [t(lang, 'الكود', 'Code'), t(lang, 'القيمة', 'Issued'), t(lang, 'الرصيد', 'Balance'), t(lang, 'العميل', 'Customer'), t(lang, 'ملاحظة', 'Note'), t(lang, 'ينتهي', 'Expires'), t(lang, 'الحالة', 'Status'), t(lang, 'شحن', 'Top up')],
      rows, { empty: t(lang, 'مفيش كروت', 'No cards yet') },
    ))}
  `);
}

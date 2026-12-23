import { esc, money, fmtDateTime, fmtDate, localDate } from '../util.js';
import { DEMO_LOGINS } from '../demo.js';
import { layout, card, stat, table, statusBadge, t, csrfField, select, badge } from './layout.js';
import { CHANNELS, METHODS } from '../services/sales.js';
import { can, canAny } from '../auth.js';

export function loginPage(ctx, { error = '', email = '' } = {}) {
  const lang = ctx.lang;
  const body = `
  <div class="card" style="max-width:380px;margin:8vh auto 0">
    <h2>${t(lang, 'تسجيل الدخول', 'Sign in')}</h2>
    ${error ? `<div class="flash err">${esc(error)}</div>` : ''}
    <form method="post" action="/login">
      <input type="hidden" name="_csrf" value="${esc(ctx.csrf || '')}">
      <div class="field" style="margin-bottom:.6rem"><label>${t(lang, 'الإيميل', 'Email')}</label>
        <input type="email" name="email" value="${esc(email)}" required autofocus dir="ltr"></div>
      <div class="field" style="margin-bottom:.8rem"><label>${t(lang, 'الباسورد', 'Password')}</label>
        <input type="password" name="password" required dir="ltr"></div>
      <button class="btn" style="width:100%">${t(lang, 'دخول', 'Sign in')}</button>
    </form>
    <p class="small muted" style="margin:.9rem 0 0">${t(lang, 'العميل بيدخل من نفس الصفحة ويشوف فواتيره وحسابه.', 'Customers sign in here too and see their own bills and balance.')}</p>
    ${ctx.demo ? `<div style="margin-top:1rem;border-top:1px solid #e5e7eb;padding-top:.9rem">
      <div class="small muted" style="margin-bottom:.4rem">${t(lang, 'دي نسخة عرض ببيانات وهمية — ادخل بضغطة عشان تشوف النظام من أي دور:', 'This is a demo build with synthetic data. Step inside as any role with one click:')}</div>
      ${DEMO_LOGINS.map((d) => `<form method="post" action="/demo/login" style="margin:.35rem 0">${csrfField(ctx)}
        <input type="hidden" name="role" value="${esc(d.role)}">
        <button class="btn ghost" style="width:100%;justify-content:space-between;display:flex">
          <span>${esc(lang === 'en' ? d.en : d.ar)}</span>
          <span class="small muted">${esc(lang === 'en' ? d.hintEn : d.hintAr)}</span>
        </button></form>`).join('')}
      <div class="small muted" style="margin-top:.5rem">${t(lang, 'التعديل والحفظ متوقفين في نسخة العرض.', 'Saving and editing are turned off in the demo.')}</div>
    </div>` : ''}
  </div>`;
  return layout(ctx, t(lang, 'دخول', 'Sign in'), body);
}

export function lockPage(ctx, { next = '/', error = '' } = {}) {
  const lang = ctx.lang;
  return layout(ctx, t(lang, 'الشاشة مقفولة', 'Screen locked'), `
  <div class="card" style="max-width:380px;margin:8vh auto 0">
    <h2>${t(lang, 'الشاشة مقفولة', 'Screen locked')}</h2>
    <p class="small muted">${t(lang, 'الشاشة اتقفلت بعد فترة خمول. اكتب الباسورد بتاعك عشان تكمّل.', 'The screen locked after a period of inactivity. Enter your password to carry on.')}</p>
    ${error ? `<div class="flash err">${esc(error)}</div>` : ''}
    <form method="post" action="/lock">
      ${csrfField(ctx)}
      <input type="hidden" name="next" value="${esc(next)}">
      <div class="field" style="margin-bottom:.6rem"><label>${t(lang, 'الباسورد', 'Password')}</label>
        <input type="password" name="password" required autofocus dir="ltr"></div>
      <button class="btn" style="width:100%">${t(lang, 'افتح الشاشة', 'Unlock')}</button>
    </form>
    <p class="small muted" style="margin-top:.7rem">${esc(ctx.user?.name || '')} · ${esc(ctx.user?.role || '')}</p>
  </div>`);
}

export function dashboardPage(ctx, d) {
  const lang = ctx.lang;
  const m = (c) => money(c);
  const kpis = `<div class="grid stats">
    ${stat(t(lang, 'مبيعات النهاردة', "Today's sales"), m(d.todaySales.total), `${d.todaySales.orders} ${t(lang, 'طلب', 'orders')}`)}
    ${stat(t(lang, 'متوسط الفاتورة', 'Average ticket'), m(d.avgTicket))}
    ${stat(t(lang, 'طلبات مفتوحة', 'Open orders'), String(d.openOrders))}
    ${stat(t(lang, 'مستحق للموردين', 'Owed to suppliers'), m(d.payables_cents), t(lang, 'فلوس علينا للتجار', 'payables'), 'warn')}
    ${stat(t(lang, 'مستحق من العملاء', 'Owed by customers'), m(d.receivables_cents), '', 'ok')}
    ${stat(t(lang, 'أصناف تحت الحد', 'Low stock items'), String(d.lowStock.length), '', d.lowStock.length ? 'bad' : '')}
  </div>`;
  const shiftBox = d.openShift
    ? `<div class="actions"><a class="btn" href="/shifts/${d.openShift.id}">${t(lang, 'الوردية المفتوحة', 'Open shift')}</a></div>`
    : canAny(ctx.user.role, ['shifts.manage']) ? `<form method="post" action="/shifts/open" class="row">
        ${csrfField(ctx)}<input type="hidden" name="branch_id" value="${ctx.branchId}">
        <div class="field small"><label>${t(lang, 'عهدة البداية', 'Opening float')}</label><input name="opening_float" value="0"></div>
        <button class="btn">${t(lang, 'افتح وردية', 'Open shift')}</button></form>` : '';
  const quick = `<div class="actions">
    ${can(ctx.user.role, 'pos.use') ? `<a class="btn" href="/pos">${t(lang, 'كاشير جديد', 'New order')}</a>` : ''}
    ${can(ctx.user.role, 'kds.use') ? `<a class="btn ghost" href="/kitchen">${t(lang, 'شاشة المطبخ', 'Kitchen screen')}</a>` : ''}
    <a class="btn ghost" href="/diagram">${t(lang, 'خريطة النظام', 'System map')}</a>
    <a class="btn ghost" href="/library">${t(lang, 'مكتبة التقارير', 'Data library')}</a>
  </div>`;
  const topItems = table(
    [t(lang, 'الصنف', 'Item'), t(lang, 'الكمية', 'Qty'), t(lang, 'الإيراد', 'Revenue')],
    d.topItems.map((r) => [esc(r.name), `<span class="num">${r.qty}</span>`, `<span class="num">${m(r.revenue_cents)}</span>`]),
    { empty: t(lang, 'مفيش مبيعات النهاردة لسه', 'No sales yet today') },
  );
  const lowRows = table(
    [t(lang, 'الصنف', 'Item'), t(lang, 'المتاح', 'On hand'), t(lang, 'حد الطلب', 'Reorder at')],
    d.lowStock.slice(0, 8).map((r) => [esc(r.name), `<span class="num">${r.qty} ${esc(r.unit)}</span>`, `<span class="num">${r.reorder_level}</span>`]),
    { empty: t(lang, 'المخزون كويس', 'Stock levels are fine') },
  );
  const body = `${kpis}
  ${card(t(lang, 'ابدأ من هنا', 'Start here'), quick)}
  <div class="grid two">
    ${card(t(lang, 'الوردية', 'Shift'), shiftBox || `<p class="muted small">${t(lang, 'مفيش وردية مفتوحة', 'No shift open')}</p>`)}
    ${card(t(lang, 'الأكثر مبيعًا النهاردة', 'Top sellers today'), topItems)}
  </div>
  ${card(t(lang, 'أصناف محتاجة طلب', 'Items to reorder'), lowRows)}`;
  return layout(ctx, t(lang, 'لوحة التحكم', 'Dashboard'), body);
}

export function posPage(ctx, { categories, items, activeCat, order, lines, tables, customers, totals }) {
  const lang = ctx.lang;
  const cats = `<div class="pos-cats">
    <a href="/pos" class="${!activeCat ? 'active' : ''}">${t(lang, 'الكل', 'All')}</a>
    ${categories.map((c) => `<a href="/pos?cat=${c.id}" class="${String(activeCat) === String(c.id) ? 'active' : ''}">${esc(lang === 'en' && c.name_en ? c.name_en : c.name)}</a>`).join('')}
  </div>`;
  const grid = `<div class="pos-grid">
    ${items.map((i) => `<div class="pos-item">
      <div class="nm">${esc(lang === 'en' && i.name_en ? i.name_en : i.name)}</div>
      <div class="pr">${money(i.price_cents)}</div>
      <form method="post" action="/pos/add">${csrfField(ctx)}
        <input type="hidden" name="menu_item_id" value="${i.id}">
        ${order ? `<input type="hidden" name="sale_id" value="${order.id}">` : ''}
        <button class="btn sm">${t(lang, 'ضيف', 'Add')}</button>
      </form>
    </div>`).join('')}
  </div>`;
  return layout(ctx, t(lang, 'الكاشير', 'Point of sale'), `<div class="pos-layout">
    <div>${cats}${grid}</div>
    <div class="cart">${cartCard(ctx, { order, lines, tables, customers, totals })}</div>
  </div>`, { wide: true, unsaved: Boolean(order && order.status === 'open' && lines?.length) });
}

export function cartCard(ctx, { order, lines = [], tables = [], customers = [], totals = null }) {
  const lang = ctx.lang;
  if (!order) {
    return card(t(lang, 'طلب جديد', 'New order'), `
      <form method="post" action="/pos/new">
        ${csrfField(ctx)}
        <div class="field" style="margin-bottom:.5rem"><label>${t(lang, 'نوع الطلب', 'Order type')}</label>
          ${select('channel', Object.entries(CHANNELS).filter(([k]) => k !== 'qr').map(([k, v]) => ({ value: k, label: lang === 'en' ? v.en : v.ar })), 'dine_in')}</div>
        <div class="field" style="margin-bottom:.5rem"><label>${t(lang, 'الطاولة (لو صالة)', 'Table (dine-in)')}</label>
          ${select('table_id', tables.filter((x) => !x.open_sale_id).map((x) => ({ value: x.id, label: `${x.code} · ${x.seats}` })), '', { placeholder: t(lang, 'بدون', 'None') })}</div>
        <div class="field" style="margin-bottom:.5rem"><label>${t(lang, 'عدد الضيوف', 'Guests')}</label><input name="guests" value="0" inputmode="numeric"></div>
        <div class="field" style="margin-bottom:.5rem"><label>${t(lang, 'العميل (لو آجل)', 'Customer (if on account)')}</label>
          ${select('customer_id', customers.map((c) => ({ value: c.id, label: c.name })), '', { placeholder: t(lang, 'بدون', 'None') })}</div>
        <button class="btn" style="width:100%">${t(lang, 'ابدأ الطلب', 'Start order')}</button>
      </form>
      <p class="small muted" style="margin:.6rem 0 0">${t(lang, 'أو دوس على أي صنف من المنيو وهيبدأ طلب صالة تلقائي.', 'Or tap any menu item to start a dine-in order automatically.')}</p>`);
  }
  const rows = lines.map((l) => `<div class="cart-line">
      <div>
        <div>${esc(l.name_snapshot)} ${l.addons.length ? `<span class="small muted">+ ${l.addons.map((a) => esc(a.name_snapshot)).join('، ')}</span>` : ''}</div>
        <div class="small muted">${money(l.unit_price_cents)} × ${l.qty}</div>
      </div>
      <div class="qty-form">
        <form method="post" action="/orders/${order.id}/qty">${csrfField(ctx)}
          <input type="hidden" name="line_id" value="${l.id}">
          <input name="qty" value="${l.qty}" data-auto-submit>
        </form>
        <form method="post" action="/orders/${order.id}/qty">${csrfField(ctx)}
          <input type="hidden" name="line_id" value="${l.id}"><input type="hidden" name="qty" value="0">
          <button class="btn sm ghost" title="${t(lang, 'امسح', 'Remove')}">×</button></form>
        <form method="post" action="/orders/${order.id}/line-discount">${csrfField(ctx)}
          <input type="hidden" name="line_id" value="${l.id}">
          <input name="discount" value="${((l.discount_cents || 0) / 100).toFixed(2)}" data-auto-submit title="${t(lang, 'خصم على الصنف', 'Item discount')}" style="width:62px">
        </form>
      </div>
    </div>`).join('');
  const tot = totals || { subtotal: 0, discount: 0, service: 0, tax: 0, total: 0 };
  const payForm = `<form method="post" action="/orders/${order.id}/checkout" class="pay-box">
    ${csrfField(ctx)}
    <div class="pay-row">
      <div><label>${t(lang, 'طريقة الدفع', 'Payment')}</label>${select('method1', Object.entries(METHODS).map(([k, v]) => ({ value: k, label: lang === 'en' ? v.en : v.ar })), 'cash')}</div>
      <div><label>${t(lang, 'المبلغ', 'Amount')}</label><input name="amount1" value="${(tot.total / 100).toFixed(2)}"></div>
    </div>
    <div class="pay-row">
      <div><label>${t(lang, 'طريقة تانية (اختياري)', 'Second method (optional)')}</label>${select('method2', Object.entries(METHODS).map(([k, v]) => ({ value: k, label: lang === 'en' ? v.en : v.ar })), 'card', { placeholder: t(lang, 'بدون', 'None') })}</div>
      <div><label>${t(lang, 'المبلغ', 'Amount')}</label><input name="amount2" value=""></div>
    </div>
    <div class="pay-row">
      <div><label>${t(lang, 'بخشيش', 'Tip')}</label><input name="tip" value="0"></div>
      <div><label>${t(lang, 'عدد الضيوف', 'Guests')}</label><input name="guests" value="${order.guests || 0}" inputmode="numeric"></div>
    </div>
    <div class="field"><label>${t(lang, 'العميل', 'Customer')}</label>
      ${select('customer_id', customers.map((c) => ({ value: c.id, label: `${c.name} · ${money(c.balance_cents)} · ${c.points || 0} ${t(lang, 'نقطة', 'pts')}` })), order.customer_id ?? '', { placeholder: t(lang, 'بدون', 'None') })}</div>
    <div class="field"><label>${t(lang, 'استخدم نقاط (١ نقطة = ١ ج.م)', 'Redeem points (1 pt = 1 EGP)')}</label><input name="points" value="0" inputmode="numeric"></div>
    <div class="field"><label>${t(lang, 'كود كارت هدية (لو الدفع بيه)', 'Gift card code (if paying by card)')}</label><input name="gift_code" dir="ltr"></div>
    <button class="btn" style="width:100%">${t(lang, 'تحصيل وإغلاق', 'Charge & close')}</button>
  </form>`;
  const actions = `<div class="actions" style="margin-top:.6rem">
    <a class="btn ghost sm" href="/orders/${order.id}">${t(lang, 'صفحة الطلب', 'Order page')}</a>
    ${can(ctx.user.role, 'orders.void') ? `<form method="post" action="/orders/${order.id}/void">${csrfField(ctx)}<input type="hidden" name="reason" value=""><button class="btn ghost sm" data-confirm="${t(lang, 'متأكد من الإلغاء؟', 'Cancel this order?')}">${t(lang, 'إلغاء', 'Void')}</button></form>` : ''}
  </div>`;
  return card(`${t(lang, 'طلب', 'Order')} ${esc(order.number)} ${statusBadge(order.status, lang)}`, `
    <div class="small muted">${esc(order.table_code ? `${t(lang, 'طاولة', 'Table')} ${order.table_code}` : (lang === 'en' ? CHANNELS[order.channel]?.en : CHANNELS[order.channel]?.ar))}</div>
    ${rows || `<p class="muted small">${t(lang, 'الطلب فاضي', 'Order is empty')}</p>`}
    <div class="cart-totals">
      <div class="line"><span>${t(lang, 'الإجمالي قبل', 'Subtotal')}</span><span class="num">${money(tot.subtotal)}</span></div>
      ${tot.discount ? `<div class="line"><span>${t(lang, 'خصم', 'Discount')}</span><span class="num">-${money(tot.discount)}</span></div>` : ''}
      ${tot.service ? `<div class="line"><span>${t(lang, 'خدمة', 'Service')}</span><span class="num">${money(tot.service)}</span></div>` : ''}
      <div class="line"><span>${t(lang, 'ضريبة', 'VAT')}</span><span class="num">${money(tot.tax)}</span></div>
      <div class="line grand"><span>${t(lang, 'الإجمالي', 'Total')}</span><span class="num">${money(tot.total)}</span></div>
    </div>
    <form method="post" action="/orders/${order.id}/discount" class="row" style="margin-top:.5rem">
      ${csrfField(ctx)}<div class="field small"><label>${t(lang, 'خصم (ج.م)', 'Discount')}</label><input name="discount" value="${(tot.discount / 100).toFixed(2)}"></div>
      <button class="btn ghost sm">${t(lang, 'تطبيق', 'Apply')}</button>
    </form>
    ${payForm}${actions}`);
}

export function orderPage(ctx, data) {
  const lang = ctx.lang;
  const { order, lines, customers, totals, returns = [] } = data;
  const unsaved = Boolean(order && order.status === 'open' && lines.length);
  return layout(ctx, `${t(lang, 'طلب', 'Order')} ${order.number}`, `
    <div class="grid two">
      <div>${cartCard(ctx, { order, lines, customers, totals, tables: [] })}</div>
      <div>
        ${card(t(lang, 'بيانات الطلب', 'Order details'), `
          <table>
            <tr><th>${t(lang, 'النوع', 'Type')}</th><td>${esc(lang === 'en' ? CHANNELS[order.channel]?.en : CHANNELS[order.channel]?.ar)}</td></tr>
            <tr><th>${t(lang, 'الطاولة', 'Table')}</th><td>${esc(order.table_code || '-')}</td></tr>
            <tr><th>${t(lang, 'الكاشير', 'Cashier')}</th><td>${esc(order.cashier_name || '-')}</td></tr>
            <tr><th>${t(lang, 'الوقت', 'Time')}</th><td dir="ltr">${esc(fmtDateTime(order.created_at, ctx.tenant.timezone))}</td></tr>
            ${order.rider_name ? `<tr><th>${t(lang, 'الطيار', 'Rider')}</th><td>${esc(order.rider_name)}</td></tr>` : ''}
            ${order.delivery_address ? `<tr><th>${t(lang, 'العنوان', 'Address')}</th><td>${esc(order.delivery_address)}</td></tr>` : ''}
          </table>
          <div class="actions" style="margin-top:.6rem">
            <a class="btn ghost sm" href="/orders/${order.id}/print" target="_blank">${t(lang, 'طباعة الفاتورة', 'Print receipt')}</a>
            <a class="btn ghost sm" href="/pos">${t(lang, 'رجوع للكاشير', 'Back to POS')}</a>
          </div>`)}
        ${order.status === 'open' && can(ctx.user.role, 'orders.manage') ? card(t(lang, 'تقسيم الفاتورة', 'Split the bill'), splitForm(ctx, order, lines)) : ''}
        ${order.status === 'paid' && can(ctx.user.role, 'orders.refund') ? card(t(lang, 'مرتجع', 'Return / refund'), returnForm(ctx, order, lines)) : ''}
        ${returns.length ? card(t(lang, 'المرتجعات على الطلب', 'Returns on this order'), table(
          [t(lang, 'رقم', 'No.'), t(lang, 'المبلغ', 'Amount'), t(lang, 'السبب', 'Reason')],
          returns.map((r) => [esc(r.number), money(r.total_cents), esc(r.reason)]),
        )) : ''}
      </div>
    </div>`, { unsaved });
}

function splitForm(ctx, order, lines) {
  const lang = ctx.lang;
  const seatNos = [...new Set(lines.map((l) => l.seat || 1))].sort((a, b) => a - b);
  const rows = lines.map((l) => `<tr>
    <td><input type="checkbox" name="line_ids" value="${l.id}"></td>
    <td>${esc(l.name_snapshot)}</td><td class="num">${l.qty}</td><td class="num">${money(l.line_total_cents)}</td>
    <td><form method="post" action="/orders/${order.id}/seat">${csrfField(ctx)}
      <input type="hidden" name="line_id" value="${l.id}">
      <input name="seat" value="${l.seat || 1}" data-auto-submit style="width:52px" title="${t(lang, 'المقعد', 'Seat')}"></form></td>
  </tr>`).join('');
  return `<form method="post" action="/orders/${order.id}/split">
    ${csrfField(ctx)}
    <p class="small muted">${t(lang, 'علّم الأصناف اللي هتتحاسب لوحدها، والنظام هيعمل فاتورة جديدة بيها.', 'Tick the items that go on their own bill; the system opens a new bill with them.')}</p>
    <table><thead><tr><th></th><th>${t(lang, 'الصنف', 'Item')}</th><th>${t(lang, 'كمية', 'Qty')}</th><th>${t(lang, 'الإجمالي', 'Total')}</th><th>${t(lang, 'مقعد', 'Seat')}</th></tr></thead><tbody>${rows}</tbody></table>
    <button class="btn" style="margin-top:.5rem">${t(lang, 'اعمل فاتورة منفصلة', 'Split selected items')}</button>
  </form>
  <form method="post" action="/orders/${order.id}/split-seats" style="margin-top:.6rem">${csrfField(ctx)}
    <button class="btn ghost">${t(lang, 'قسّم على المقاعد', 'Split by seat')}</button>
    <span class="small muted">${t(lang, 'كل مقعد يبقى فاتورة لوحده، والمقعد الأول يفضل على الفاتورة دي.', 'One bill per seat; seat 1 stays on this bill.')}</span>
  </form>
  ${seatNos.length > 1 ? `<div class="actions" style="margin-top:.6rem">
    ${seatNos.map((n) => `<a class="btn ghost sm" href="/orders/${order.id}/print?seat=${n}" target="_blank">${t(lang, 'طباعة مقعد', 'Print seat')} ${n}</a>`).join('')}
    <span class="small muted">${t(lang, 'كل مقعد بيطبع نصيبه لوحده من غير ما تتقسم الفاتورة.', 'Each seat prints its own share without splitting the bill.')}</span>
  </div>` : ''}`;
}

function returnForm(ctx, order, lines) {
  const lang = ctx.lang;
  const rows = lines.map((l) => `<tr>
    <td>${esc(l.name_snapshot)}</td>
    <td class="num">${l.qty}</td>
    <td><input name="qty_${l.id}" value="0" style="width:80px"></td>
  </tr>`).join('');
  return `<form method="post" action="/orders/${order.id}/return">
    ${csrfField(ctx)}
    <table><thead><tr><th>${t(lang, 'الصنف', 'Item')}</th><th>${t(lang, 'المبيع', 'Sold')}</th><th>${t(lang, 'المرتجع', 'Return qty')}</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="row" style="margin-top:.6rem">
      <div class="field"><label>${t(lang, 'السبب', 'Reason')}</label><input name="reason" value=""></div>
      <div class="field small"><label>${t(lang, 'يرجع للمخزن؟', 'Restock?')}</label>
        <select name="restock"><option value="1">${t(lang, 'أيوه', 'Yes')}</option><option value="0">${t(lang, 'لا', 'No')}</option></select></div>
      <div class="field small"><label>${t(lang, 'طريقة الرد', 'Refund by')}</label>
        ${select('refund_method', [{ value: 'cash', label: t(lang, 'كاش', 'Cash') }, { value: 'card', label: t(lang, 'فيزا', 'Card') }, { value: 'credit', label: t(lang, 'على حساب العميل', 'Customer account') }], 'cash')}</div>
      <button class="btn warn">${t(lang, 'اعمل المرتجع', 'Process return')}</button>
    </div>
  </form>`;
}

export function ordersPage(ctx, { orders, filters }) {
  const lang = ctx.lang;
  const rows = orders.map((o) => [
    `<a href="/orders/${o.id}">${esc(o.number)}</a>`,
    esc(fmtDateTime(o.created_at, ctx.tenant.timezone)),
    esc(lang === 'en' ? CHANNELS[o.channel]?.en : CHANNELS[o.channel]?.ar) + (o.table_code ? ` · ${esc(o.table_code)}` : ''),
    esc(o.customer_name || '-'),
    `<span class="num">${money(o.total_cents)}</span>`,
    statusBadge(o.status, lang),
  ]);
  const filterForm = `<form method="get" action="/orders" class="row no-print">
    <div class="field small"><label>${t(lang, 'الحالة', 'Status')}</label>
      ${select('status', [{ value: '', label: t(lang, 'الكل', 'All') }, { value: 'open', label: t(lang, 'مفتوح', 'Open') }, { value: 'paid', label: t(lang, 'مدفوع', 'Paid') }, { value: 'void', label: t(lang, 'ملغي', 'Void') }], filters.status)}</div>
    <div class="field small"><label>${t(lang, 'من', 'From')}</label><input type="date" name="from" value="${esc(filters.from)}"></div>
    <div class="field small"><label>${t(lang, 'إلى', 'To')}</label><input type="date" name="to" value="${esc(filters.to)}"></div>
    <button class="btn">${t(lang, 'اعرض', 'Filter')}</button>
  </form>`;
  return layout(ctx, t(lang, 'الطلبات', 'Orders'), card('', filterForm + table(
    [t(lang, 'رقم', 'No.'), t(lang, 'الوقت', 'Time'), t(lang, 'النوع', 'Type'), t(lang, 'العميل', 'Customer'), t(lang, 'الإجمالي', 'Total'), t(lang, 'الحالة', 'Status')],
    rows, { empty: t(lang, 'مفيش طلبات في الفترة دي', 'No orders in this range') },
  )));
}

export function tablesPage(ctx, { tables, branchId }) {
  const lang = ctx.lang;
  const tiles = tables.map((tb) => `<div class="table-tile ${tb.status}">
    <div class="code">${esc(tb.code)}</div>
    <div class="meta">${tb.seats} ${t(lang, 'كرسي', 'seats')} ${tb.zone ? `· ${esc(tb.zone)}` : ''}</div>
    ${tb.open_sale_id
      ? `<a class="btn sm" href="/orders/${tb.open_sale_id}">${t(lang, 'افتح الطلب', 'Open order')}</a>`
      : `<form method="post" action="/tables/${tb.id}/open">${csrfField(ctx)}<button class="btn sm ghost">${t(lang, 'افتح طاولة', 'Open table')}</button></form>`}
    <div class="small muted" style="margin-top:.35rem">${statusBadge(tb.status, lang)}</div>
  </div>`).join('');
  const addForm = `<form method="post" action="/tables" class="row">
    ${csrfField(ctx)}<input type="hidden" name="branch_id" value="${branchId}">
    <div class="field small"><label>${t(lang, 'رقم الطاولة', 'Table code')}</label><input name="code" required></div>
    <div class="field tiny"><label>${t(lang, 'كراسي', 'Seats')}</label><input name="seats" value="4"></div>
    <div class="field small"><label>${t(lang, 'المنطقة', 'Zone')}</label><input name="zone" value=""></div>
    <button class="btn">${t(lang, 'ضيف طاولة', 'Add table')}</button>
  </form>`;
  return layout(ctx, t(lang, 'الطاولات', 'Tables'), `<div class="tables-grid">${tiles || `<p class="muted">${t(lang, 'مفيش طاولات لسه', 'No tables yet')}</p>`}</div>${card(t(lang, 'إضافة طاولة', 'Add a table'), addForm)}`);
}

export function kitchenPage(ctx, { tickets }) {
  const lang = ctx.lang;
  const cards = tickets.map((tk) => `<div class="ticket">
    <div class="head"><span>${esc(tk.number)}</span><span class="small muted">${esc(tk.table_code || (lang === 'en' ? CHANNELS[tk.channel]?.en : CHANNELS[tk.channel]?.ar))}</span></div>
    <div class="small muted">${esc(fmtDateTime(tk.created_at, ctx.tenant.timezone))}</div>
    ${tk.lines.map((l) => `<div class="line">
      <span>${l.qty} × ${esc(l.name_snapshot)} ${l.note ? `<em class="small">(${esc(l.note)})</em>` : ''}</span>
      <form method="post" action="/kitchen/${l.id}/advance">${csrfField(ctx)}
        <button class="btn sm ${l.kds_status === 'ready' ? '' : 'ghost'}">${l.kds_status === 'new' ? t(lang, 'ابدأ', 'Start') : l.kds_status === 'preparing' ? t(lang, 'جاهز', 'Ready') : t(lang, 'اتقدم', 'Served')}</button>
      </form>
    </div>`).join('')}
  </div>`).join('');
  return layout(ctx, t(lang, 'شاشة المطبخ', 'Kitchen display'), `<div class="kds">${cards || `<p class="muted">${t(lang, 'مفيش أوردرات مستنية', 'No open tickets')}</p>`}</div>`, { wide: true });
}

export function receiptPage(ctx, { sale, lines, payments, seat = null, seats = [] }) {
  const lang = ctx.lang;
  const tn = ctx.tenant;
  const body = `<style>@page { size: 80mm auto; margin: 2mm; }</style>
  <div class="receipt">
    <h3>${esc(tn.name)}</h3>
    ${tn.name_en ? `<div style="text-align:center" dir="ltr">${esc(tn.name_en)}</div>` : ''}
    ${tn.address ? `<div style="text-align:center">${esc(tn.address)}</div>` : ''}
    ${tn.tax_number ? `<div style="text-align:center" dir="ltr">Tax No: ${esc(tn.tax_number)}</div>` : ''}
    <div class="r-sep"></div>
    <div class="r-line"><span>${esc(sale.number)}${seat ? ` · ${t(lang, 'مقعد', 'Seat')} ${seat.seat}` : ''}</span><span dir="ltr">${esc(fmtDateTime(sale.created_at, tn.timezone))}</span></div>
    <div class="r-line"><span>${esc(lang === 'en' ? CHANNELS[sale.channel]?.en : CHANNELS[sale.channel]?.ar)}</span><span>${esc(sale.table_code || '')}</span></div>
    <div class="r-sep"></div>
    <table>${lines.map((l) => `<tr><td>${esc(l.name_snapshot)} × ${l.qty}</td><td style="text-align:end">${money(l.line_total_cents)}</td></tr>`).join('')}</table>
    <div class="r-sep"></div>
    ${seat ? `
    <div class="r-line"><span>${t(lang, 'الصافي', 'Net')}</span><span>${money(seat.net)}</span></div>
    <div class="r-line"><span>${t(lang, 'خدمة', 'Service')}</span><span>${money(seat.service)}</span></div>
    <div class="r-line"><span>${t(lang, 'ضريبة', 'VAT')}</span><span>${money(seat.tax)}</span></div>
    <div class="r-line"><strong>${t(lang, 'نصيب المقعد', 'Seat total')}</strong><strong>${money(seat.total)}</strong></div>
    <div class="r-sep"></div>
    <div class="small" style="text-align:center">${t(lang, `حصة المقعد من الفاتورة ${esc(sale.number)} — الخدمة والضريبة موزّعين بالنسبة.`, `Seat share of bill ${esc(sale.number)}; service and VAT are allocated by value.`)}</div>
    <div class="small" style="text-align:center">${t(lang, 'إجمالي الفاتورة', 'Bill total')}: ${money(sale.total_cents)}</div>
    ` : `
    <div class="r-line"><span>${t(lang, 'الإجمالي', 'Subtotal')}</span><span>${money(sale.subtotal_cents)}</span></div>
    ${sale.discount_cents ? `<div class="r-line"><span>${t(lang, 'خصم', 'Discount')}</span><span>-${money(sale.discount_cents)}</span></div>` : ''}
    ${sale.service_cents ? `<div class="r-line"><span>${t(lang, 'خدمة', 'Service')}</span><span>${money(sale.service_cents)}</span></div>` : ''}
    <div class="r-line"><span>${t(lang, 'ضريبة', 'VAT')}</span><span>${money(sale.tax_cents)}</span></div>
    <div class="r-line"><strong>${t(lang, 'الإجمالي', 'Total')}</strong><strong>${money(sale.total_cents)}</strong></div>
    <div class="r-sep"></div>
    ${payments.map((p) => `<div class="r-line"><span>${esc(lang === 'en' ? METHODS[p.method]?.en : METHODS[p.method]?.ar)}</span><span>${money(p.amount_cents)}</span></div>`).join('')}
    ${seats.length > 1 ? `<div class="r-sep"></div>${seats.map((s) => `<div class="r-line small"><span>${t(lang, 'مقعد', 'Seat')} ${s.seat}</span><span>${money(s.total)}</span></div>`).join('')}` : ''}
    `}
    <div class="r-sep"></div>
    <div style="text-align:center">${esc(tn.receipt_footer || t(lang, 'شكرًا لزيارتكم', 'Thank you'))}</div>
    <div style="text-align:center;margin-top:6px" class="no-print">
      <button class="btn sm" data-print>${t(lang, 'طباعة', 'Print')}</button>
      <a class="btn sm ghost" href="/sales/${sale.id}/escpos" title="${t(lang, 'ملف ESC/POS للطابعة الحرارية على الشبكة', 'ESC/POS file for a network thermal printer')}">ESC/POS</a>
    </div>
  </div>`;
  return layout(ctx, t(lang, 'فاتورة', 'Receipt'), body, { print: true });
}

export function optionsPage(ctx, { item, groups, saleId }) {
  const lang = ctx.lang;
  const groupHtml = groups.map((g) => `<div class="card">
    <h2>${esc(lang === 'en' && g.name_en ? g.name_en : g.name)} <span class="hint">${g.min_select ? `${t(lang, 'مطلوب', 'required')} ${g.min_select}` : t(lang, 'اختياري', 'optional')} · ${t(lang, 'لحد', 'up to')} ${g.max_select}</span></h2>
    <div class="grid two">
      ${g.items.map((o) => `<label class="opt"><input type="${g.max_select > 1 ? 'checkbox' : 'radio'}" name="option_items" value="${o.id}" ${g.min_select > 0 && g.max_select === 1 ? 'required' : ''}>
        <span>${esc(lang === 'en' && o.name_en ? o.name_en : o.name)}</span>
        <span class="num">${o.price_cents ? `+${money(o.price_cents)}` : ''}</span></label>
        ${(o.children || []).map((c) => `<div class="sub-options">
          <div class="small muted">${esc(c.name)}${c.min_select ? ` · ${t(lang, 'مطلوب', 'required')}` : ` · ${t(lang, 'اختياري', 'optional')}`}</div>
          ${c.items.map((i) => `<label class="opt small"><input type="${c.max_select > 1 ? 'checkbox' : 'radio'}" name="option_items" value="${i.id}" ${c.min_select > 0 && c.max_select === 1 ? 'required' : ''}>
            <span>${esc(lang === 'en' && i.name_en ? i.name_en : i.name)}</span>
            <span class="num">${i.price_cents ? `+${money(i.price_cents)}` : ''}</span></label>`).join('')}
        </div>`).join('')}`).join('')}
    </div>
  </div>`).join('');
  return layout(ctx, `${t(lang, 'اختيارات', 'Options')}: ${item.name}`, `<form method="post" action="/pos/options">
    ${csrfField(ctx)}
    <input type="hidden" name="menu_item_id" value="${item.id}">
    ${saleId ? `<input type="hidden" name="sale_id" value="${saleId}">` : ''}
    ${groupHtml}
    <div class="row"><div class="field small"><label>${t(lang, 'الكمية', 'Qty')}</label><input name="qty" value="1"></div>
      <div class="field"><label>${t(lang, 'ملاحظة', 'Note')}</label><input name="note"></div>
      <button class="btn">${t(lang, 'ضيف للطلب', 'Add to order')}</button>
      <a class="btn ghost" href="${saleId ? `/orders/${saleId}` : '/pos'}">${t(lang, 'رجوع', 'Back')}</a></div>
  </form>`);
}

export function variantsPage(ctx, { item, variants, saleId }) {
  const lang = ctx.lang;
  return layout(ctx, `${t(lang, 'اختيار الحجم', 'Choose a variant')}: ${item.name}`, `
    <form method="post" action="/pos/variants">
      ${csrfField(ctx)}
      <input type="hidden" name="sale_id" value="${saleId || ''}">
      <div class="pos-grid">
        ${variants.map((v) => `<button class="pos-item" name="variant_id" value="${v.id}" style="cursor:pointer;text-align:start">
          <span class="nm">${esc(v.variant_label || v.name)}</span>
          <span class="pr">${money(v.price_cents)}</span>
          <span class="small muted">${esc(v.name)}</span>
        </button>`).join('')}
      </div>
      <div class="row" style="margin-top:.6rem">
        <div class="field small"><label>${t(lang, 'الكمية', 'Qty')}</label><input name="qty" value="1"></div>
        <a class="btn ghost" href="${saleId ? `/orders/${saleId}` : '/pos'}">${t(lang, 'رجوع', 'Back')}</a>
      </div>
    </form>`);
}

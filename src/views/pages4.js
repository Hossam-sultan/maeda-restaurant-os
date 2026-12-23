import { esc, money } from '../util.js';
import { layout, card, stat, table, t, csrfField, dateRangeForm, badge } from './layout.js';
import { renderSvg } from '../diagram.js';

export const REPORT_LIST = [
  { key: 'sales', ar: 'المبيعات اليومية', en: 'Daily sales', perm: 'reports.view' },
  { key: 'items', ar: 'الأصناف والهامش', en: 'Items & margin', perm: 'reports.view' },
  { key: 'categories', ar: 'المبيعات حسب التصنيف', en: 'Sales by category', perm: 'reports.view' },
  { key: 'channels', ar: 'قنوات البيع', en: 'Sales channels', perm: 'reports.daily' },
  { key: 'payments', ar: 'الدفع حسب الطريقة', en: 'Payments by method', perm: 'reports.daily' },
  { key: 'hours', ar: 'ساعات الذروة', en: 'Peak hours', perm: 'reports.daily' },
  { key: 'staff', ar: 'أداء الموظفين', en: 'Staff performance', perm: 'reports.view' },
  { key: 'stock', ar: 'المخزون والتقييم', en: 'Stock & valuation', perm: 'reports.view' },
  { key: 'waste', ar: 'الهالك', en: 'Waste', perm: 'reports.view' },
  { key: 'payables', ar: 'المستحق للموردين', en: 'Supplier payables', perm: 'reports.view' },
  { key: 'receivables', ar: 'المستحق من العملاء', en: 'Customer receivables', perm: 'reports.view' },
  { key: 'expenses', ar: 'المصروفات', en: 'Expenses', perm: 'reports.view' },
  { key: 'vat', ar: 'الضريبة', en: 'VAT summary', perm: 'reports.view' },
  { key: 'pnl', ar: 'الأرباح والخسائر', en: 'Profit & loss', perm: 'reports.view' },
  { key: 'menu-engineering', ar: 'هندسة المنيو (نجوم وكلاب)', en: 'Menu engineering', perm: 'reports.view' },
  { key: 'labour-hours', ar: 'ساعات العمل', en: 'Labour hours', perm: 'reports.daily' },
  { key: 'forecast', ar: 'توقع المبيعات', en: 'Sales forecast', perm: 'reports.view' },
];

export function reportsPage(ctx, { from, to, dash }) {
  const lang = ctx.lang;
  const links = REPORT_LIST.filter((r) => ctx.user.role === 'owner' || ctx.user.role === 'manager' || ctx.user.role === 'accountant' || r.perm === 'reports.daily')
    .map((r) => `<a class="btn ghost" href="/reports/${r.key}?from=${esc(from)}&to=${esc(to)}">${esc(lang === 'en' ? r.en : r.ar)}</a>`).join(' ');
  return layout(ctx, t(lang, 'التقارير', 'Reports'), `
    ${dateRangeForm(ctx, '/reports', from, to)}
    <div class="grid stats">
      ${stat(t(lang, 'إيراد الفترة', 'Revenue'), money(dash.sales.total - dash.returns.total))}
      ${stat(t(lang, 'طلبات', 'Orders'), String(dash.sales.orders))}
      ${stat(t(lang, 'متوسط الفاتورة', 'Avg ticket'), money(dash.sales.orders ? Math.round(dash.sales.total / dash.sales.orders) : 0))}
      ${stat(t(lang, 'ضريبة', 'VAT'), money(dash.sales.tax - dash.returns.tax))}
      ${stat(t(lang, 'تكلفة الطعام', 'Food cost'), money(dash.sales.cost - dash.returns.cost))}
      ${stat(t(lang, 'مصروفات', 'Expenses'), money(dash.expenses))}
    </div>
    ${card(t(lang, 'التقارير', 'Reports'), `<div class="actions">${links}</div>`)}
    ${card(t(lang, 'صافي الربح في الفترة', 'Net profit for the period'), `<div class="grid stats">
      ${stat(t(lang, 'إيراد بدون ضريبة', 'Revenue ex-VAT'), money(dash.pnl.revenue_ex_vat_cents))}
      ${stat(t(lang, 'تكلفة المبيعات', 'COGS'), money(dash.pnl.cogs_cents))}
      ${stat(t(lang, 'ربح إجمالي', 'Gross profit'), money(dash.pnl.gross_profit_cents))}
      ${stat(t(lang, 'صافي الربح', 'Net profit'), money(dash.pnl.net_profit_cents), `${dash.pnl.food_cost_pct}% food cost`, dash.pnl.net_profit_cents >= 0 ? 'ok' : 'bad')}
    </div>`)}
  `);
}

export function reportPage(ctx, { name, title, from, to, headers, rows, totals = null, note = '' }) {
  const lang = ctx.lang;
  const csvHref = `/reports/${name}?from=${esc(from)}&to=${esc(to)}&format=csv`;
  return layout(ctx, title, `
    ${dateRangeForm(ctx, `/reports/${name}`, from, to)}
    ${card(title, (note ? `<p class="small muted">${esc(note)}</p>` : '') + table(headers, rows, { empty: t(lang, 'مفيش بيانات في الفترة دي', 'No data in this range') })
      + (totals ? `<div class="actions" style="margin-top:.5rem"><a class="btn ghost sm" href="${csvHref}">CSV</a></div>` : `<div class="actions" style="margin-top:.5rem"><a class="btn ghost sm" href="${csvHref}">CSV</a></div>`))}
  `);
}

export function libraryPage(ctx, { entries, query = '' }) {
  const lang = ctx.lang;
  const groups = [...new Set(entries.map((e) => e.group))];
  const sections = groups.map((g) => {
    const list = entries.filter((e) => e.group === g);
    return card(esc(g), table(
      [t(lang, 'التقرير', 'Report'), t(lang, 'بيشرح إيه', 'What it answers'), t(lang, 'مين يشوفه', 'Who can run it'), ''],
      list.map((e) => [
        `<a href="/library/${e.id}">${esc(lang === 'en' ? e.title_en : e.title_ar)}</a>`,
        esc(lang === 'en' ? e.answers_en : e.answers_ar),
        esc(e.roles.join(', ')),
        `<a class="btn sm ghost" href="/library/${e.id}">${t(lang, 'افتح', 'Open')}</a>`,
      ]),
    ));
  }).join('');
  return layout(ctx, t(lang, 'مكتبة البيانات', 'Data library'), `
    <p class="muted">${t(lang, 'كل تقرير هنا مكتوب بالعربي والإنجليزي، ووراه الـ SQL اللي بيشتغل فعلًا على قاعدة البيانات، ونسخة T-SQL لمحاسب بيشتغل على SQL Server.', 'Every report here is explained in Arabic and English, with the SQL the app actually runs, plus a T-SQL version for accountants on SQL Server.')}</p>
    <form method="get" action="/library" class="row no-print"><div class="field"><label>${t(lang, 'دور', 'Search')}</label><input name="q" value="${esc(query)}"></div><button class="btn">${t(lang, 'دور', 'Search')}</button></form>
    ${sections}`);
}

export function libraryEntryPage(ctx, { entry, result, error = '', params = {} }) {
  const lang = ctx.lang;
  const langKey = lang === 'en' ? 'en' : 'ar';
  const cols = result?.columns ?? [];
  const rows = (result?.rows ?? []).map((r) => r.map((c) => `<span class="num">${esc(c)}</span>`));
  const paramForm = entry.params?.length ? `<form method="get" action="/library/${entry.id}" class="row">
    ${entry.params.map((p) => `<div class="field small"><label>${esc(p.label[langKey])}</label><input name="p_${esc(p.name)}" value="${esc(params[p.name] ?? p.default ?? '')}" ${p.type === 'date' ? 'type="date"' : ''}></div>`).join('')}
    <button class="btn">${t(lang, 'شغّل', 'Run')}</button></form>` : '';
  return layout(ctx, lang === 'en' ? entry.title_en : entry.title_ar, `
    <div class="actions no-print" style="margin-bottom:.7rem"><a class="btn ghost sm" href="/library">${t(lang, 'كل المكتبة', 'All reports')}</a></div>
    ${card(lang === 'en' ? entry.title_en : entry.title_ar, `
      <p>${esc(entry.description[langKey])}</p>
      <p class="muted small">${t(lang, 'بيجاوب على', 'Answers')}: ${esc(entry.answers[langKey])}</p>
      <p class="small">${t(lang, 'متاح لـ', 'Available to')}: ${entry.roles.map((r) => `<span class="badge">${esc(r)}</span>`).join(' ')}</p>
      ${paramForm}
      ${error ? `<div class="flash err">${esc(error)}</div>` : ''}
      <div class="code-block" data-tabs>
        <div class="tabs"><button data-kind="sqlite" class="active">SQLite</button><button data-kind="tsql">T-SQL</button></div>
        <pre class="sql" data-kind="sqlite">${esc(entry.sql)}</pre>
        <pre class="sql" data-kind="tsql" style="display:none">${esc(entry.tsql)}</pre>
      </div>
    `)}
    ${result ? card(t(lang, 'النتيجة', 'Result'), table(cols, rows, { empty: t(lang, 'مفيش نتايج', 'No rows') })
      + `<div class="actions" style="margin-top:.5rem"><a class="btn ghost sm" href="/library/${entry.id}.csv?${new URLSearchParams(Object.entries(params)).toString()}">CSV</a></div>`) : ''}
  `);
}

export function diagramPage(ctx) {
  const lang = ctx.lang;
  const body = `${renderSvg(lang)}
    ${card(t(lang, 'اقرأها كده', 'How to read it'), `
      <ol class="small">
        <li>${t(lang, 'العميل بيطلب، الطلب بيتسجل في الكاشير وبيتبعت للمطبخ على طول.', 'The customer orders; the order is recorded at the till and lands on the kitchen screen.')}</li>
        <li>${t(lang, 'كل صنف في المنيو وراه وصفة: كل طبق بياخد من المخزن مكونات بكميات معروفة، فالمخزون بينقص لوحده مع كل بيعة.', 'Every menu item has a recipe: each plate takes known quantities from the store, so stock drops by itself with every sale.')}</li>
        <li>${t(lang, 'الفلوس بتتقفل في الوردية: كاش ودرج وفرق بين المتوقع والعدّ.', 'Money closes with the shift: cash, drawer, expected versus counted.')}</li>
        <li>${t(lang, 'لما صنف يخلص، أمر شراء للمورد، ولما تستلم بيتسجل علينا فلوس للمورد.', 'When an item runs low, a purchase order goes to the supplier; on receipt it becomes money we owe.')}</li>
        <li>${t(lang, 'لو العميل رجع طبق، المرتجع بيرجع للمخزن والفلوس بترجع.', 'If a customer returns a plate, the return puts stock back and the money goes back.')}</li>
        <li>${t(lang, 'التقارير بتجمع كل ده: مبيعات، تكلفة، أرباح، ومستحقات.', 'Reports pull it together: sales, cost, profit and balances.')}</li>
      </ol>`)}`;
  return layout(ctx, t(lang, 'خريطة النظام', 'How the system fits together'), `
    <div class="actions no-print" style="margin-bottom:.7rem">
      <button class="btn" data-print>${t(lang, 'اطبع الخريطة', 'Print this page')}</button>
      <a class="btn ghost" href="/diagram?lang=${lang === 'en' ? 'ar' : 'en'}">${lang === 'en' ? 'العربية' : 'English'}</a>
    </div>${body}`, { wide: true, print: true });
}

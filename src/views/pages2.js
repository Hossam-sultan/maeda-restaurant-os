import { esc, money, fmtDate, fmtDateTime } from '../util.js';
import { layout, card, stat, table, statusBadge, t, csrfField, select, badge, printHead } from './layout.js';

export function menuPage(ctx, { categories, items, cat, addons = [] }) {
  const lang = ctx.lang;
  const rows = items.map((i) => [
    esc(lang === 'en' && i.name_en ? i.name_en : i.name),
    esc(lang === 'en' && i.category_name_en ? i.category_name_en : (i.category_name || '-')),
    `<span class="num">${money(i.price_cents)}</span>`,
    i.recipe_lines ? `<span class="num">${money(i.recipe_cost_cents)}</span>` : `<span class="muted small">${t(lang, 'مفيش وصفة', 'no recipe')}</span>`,
    i.recipe_lines ? `<span class="num">${i.price_cents ? Math.round(((i.price_cents - i.recipe_cost_cents) / i.price_cents) * 100) : 0}%</span>` : '',
    esc(i.station),
    `<a class="btn sm ghost" href="/menu/${i.id}">${t(lang, 'تعديل', 'Edit')}</a>`,
  ]);
  const priceLink = `<div class="actions"><a class="btn ghost" href="/menu/prices">${t(lang, 'أسعار المنيو وتغيير جماعي', 'Menu prices & bulk change')}</a></div>`;
  const newItem = `<form method="post" action="/menu/item" class="row">
    ${csrfField(ctx)}
    <div class="field"><label>${t(lang, 'الاسم', 'Name')}</label><input name="name" required></div>
    <div class="field"><label>${t(lang, 'الاسم بالإنجليزي', 'Name (EN)')}</label><input name="name_en" dir="ltr"></div>
    <div class="field small"><label>${t(lang, 'السعر', 'Price')}</label><input name="price" value="0"></div>
    <div class="field small"><label>${t(lang, 'التصنيف', 'Category')}</label>
      ${select('category_id', categories.map((c) => ({ value: c.id, label: lang === 'en' && c.name_en ? c.name_en : c.name })), '')}</div>
    <div class="field small"><label>${t(lang, 'المحطة', 'Station')}</label>
      ${select('station', [{ value: 'grill', label: t(lang, 'شوي', 'Grill') }, { value: 'fry', label: t(lang, 'قلي', 'Fry') }, { value: 'cold', label: t(lang, 'بارد', 'Cold') }, { value: 'bar', label: t(lang, 'بار', 'Bar') }, { value: 'kitchen', label: t(lang, 'مطبخ', 'Kitchen') }], 'kitchen')}</div>
    <button class="btn">${t(lang, 'ضيف صنف', 'Add item')}</button>
  </form>`;
  const catForm = `<form method="post" action="/menu/category" class="row">
    ${csrfField(ctx)}
    <div class="field small"><label>${t(lang, 'تصنيف جديد', 'New category')}</label><input name="name" required></div>
    <div class="field small"><label>${t(lang, 'بالإنجليزي', 'In English')}</label><input name="name_en" dir="ltr"></div>
    <button class="btn ghost">${t(lang, 'ضيف', 'Add')}</button>
  </form>`;
  const addonRows = addons.map((a) => [esc(a.name), money(a.price_cents), esc(a.stock_item_name || '-')]);
  return layout(ctx, t(lang, 'المنيو', 'Menu'), `
    ${priceLink}
    ${card(t(lang, 'أصناف المنيو', 'Menu items'), table(
      [t(lang, 'الصنف', 'Item'), t(lang, 'التصنيف', 'Category'), t(lang, 'السعر', 'Price'), t(lang, 'تكلفة الوصفة', 'Recipe cost'), t(lang, 'هامش', 'Margin'), t(lang, 'المحطة', 'Station'), ''],
      rows, { empty: t(lang, 'مفيش أصناف', 'No items yet') },
    ))}
    ${card(t(lang, 'صنف جديد', 'New item'), newItem + catForm)}
    ${card(t(lang, 'إضافات (Extras)', 'Add-ons'), table([t(lang, 'الاسم', 'Name'), t(lang, 'السعر', 'Price'), t(lang, 'بينقص من', 'Consumes')], addonRows, { empty: t(lang, 'مفيش إضافات', 'No add-ons') })
      + `<form method="post" action="/menu/addon" class="row">${csrfField(ctx)}
        <div class="field small"><label>${t(lang, 'اسم الإضافة', 'Add-on name')}</label><input name="name" required></div>
        <div class="field tiny"><label>${t(lang, 'السعر', 'Price')}</label><input name="price" value="0"></div>
        <div class="field small"><label>${t(lang, 'بينقص من المخزون', 'Consumes stock item')}</label>
          ${select('stock_item_id', ctx.stockItems.map((s) => ({ value: s.id, label: s.name })), '', { placeholder: t(lang, 'بدون', 'None') })}</div>
        <div class="field tiny"><label>${t(lang, 'الكمية', 'Qty')}</label><input name="qty" value="0"></div>
        <button class="btn">${t(lang, 'ضيف', 'Add')}</button></form>`)}
  `);
}

export function menuItemPage(ctx, { item, recipe, categories, groups = [] }) {
  const lang = ctx.lang;
  const editForm = `<form method="post" action="/menu/item" class="row">
    ${csrfField(ctx)}<input type="hidden" name="id" value="${item.id}">
    <div class="field"><label>${t(lang, 'الاسم', 'Name')}</label><input name="name" value="${esc(item.name)}" required></div>
    <div class="field"><label>${t(lang, 'بالإنجليزي', 'Name (EN)')}</label><input name="name_en" value="${esc(item.name_en)}" dir="ltr"></div>
    <div class="field small"><label>${t(lang, 'السعر', 'Price')}</label><input name="price" value="${(item.price_cents / 100).toFixed(2)}"></div>
    <div class="field small"><label>${t(lang, 'التصنيف', 'Category')}</label>
      ${select('category_id', categories.map((c) => ({ value: c.id, label: c.name })), item.category_id)}</div>
    <div class="field small"><label>${t(lang, 'المحطة', 'Station')}</label>
      ${select('station', ['grill', 'fry', 'cold', 'bar', 'kitchen'], item.station)}</div>
    <div class="field tiny"><label>${t(lang, 'نشط', 'Active')}</label>
      ${select('active', [{ value: '1', label: t(lang, 'أيوه', 'Yes') }, { value: '0', label: t(lang, 'لا', 'No') }], item.active)}</div>
    <button class="btn">${t(lang, 'حفظ', 'Save')}</button>
  </form>`;
  const recipeRows = recipe.map((r) => `<tr>
    <td>${esc(r.item_name)}</td>
    <td class="num">${r.qty} ${esc(r.unit)}</td>
    <td class="num">${money(r.cost_cents)}</td>
    <td class="num">${money(Math.round(r.qty * r.cost_cents))}</td>
  </tr>`).join('');
  const recipeTotal = recipe.reduce((a, r) => a + Math.round(r.qty * r.cost_cents), 0);
  const stockOptsFor = (selectedId) => ctx.stockItems.map((s) => `<option value="${s.id}" ${String(s.id) === String(selectedId ?? '') ? 'selected' : ''}>${esc(s.name)} (${esc(s.unit)})</option>`).join('');
  const recipeForm = `<form method="post" action="/menu/${item.id}/recipe">
    ${csrfField(ctx)}
    <table><thead><tr><th>${t(lang, 'المكوّن', 'Ingredient')}</th><th>${t(lang, 'الكمية', 'Qty')}</th></tr></thead><tbody>
      ${(recipe.length ? recipe : [{ item_name: '', qty: '', stock_item_id: '' }]).map((r) => `<tr>
        <td><select name="stock_item_id[]"><option value="">-</option>${stockOptsFor(r.stock_item_id)}</select></td>
        <td><input name="qty[]" value="${r.qty ?? ''}" style="width:100px"></td>
      </tr>`).join('')}
      ${[1, 2, 3].map(() => `<tr><td><select name="stock_item_id[]"><option value="">-</option>${stockOptsFor('')}</select></td><td><input name="qty[]" style="width:100px"></td></tr>`).join('')}
    </tbody></table>
    <div class="row" style="margin-top:.5rem"><button class="btn">${t(lang, 'حفظ الوصفة', 'Save recipe')}</button>
      <span class="small muted">${t(lang, 'تكلفة الطبق', 'Dish cost')}: <b>${money(recipeTotal)}</b> · ${t(lang, 'هامش', 'Margin')}: <b>${item.price_cents ? Math.round(((item.price_cents - recipeTotal) / item.price_cents) * 100) : 0}%</b></span></div>
  </form>`;
  const groupsHtml = groups.map((g) => `<div class="card">
    <h2>${esc(g.name)} <span class="hint">${g.min_select ? `${t(lang, 'إجباري', 'required')} ${g.min_select}` : t(lang, 'اختياري', 'optional')} · ${t(lang, 'لحد', 'up to')} ${g.max_select}</span></h2>
    ${table([t(lang, 'الاختيار', 'Choice'), t(lang, 'السعر', 'Price'), t(lang, 'بينقص من', 'Consumes'), ''],
      g.items.map((o) => [esc(o.name), money(o.price_cents), esc(o.stock_item_name || '-'),
        `<form method="post" action="/menu/option-group/${g.id}/delete">${csrfField(ctx)}<button class="btn sm ghost" data-confirm="${t(lang, 'امسح المجموعة كلها؟', 'Delete the whole group?')}">×</button></form>`]),
      { empty: t(lang, 'مفيش اختيارات', 'No choices') })}
    <form method="post" action="/menu/${item.id}/variants" style="margin-top:.4rem">${csrfField(ctx)}
      <input type="hidden" name="group_id" value="${g.id}">
      <button class="btn sm ghost">${t(lang, 'حوّلها لأصناف مستقلة (أحجام)', 'Turn these choices into real variant items')}</button></form>
    <form method="post" action="/menu/option-group/${g.id}/option" class="row" style="margin-top:.5rem">${csrfField(ctx)}
      <div class="field small"><label>${t(lang, 'اختيار جديد', 'New choice')}</label><input name="name" required></div>
      <div class="field tiny"><label>${t(lang, 'سعر إضافي', 'Price delta')}</label><input name="price" value="0"></div>
      <div class="field small"><label>${t(lang, 'بينقص من', 'Consumes')}</label>
        ${select('stock_item_id', ctx.stockItems.map((s) => ({ value: s.id, label: s.name })), '', { placeholder: t(lang, 'بدون', 'None') })}</div>
      <div class="field tiny"><label>${t(lang, 'الكمية', 'Qty')}</label><input name="qty" value="0"></div>
      <button class="btn sm">${t(lang, 'ضيف', 'Add')}</button></form>
  </div>`).join('');
  const newGroup = `<form method="post" action="/menu/${item.id}/option-group" class="row">${csrfField(ctx)}
      <div class="field small"><label>${t(lang, 'مجموعة اختيارات', 'Option group')}</label><input name="name" placeholder="${t(lang, 'مثال: الحجم', 'e.g. Size')}" required></div>
      <div class="field tiny"><label>${t(lang, 'إجباري؟', 'Required?')}</label>${select('required', [{ value: '0', label: t(lang, 'لا', 'No') }, { value: '1', label: t(lang, 'أيوه', 'Yes') }], '0')}</div>
      <div class="field tiny"><label>${t(lang, 'أقل عدد', 'Min')}</label><input name="min_select" value="0"></div>
      <div class="field tiny"><label>${t(lang, 'أقصى عدد', 'Max')}</label><input name="max_select" value="1"></div>
      <button class="btn">${t(lang, 'ضيف مجموعة', 'Add group')}</button></form>`;
  return layout(ctx, `${t(lang, 'صنف', 'Item')}: ${item.name}`, card(t(lang, 'بيانات الصنف', 'Item details'), editForm)
    + card(t(lang, 'الوصفة — كل طبق بينقص إيه من المخزن', 'Recipe — what each plate consumes'), recipeForm)
    + card(t(lang, 'الاختيارات والإضافات (الحجم، السواء، إلخ)', 'Options & modifiers (size, doneness, extras)'), (groupsHtml || `<p class="muted small">${t(lang, 'مفيش اختيارات لسه', 'No option groups yet')}</p>`) + newGroup));
}

export function stockPage(ctx, { items, valuation, warehouses, branchId, low }) {
  const lang = ctx.lang;
  const rows = items.map((r) => [
    esc(lang === 'en' && r.name_en ? r.name_en : r.name),
    esc(r.unit),
    `<span class="num">${r.qty}</span>`,
    `<span class="num">${money(r.cost_cents)}</span>`,
    `<span class="num">${money(r.value_cents)}</span>`,
    `<span class="num">${r.reorder_level}</span>`,
    r.qty <= r.reorder_level ? badge(t(lang, 'محتاج طلب', 'Reorder'), 'bad') : badge(t(lang, 'تمام', 'OK'), 'ok'),
    `<a class="btn sm ghost" href="/stock/moves?item=${r.id}">${t(lang, 'الحركة', 'Moves')}</a>`,
  ]);
  const whRows = warehouses.map((w) => [esc(w.name), esc(w.kind), `<a class="btn sm ghost" href="/stock/count?wh=${w.id}">${t(lang, 'جرد', 'Count')}</a>`]);
  const newItem = `<form method="post" action="/stock/items" class="row">
    ${csrfField(ctx)}
    <div class="field"><label>${t(lang, 'اسم الصنف', 'Item name')}</label><input name="name" required></div>
    <div class="field small"><label>${t(lang, 'الوحدة', 'Unit')}</label>${select('unit', ['kg', 'g', 'l', 'ml', 'pc', 'box'], 'kg')}</div>
    <div class="field small"><label>${t(lang, 'التكلفة', 'Unit cost')}</label><input name="cost" value="0"></div>
    <div class="field small"><label>${t(lang, 'حد الطلب', 'Reorder at')}</label><input name="reorder_level" value="0"></div>
    <button class="btn">${t(lang, 'ضيف', 'Add')}</button>
  </form>`;
  return layout(ctx, t(lang, 'المخزون', 'Stock'), `
    <div class="grid stats">
      ${stat(t(lang, 'قيمة المخزون', 'Stock value'), money(valuation.total))}
      ${stat(t(lang, 'أصناف', 'Items'), String(items.length))}
      ${stat(t(lang, 'محتاجة طلب', 'Need reorder'), String(low.length), '', low.length ? 'bad' : 'ok')}
    </div>
    <div class="actions no-print" style="margin-bottom:.8rem">
      <a class="btn" href="/stock/transfer">${t(lang, 'تحويل بين المخازن', 'Transfer')}</a>
      <a class="btn ghost" href="/stock/count">${t(lang, 'جرد', 'Stock count')}</a>
      <a class="btn ghost" href="/stock/counts">${t(lang, 'تاريخ الجرد', 'Count history')}</a>
      <a class="btn ghost" href="/stock/waste">${t(lang, 'تسجيل هالك', 'Record waste')}</a>
      <a class="btn ghost" href="/stock/moves">${t(lang, 'كل الحركات', 'All movements')}</a>
    </div>
    ${card(t(lang, 'الأصناف', 'Items'), table(
      [t(lang, 'الصنف', 'Item'), t(lang, 'الوحدة', 'Unit'), t(lang, 'الكمية', 'Qty'), t(lang, 'التكلفة', 'Cost'), t(lang, 'القيمة', 'Value'), t(lang, 'حد الطلب', 'Reorder'), '', ''],
      rows, { empty: t(lang, 'مفيش أصناف', 'No items') },
    ))}
    ${card(t(lang, 'المخازن', 'Warehouses'), table([t(lang, 'المخزن', 'Warehouse'), t(lang, 'النوع', 'Type'), ''], whRows))}
    ${card(t(lang, 'صنف جديد', 'New item'), newItem)}
  `);
}

export function movesPage(ctx, { moves, items, selected }) {
  const lang = ctx.lang;
  const kindLabel = { purchase: t(lang, 'شراء', 'Purchase'), sale: t(lang, 'بيع', 'Sale'), return: t(lang, 'مرتجع', 'Return'), waste: t(lang, 'هالك', 'Waste'), transfer_in: t(lang, 'تحويل داخل', 'Transfer in'), transfer_out: t(lang, 'تحويل خارج', 'Transfer out'), count: t(lang, 'جرد', 'Count'), adjust: t(lang, 'تسوية', 'Adjust') };
  const rows = moves.map((m) => [
    esc(fmtDateTime(m.created_at, ctx.tenant.timezone)),
    esc(m.item_name),
    `<span class="num">${m.qty > 0 ? '+' : ''}${m.qty} ${esc(m.unit)}</span>`,
    esc(kindLabel[m.kind] || m.kind),
    esc(m.warehouse),
    esc(m.note || ''),
    esc(m.user_name || ''),
  ]);
  const filter = `<form method="get" action="/stock/moves" class="row">
    <div class="field"><label>${t(lang, 'الصنف', 'Item')}</label>
      ${select('item', items.map((i) => ({ value: i.id, label: i.name })), selected, { placeholder: t(lang, 'كل الأصناف', 'All items') })}</div>
    <button class="btn">${t(lang, 'اعرض', 'Show')}</button></form>`;
  return layout(ctx, t(lang, 'حركة المخزون', 'Stock movements'), card('', filter + table(
    [t(lang, 'الوقت', 'Time'), t(lang, 'الصنف', 'Item'), t(lang, 'الكمية', 'Qty'), t(lang, 'النوع', 'Type'), t(lang, 'المخزن', 'Warehouse'), t(lang, 'ملاحظة', 'Note'), t(lang, 'بواسطة', 'By')],
    rows, { empty: t(lang, 'مفيش حركة', 'No movements') },
  )));
}

export function transferPage(ctx, { warehouses, items, transfers }) {
  const lang = ctx.lang;
  const opts = warehouses.map((w) => ({ value: w.id, label: `${w.name}` }));
  const itemOpts = items.map((i) => `<option value="${i.id}">${esc(i.name)} (${esc(i.unit)})</option>`).join('');
  const form = `<form method="post" action="/stock/transfer">
    ${csrfField(ctx)}
    <div class="row">
      <div class="field"><label>${t(lang, 'من مخزن', 'From')}</label>${select('from_warehouse_id', opts, '')}</div>
      <div class="field"><label>${t(lang, 'إلى مخزن', 'To')}</label>${select('to_warehouse_id', opts, '')}</div>
      <div class="field"><label>${t(lang, 'ملاحظة', 'Note')}</label><input name="note"></div>
    </div>
    <table><thead><tr><th>${t(lang, 'الصنف', 'Item')}</th><th>${t(lang, 'الكمية', 'Qty')}</th></tr></thead><tbody>
      ${[1, 2, 3].map(() => `<tr><td><select name="stock_item_id[]"><option value="">-</option>${itemOpts}</select></td><td><input name="qty[]" style="width:110px"></td></tr>`).join('')}
    </tbody></table>
    <button class="btn" style="margin-top:.5rem">${t(lang, 'اعمل التحويل', 'Send transfer')}</button>
  </form>`;
  const rows = transfers.map((tr) => [
    `#${tr.id}`, esc(tr.from_name), esc(tr.to_name), statusBadge(tr.status, lang), esc(fmtDateTime(tr.created_at, ctx.tenant.timezone)),
    tr.status === 'sent' ? `<form method="post" action="/stock/transfer/${tr.id}/receive">${csrfField(ctx)}<button class="btn sm">${t(lang, 'استلم', 'Receive')}</button></form>` : '',
  ]);
  return layout(ctx, t(lang, 'التحويلات', 'Transfers'), card(t(lang, 'تحويل جديد', 'New transfer'), form)
    + card(t(lang, 'التحويلات', 'Transfers'), table([t(lang, 'رقم', 'No.'), t(lang, 'من', 'From'), t(lang, 'إلى', 'To'), t(lang, 'الحالة', 'Status'), t(lang, 'التاريخ', 'Date'), ''], rows, { empty: t(lang, 'مفيش تحويلات', 'No transfers') })));
}

export function countPage(ctx, { warehouses, items, selectedWh }) {
  const lang = ctx.lang;
  const rows = items.map((i) => `<tr>
    <td>${esc(i.name)}</td><td class="num">${i.qty} ${esc(i.unit)}</td>
    <td><input name="counted_${i.id}" placeholder="${t(lang, 'العدّ الفعلي', 'Counted')}" style="width:110px"></td>
  </tr>`).join('');
  return layout(ctx, t(lang, 'جرد المخزن', 'Stock count'), card('', `<form method="post" action="/stock/count">
    ${csrfField(ctx)}
    <div class="row"><div class="field"><label>${t(lang, 'المخزن', 'Warehouse')}</label>${select('warehouse_id', warehouses.map((w) => ({ value: w.id, label: w.name })), selectedWh)}</div>
      <div class="field"><label>${t(lang, 'ملاحظة', 'Note')}</label><input name="note"></div></div>
    <table><thead><tr><th>${t(lang, 'الصنف', 'Item')}</th><th>${t(lang, 'الرصيد بالنظام', 'System qty')}</th><th>${t(lang, 'العدّ', 'Counted')}</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="actions" style="margin-top:.6rem">
      <button class="btn">${t(lang, 'اقفل الجرد وعدّل الفروق', 'Close count & post differences')}</button>
      <a class="btn ghost" href="/stock/count/sheet?wh=${selectedWh}" target="_blank">${t(lang, 'اطبع ورقة جرد', 'Print a count sheet')}</a>
    </div>
  </form>`));
}

export function wastePage(ctx, { warehouses, items }) {
  const lang = ctx.lang;
  return layout(ctx, t(lang, 'هالك', 'Waste'), card('', `<form method="post" action="/stock/waste">
    ${csrfField(ctx)}
    <div class="row">
      <div class="field"><label>${t(lang, 'المخزن', 'Warehouse')}</label>${select('warehouse_id', warehouses.map((w) => ({ value: w.id, label: w.name })), '')}</div>
      <div class="field"><label>${t(lang, 'الصنف', 'Item')}</label>${select('stock_item_id', items.map((i) => ({ value: i.id, label: `${i.name} (${i.qty} ${i.unit})` })), '')}</div>
      <div class="field small"><label>${t(lang, 'الكمية', 'Qty')}</label><input name="qty" value=""></div>
      <div class="field"><label>${t(lang, 'السبب', 'Reason')}</label><input name="reason"></div>
      <button class="btn warn">${t(lang, 'سجّل', 'Record')}</button>
    </div>
  </form>`));
}

export function purchasesPage(ctx, { purchases }) {
  const lang = ctx.lang;
  const rows = purchases.map((p) => [
    `<a href="/purchases/${p.id}">${esc(p.number)}</a>`, esc(p.supplier_name), esc(fmtDate(p.order_date)),
    `<span class="num">${money(p.total_cents)}</span>`, statusBadge(p.status, lang),
    p.status === 'received' ? `<span class="small muted">${esc(fmtDate(p.received_at))}</span>` : '',
  ]);
  return layout(ctx, t(lang, 'المشتريات', 'Purchases'), `
    <div class="actions no-print" style="margin-bottom:.8rem"><a class="btn" href="/purchases/new">${t(lang, 'أمر شراء جديد', 'New purchase order')}</a></div>
    ${card('', table([t(lang, 'رقم', 'No.'), t(lang, 'المورد', 'Supplier'), t(lang, 'التاريخ', 'Date'), t(lang, 'الإجمالي', 'Total'), t(lang, 'الحالة', 'Status'), ''], rows, { empty: t(lang, 'مفيش أوامر شراء', 'No purchase orders') }))}`);
}

export function purchaseNewPage(ctx, { suppliers, items, branchId }) {
  const lang = ctx.lang;
  const itemOpts = items.map((i) => `<option value="${i.id}" data-cost="${i.cost_cents}">${esc(i.name)} (${esc(i.unit)})</option>`).join('');
  return layout(ctx, t(lang, 'أمر شراء', 'Purchase order'), card('', `<form method="post" action="/purchases">
    ${csrfField(ctx)}<input type="hidden" name="branch_id" value="${branchId}">
    <div class="row">
      <div class="field"><label>${t(lang, 'المورد', 'Supplier')}</label>${select('supplier_id', suppliers.map((s) => ({ value: s.id, label: s.name })), '', { placeholder: t(lang, 'اختار', 'Choose') })}</div>
      <div class="field small"><label>${t(lang, 'الضريبة %', 'VAT %')}</label><input name="tax_rate" value="${ctx.tenant.tax_rate}"></div>
      <div class="field"><label>${t(lang, 'ملاحظة', 'Note')}</label><input name="notes"></div>
    </div>
    <table><thead><tr><th>${t(lang, 'الصنف', 'Item')}</th><th>${t(lang, 'الكمية', 'Qty')}</th><th>${t(lang, 'سعر الوحدة', 'Unit cost')}</th></tr></thead><tbody>
      ${[1, 2, 3, 4].map(() => `<tr><td><select name="stock_item_id[]"><option value="">-</option>${itemOpts}</select></td><td><input name="qty[]" style="width:100px"></td><td><input name="unit_cost[]" style="width:110px"></td></tr>`).join('')}
    </tbody></table>
    <button class="btn" style="margin-top:.6rem">${t(lang, 'حفظ الأمر', 'Save order')}</button>
    <p class="small muted">${t(lang, 'الأمر بيبقى مستحق للمورد بعد الاستلام، مش قبلها.', 'A purchase becomes a payable only after it is received.')}</p>
  </form>`));
}

export function purchasePage(ctx, { purchase, lines, supplierName }) {
  const lang = ctx.lang;
  return layout(ctx, `${t(lang, 'أمر شراء', 'Purchase')} ${purchase.number}`, card('', `
    <div class="grid stats">
      ${stat(t(lang, 'الإجمالي', 'Total'), money(purchase.total_cents))}
      ${stat(t(lang, 'الضريبة', 'VAT'), money(purchase.tax_cents))}
      ${stat(t(lang, 'الحالة', 'Status'), statusBadge(purchase.status, lang))}
    </div>
    <p class="muted">${t(lang, 'المورد', 'Supplier')}: <a href="/suppliers/${purchase.supplier_id}">${esc(supplierName)}</a> · ${t(lang, 'التاريخ', 'Date')}: ${esc(fmtDate(purchase.order_date))}</p>
    ${table([t(lang, 'الصنف', 'Item'), t(lang, 'الكمية', 'Qty'), t(lang, 'سعر الوحدة', 'Unit cost'), t(lang, 'الإجمالي', 'Line total')],
      lines.map((l) => [esc(l.item_name), `<span class="num">${l.qty} ${esc(l.unit)}</span>`, `<span class="num">${money(l.unit_cost_cents)}</span>`, `<span class="num">${money(l.line_total_cents)}</span>`]))}
    <div class="actions" style="margin-top:.7rem">
      ${purchase.status === 'ordered' ? `<form method="post" action="/purchases/${purchase.id}/receive">${csrfField(ctx)}<button class="btn">${t(lang, 'استلمت البضاعة', 'Receive goods')}</button></form>
      <form method="post" action="/purchases/${purchase.id}/cancel">${csrfField(ctx)}<button class="btn ghost" data-confirm="${t(lang, 'متأكد؟', 'Sure?')}">${t(lang, 'إلغاء', 'Cancel')}</button></form>` : ''}
      <a class="btn ghost" href="/purchases/${purchase.id}/print" target="_blank">${t(lang, 'طباعة الأمر', 'Print the order')}</a>
      <a class="btn ghost" href="/purchases">${t(lang, 'كل المشتريات', 'All purchases')}</a>
    </div>`));
}

export function suppliersPage(ctx, { suppliers }) {
  const lang = ctx.lang;
  const rows = suppliers.map((s) => [
    `<a href="/suppliers/${s.id}">${esc(s.name)}</a>`, esc(s.phone),
    `<span class="num ${s.balance_cents > 0 ? '' : 'muted'}">${money(s.balance_cents)}</span>`,
    `<a class="btn sm ghost" href="/suppliers/${s.id}">${t(lang, 'كشف حساب', 'Statement')}</a>`,
  ]);
  return layout(ctx, t(lang, 'الموردين', 'Suppliers'), `
    ${card(t(lang, 'فلوس علينا للتجار', 'What we owe suppliers'), table([t(lang, 'المورد', 'Supplier'), t(lang, 'التليفون', 'Phone'), t(lang, 'الرصيد', 'Balance'), ''], rows, { empty: t(lang, 'مفيش موردين', 'No suppliers') }))}
    ${card(t(lang, 'مورد جديد', 'New supplier'), `<form method="post" action="/suppliers" class="row">${csrfField(ctx)}
      <div class="field"><label>${t(lang, 'الاسم', 'Name')}</label><input name="name" required></div>
      <div class="field"><label>${t(lang, 'التليفون', 'Phone')}</label><input name="phone" dir="ltr"></div>
      <div class="field small"><label>${t(lang, 'رصيد افتتاحي', 'Opening balance')}</label><input name="opening_balance" value="0"></div>
      <button class="btn">${t(lang, 'ضيف', 'Add')}</button></form>`)}
  `);
}

export function supplierPage(ctx, { supplier, purchases, payments, balance, aging }) {
  const lang = ctx.lang;
  const pRows = purchases.map((p) => [`<a href="/purchases/${p.id}">${esc(p.number)}</a>`, esc(fmtDate(p.order_date)), money(p.total_cents), statusBadge(p.status, lang)]);
  const payRows = payments.map((p) => [esc(fmtDateTime(p.paid_at, ctx.tenant.timezone)), money(p.amount_cents), esc(p.method), esc(p.note)]);
  const agingRows = aging.map((a) => [esc(a.number), a.date ? esc(fmtDate(a.date)) : '-', money(a.b0_30), money(a.b31_60), money(a.b61_90), money(a.b90p), money(a.total)]);
  return layout(ctx, supplier.name, `
    <div class="grid stats">
      ${stat(t(lang, 'الرصيد المستحق', 'Balance'), money(balance), '', balance > 0 ? 'warn' : 'ok')}
      ${stat(t(lang, 'إجمالي المشتريات', 'Purchases'), String(purchases.length))}
      ${stat(t(lang, 'إجمالي المدفوع', 'Paid'), money(payments.reduce((a, p) => a + p.amount_cents, 0)))}
    </div>
    ${card(t(lang, 'سداد', 'Pay supplier'), `<form method="post" action="/suppliers/${supplier.id}/pay" class="row">${csrfField(ctx)}
      <div class="field small"><label>${t(lang, 'المبلغ', 'Amount')}</label><input name="amount" value="${(Math.max(balance, 0) / 100).toFixed(2)}"></div>
      <div class="field small"><label>${t(lang, 'الطريقة', 'Method')}</label>${select('method', [{ value: 'cash', label: t(lang, 'كاش', 'Cash') }, { value: 'card', label: t(lang, 'تحويل', 'Transfer') }, { value: 'wallet', label: t(lang, 'محفظة', 'Wallet') }], 'cash')}</div>
      <div class="field"><label>${t(lang, 'ملاحظة', 'Note')}</label><input name="note"></div>
      <button class="btn">${t(lang, 'سدّد', 'Pay')}</button></form>`)}
    ${card(t(lang, 'أعمار الدين', 'Payables aging'), table([t(lang, 'المرجع', 'Ref'), t(lang, 'التاريخ', 'Date'), '0-30', '31-60', '61-90', '90+', t(lang, 'الإجمالي', 'Total')], agingRows, { empty: t(lang, 'مفيش مستحقات', 'Nothing outstanding') }))}
    <div class="grid two">
      ${card(t(lang, 'أوامر الشراء', 'Purchases'), table([t(lang, 'رقم', 'No.'), t(lang, 'التاريخ', 'Date'), t(lang, 'الإجمالي', 'Total'), t(lang, 'الحالة', 'Status')], pRows, { empty: '-' }))}
      ${card(t(lang, 'المدفوعات', 'Payments'), table([t(lang, 'التاريخ', 'Date'), t(lang, 'المبلغ', 'Amount'), t(lang, 'الطريقة', 'Method'), t(lang, 'ملاحظة', 'Note')], payRows, { empty: '-' }))}
    </div>`);
}

// A purchase order the buyer can print or send to the supplier: what was
// ordered, at what cost, and what it comes to. No prices hidden behind a login.
export function purchasePrintPage(ctx, { purchase, lines, supplier }) {
  const lang = ctx.lang;
  const tn = ctx.tenant;
  const rows = lines.map((l) => `<tr>
    <td>${esc(l.item_name)}</td>
    <td class="num">${l.qty} ${esc(l.unit)}</td>
    <td class="num">${money(l.unit_cost_cents)}</td>
    <td class="num">${money(l.line_total_cents)}</td></tr>`).join('');
  return layout(ctx, `${t(lang, 'أمر شراء', 'Purchase order')} ${purchase.number}`, `
    <div class="receipt" style="max-width:720px;margin:0 auto">
      ${printHead(ctx, t(lang, 'أمر شراء', 'Purchase order'), `${purchase.number} · ${fmtDate(purchase.order_date)}`)}
      <div class="r-line"><span>${t(lang, 'المورد', 'Supplier')}</span><span>${esc(supplier?.name || '')}</span></div>
      ${supplier?.phone ? `<div class="r-line"><span>${t(lang, 'التليفون', 'Phone')}</span><span dir="ltr">${esc(supplier.phone)}</span></div>` : ''}
      <div class="r-line"><span>${t(lang, 'الحالة', 'Status')}</span><span>${esc(purchase.status === 'received' ? t(lang, 'تم الاستلام', 'Received') : purchase.status === 'canceled' ? t(lang, 'ملغي', 'Canceled') : t(lang, 'أمر شراء', 'Ordered'))}</span></div>
      <div class="r-sep"></div>
      <table><thead><tr>
        <th>${t(lang, 'الصنف', 'Item')}</th><th class="num">${t(lang, 'الكمية', 'Qty')}</th>
        <th class="num">${t(lang, 'سعر الوحدة', 'Unit cost')}</th><th class="num">${t(lang, 'الإجمالي', 'Line total')}</th>
      </tr></thead><tbody>${rows}</tbody></table>
      <div class="r-sep"></div>
      <div class="r-line"><span>${t(lang, 'الإجمالي قبل الضريبة', 'Subtotal')}</span><span>${money(purchase.total_cents - purchase.tax_cents)}</span></div>
      <div class="r-line"><span>${t(lang, 'ضريبة', 'VAT')}</span><span>${money(purchase.tax_cents)}</span></div>
      <div class="r-line"><strong>${t(lang, 'الإجمالي', 'Total')}</strong><strong>${money(purchase.total_cents)}</strong></div>
      ${purchase.note ? `<div class="r-sep"></div><div class="small">${esc(purchase.note)}</div>` : ''}
      <div class="r-sep"></div>
      <div class="small muted" style="text-align:center">${esc(tn.name)}${tn.tax_number ? ` · ${t(lang, 'رقم ضريبي', 'Tax No')} ${esc(tn.tax_number)}` : ''}</div>
      <div style="text-align:center;margin-top:8px"><button class="btn sm no-print" data-print>${t(lang, 'طباعة', 'Print')}</button></div>
    </div>`, { print: true });
}

// A count sheet: every item with its system quantity blank next to it, so the
// storekeeper can walk the shelves with paper and type the counts in after.
export function countSheetPage(ctx, { warehouse, items, date }) {
  const lang = ctx.lang;
  const rows = items.map((i) => `<tr>
    <td>${esc(i.name)}</td>
    <td>${esc(i.sku || '')}</td>
    <td class="num">${esc(i.unit)}</td>
    <td class="num">${Number(i.qty || 0)}</td>
    <td style="width:110px"></td>
    <td style="width:90px"></td></tr>`).join('');
  return layout(ctx, t(lang, 'ورقة جرد', 'Count sheet'), `
    <div class="receipt" style="max-width:760px;margin:0 auto">
      ${printHead(ctx, t(lang, 'ورقة جرد', 'Stock count sheet'), `${warehouse?.name || ''} · ${date}`)}
      <table><thead><tr>
        <th>${t(lang, 'الصنف', 'Item')}</th><th>${t(lang, 'الكود', 'SKU')}</th>
        <th class="num">${t(lang, 'الوحدة', 'Unit')}</th><th class="num">${t(lang, 'رصيد النظام', 'System')}</th>
        <th>${t(lang, 'العدّ الفعلي', 'Counted')}</th><th>${t(lang, 'الفرق', 'Diff')}</th>
      </tr></thead><tbody>${rows}</tbody></table>
      <div class="small muted" style="margin-top:.6rem">${t(lang, 'امشي على الرفوف واكتب العدّ الفعلي، وبعدها دخل الجرد من شاشة الجرد عشان النظام يحسب الفرق ويظبط الأرصدة.', 'Walk the shelves and write the physical count, then enter the count in the app so the system computes the difference and adjusts the balances.')}</div>
      <div style="text-align:center;margin-top:8px"><button class="btn sm no-print" data-print>${t(lang, 'طباعة', 'Print')}</button></div>
    </div>`, { print: true });
}

export function pricesPage(ctx, { categories, items, cat, lastChange = null }) {
  const lang = ctx.lang;
  const catOptions = categories.map((c) => ({ value: c.id, label: lang === 'en' && c.name_en ? c.name_en : c.name }));
  const rows = items.map((i) => `<tr>
    <td>${esc(lang === 'en' && i.name_en ? i.name_en : i.name)}</td>
    <td>${esc(lang === 'en' && i.category_name_en ? i.category_name_en : (i.category_name || '-'))}</td>
    <td class="num">${money(i.price_cents)}</td>
    <td class="num">${i.recipe_lines ? money(i.recipe_cost_cents) : '—'}</td>
    <td class="num">${i.recipe_lines && i.price_cents ? `${Math.round(((i.price_cents - i.recipe_cost_cents) / i.price_cents) * 100)}%` : '—'}</td>
    <td><input name="price_${i.id}" value="${(i.price_cents / 100).toFixed(2)}" dir="ltr" style="width:100px"></td>
  </tr>`).join('');
  return layout(ctx, t(lang, 'أسعار المنيو', 'Menu prices'), `
    ${lastChange && lastChange.length ? `<div class="alerts"><div class="alert ok">${t(lang, 'آخر تغيير', 'Last change')}: ${lastChange.map((c) => `${esc(c.name)} ${money(c.from)} → ${money(c.to)}`).join(' · ')}</div></div>` : ''}
    ${card(t(lang, 'تغيير جماعي بالنسبة', 'Bulk change by percentage'), `<form method="post" action="/menu/prices/category" class="row">${csrfField(ctx)}
      <div class="field"><label>${t(lang, 'التصنيف', 'Category')}</label>${select('category_id', catOptions, cat || '')}</div>
      <div class="field small"><label>${t(lang, 'نسبة %', 'Percent %')}</label><input name="percent" value="10" dir="ltr"></div>
      <div class="field small"><label>${t(lang, 'تقريب لأقرب', 'Round to')}</label><input name="round_to" value="1" dir="ltr"></div>
      <button class="btn">${t(lang, 'طبّق', 'Apply')}</button>
    </form>
    <p class="small muted">${t(lang, 'مثال: ١٠ في التصنيف كله يرفع كل أسعاره ١٠٪، والتقريب بيخلي الأرقام تبقى ٤٥ و٥٠ مش ٤٤.٧٥. كل تغيير بيتسجل باسم اللي عمله.', 'Example: 10 raises every price in the category by 10%, and rounding keeps figures like 45 and 50 instead of 44.75. Every change is logged against whoever made it.')}</p>`)}

    ${card(t(lang, 'الأسعار الحالية', 'Current prices'), `<form method="post" action="/menu/prices">
      ${csrfField(ctx)}
      <table><thead><tr>
        <th>${t(lang, 'الصنف', 'Item')}</th><th>${t(lang, 'التصنيف', 'Category')}</th>
        <th class="num">${t(lang, 'السعر', 'Price')}</th><th class="num">${t(lang, 'التكلفة', 'Cost')}</th>
        <th class="num">${t(lang, 'الهامش', 'Margin')}</th><th>${t(lang, 'السعر الجديد', 'New price')}</th>
      </tr></thead><tbody>${rows}</tbody></table>
      <button class="btn" style="margin-top:.6rem">${t(lang, 'احفظ الأسعار المعدّلة', 'Save the edited prices')}</button>
    </form>
    <p class="small muted">${t(lang, 'سيب السعر زي ما هو لو مش عايز تغيّره. الأصناف اللي عندها أحجام بتتغير من صفحة الصنف نفسه.', 'Leave a price as it is to keep it. Items with sizes are priced on the item page itself.')}</p>`)}
  `);
}

export function priceHistoryPage(ctx, { rows, onlyChanged, selected = null, history = [] }) {
  const lang = ctx.lang;
  const table_rows = rows.map((r) => [
    `<a href="/stock/prices?item=${r.id}">${esc(r.name)}</a>`,
    `<span class="num">${money(r.last_cents)}</span>`,
    r.previous_cents === null ? `<span class="muted small">—</span>` : `<span class="num">${money(r.previous_cents)}</span>`,
    r.change_cents === 0 ? `<span class="muted small">${t(lang, 'ثابت', 'flat')}</span>`
      : `<span class="num ${r.change_cents > 0 ? 'neg' : ''}">${r.change_cents > 0 ? '+' : ''}${r.change_pct}%</span>`,
    esc(r.last_supplier || '—'),
    r.cheapest_cents === null ? '—' : `${money(r.cheapest_cents)}<div class="small muted">${esc(r.cheapest_supplier)}</div>`,
    `<span class="num">${money(r.average_cost_cents)}</span>`,
    esc(r.last_at ? fmtDate(r.last_at) : '—'),
  ]);
  return layout(ctx, t(lang, 'تاريخ أسعار الموردين', 'Supplier price history'), `
    <div class="actions no-print">
      <a class="btn ghost sm" href="/stock/prices${onlyChanged ? '' : '?changed=1'}">${onlyChanged ? t(lang, 'اعرض الكل', 'Show all') : t(lang, 'اللي سعره اتغير بس', 'Only what changed')}</a>
      <a class="btn ghost sm" href="/purchases">${t(lang, 'المشتريات', 'Purchases')}</a>
    </div>
    ${card(t(lang, 'آخر سعر دفعناه', 'What we last paid'), table(
      [t(lang, 'الصنف', 'Item'), t(lang, 'آخر سعر', 'Last price'), t(lang, 'اللي قبله', 'Before'),
        t(lang, 'التغيير', 'Change'), t(lang, 'المورد', 'Supplier'), t(lang, 'أرخص مورد', 'Cheapest'),
        t(lang, 'متوسط التكلفة', 'Average cost'), t(lang, 'التاريخ', 'Date')],
      table_rows, { empty: t(lang, 'مفيش مشتريات مستلمة لسه', 'No received purchases yet') },
    ))}
    ${selected ? card(`${t(lang, 'حركة السعر', 'Price history')} · ${esc(selected.name)}`, table(
      [t(lang, 'التاريخ', 'Date'), t(lang, 'المورد', 'Supplier'), t(lang, 'سعر الوحدة', 'Unit price'), t(lang, 'الوحدة', 'Unit')],
      history.map((h) => [esc(fmtDate(h.purchased_at)), esc(h.supplier_name || '—'), `<span class="num">${money(h.unit_cost_cents)}</span>`, esc(selected.unit)]),
      { empty: t(lang, 'مفيش حركة', 'No history') },
    )) : ''}
  `);
}

// Every count we closed: when, by whom, in which store, how many lines came out
// different, and what the difference was worth. A shortage is money; an owner
// reads this page to see whether it is getting worse.
export function countHistoryPage(ctx, { counts, totals }) {
  const lang = ctx.lang;
  const rows = counts.map((c) => [
    `<a href="/stock/counts/${c.id}">${esc(fmtDateTime(c.created_at, ctx.tenant.timezone))}</a>`,
    esc(c.warehouse || ''),
    esc(c.branch || ''),
    esc(c.user_name || t(lang, 'غير معروف', 'unknown')),
    `<span class="num">${c.line_count}</span>`,
    c.off_count ? `<span class="num">${c.off_count}</span>` : `<span class="muted small">${t(lang, 'مطابق', 'all matched')}</span>`,
    c.variance_cents === 0 ? `<span class="muted small">—</span>`
      : `<span class="num ${c.variance_cents < 0 ? 'neg' : ''}">${c.variance_cents > 0 ? '+' : ''}${money(c.variance_cents)}</span>`,
    `<span class="num">${money(c.absolute_cents)}</span>`,
    esc(c.note || ''),
  ]);
  return layout(ctx, t(lang, 'تاريخ الجرد', 'Stock count history'), `
    <div class="grid stats">
      ${stat(t(lang, 'جردات مسجلة', 'Counts recorded'), String(counts.length))}
      ${stat(t(lang, 'صافي الفرق', 'Net difference'), money(totals.net), '', totals.net < 0 ? 'bad' : '')}
      ${stat(t(lang, 'عجز', 'Short'), money(-totals.short), '', totals.short ? 'bad' : 'ok')}
      ${stat(t(lang, 'زيادة', 'Over'), money(totals.over), '', totals.over ? 'warn' : '')}
    </div>
    <div class="actions no-print">
      <a class="btn" href="/stock/count">${t(lang, 'جرد جديد', 'New count')}</a>
      <a class="btn ghost" href="/stock">${t(lang, 'المخزون', 'Stock')}</a>
    </div>
    ${card(t(lang, 'الجردات', 'Counts'), table(
      [t(lang, 'التاريخ', 'Date'), t(lang, 'المخزن', 'Warehouse'), t(lang, 'الفرع', 'Branch'),
        t(lang, 'اللي عدّ', 'Counted by'), t(lang, 'أصناف', 'Lines'), t(lang, 'فروق', 'Off'),
        t(lang, 'صافي الفرق', 'Net'), t(lang, 'قيمة الفرق', 'Difference at cost'), t(lang, 'ملاحظة', 'Note')],
      rows, { empty: t(lang, 'مفيش جرد مسجل لسه', 'No counts recorded yet') },
    ))}
  `);
}

export function countDetailPage(ctx, { count, lines, totals }) {
  const lang = ctx.lang;
  const rows = lines.map((l) => [
    esc(l.item_name || ''),
    `<span class="num">${l.system_qty} ${esc(l.unit || '')}</span>`,
    `<span class="num">${l.counted_qty} ${esc(l.unit || '')}</span>`,
    l.diff_qty === 0 ? `<span class="muted small">—</span>`
      : `<span class="num ${l.diff_qty < 0 ? 'neg' : ''}">${l.diff_qty > 0 ? '+' : ''}${l.diff_qty}</span>`,
    `<span class="num">${money(l.unit_cost_cents)}</span>`,
    l.diff_cents === 0 ? `<span class="muted small">—</span>`
      : `<span class="num ${l.diff_cents < 0 ? 'neg' : ''}">${l.diff_cents > 0 ? '+' : ''}${money(l.diff_cents)}</span>`,
  ]);
  return layout(ctx, `${t(lang, 'جرد', 'Count')} #${count.id}`, `
    <div class="grid stats">
      ${stat(t(lang, 'عجز', 'Short'), money(-totals.short), '', totals.short ? 'bad' : 'ok')}
      ${stat(t(lang, 'زيادة', 'Over'), money(totals.over), '', totals.over ? 'warn' : '')}
      ${stat(t(lang, 'صافي الفرق', 'Net'), money(totals.net), '', totals.net < 0 ? 'bad' : '')}
      ${stat(t(lang, 'أصناف متعددة', 'Lines counted'), String(lines.length))}
    </div>
    <div class="actions no-print">
      <a class="btn ghost" href="/stock/counts">${t(lang, 'كل الجردات', 'All counts')}</a>
      <a class="btn ghost" href="/stock/moves">${t(lang, 'حركة المخزون', 'Movements')}</a>
    </div>
    ${card(`${esc(count.warehouse || '')} · ${esc(fmtDateTime(count.created_at, ctx.tenant.timezone))} · ${esc(count.user_name || t(lang, 'غير معروف', 'unknown'))}${count.note ? ` · ${esc(count.note)}` : ''}`, table(
      [t(lang, 'الصنف', 'Item'), t(lang, 'النظام', 'System'), t(lang, 'العدّ', 'Counted'),
        t(lang, 'الفرق', 'Difference'), t(lang, 'تكلفة الوحدة', 'Unit cost'), t(lang, 'قيمة الفرق', 'At cost')],
      rows, { empty: t(lang, 'مفيش أصناف', 'No lines') },
    ))}
  `);
}

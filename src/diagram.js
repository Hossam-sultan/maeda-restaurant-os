// Source of truth for the system diagram shown to staff at /diagram.
// Edit the nodes and edges here; the page, the SVG and the printout all follow.
// Groups: flow = the money/customer path, stock = what leaves and enters the store,
// back = the back-office path that turns it all into numbers.

export const GROUPS = {
  flow: { ar: 'مسار الطلب والفلوس', en: 'Order & money path', color: '#0f5132', fill: '#e8f2ec' },
  stock: { ar: 'المخزون والتوريد', en: 'Stock & supply', color: '#7c5e10', fill: '#fbf3dd' },
  back: { ar: 'الحسابات والتقارير', en: 'Accounts & reports', color: '#334155', fill: '#eef2f6' },
};

export const NODES = [
  { id: 'customer', group: 'flow', ar: 'العميل', en: 'Customer', detailAr: 'صالة · تيك أواي · دليفري · QR', detailEn: 'Dine-in · takeaway · delivery · QR', x: 40, y: 40 },
  { id: 'order', group: 'flow', ar: 'الطلب / الفاتورة', en: 'Order / bill', detailAr: 'الكاشير أو الويتر بيسجل الأصناف', detailEn: 'Cashier or waiter records the items', x: 300, y: 40 },
  { id: 'kitchen', group: 'flow', ar: 'المطبخ', en: 'Kitchen', detailAr: 'شاشة المطبخ: جديد ← بيتحضر ← جاهز', detailEn: 'Kitchen screen: new → preparing → ready', x: 560, y: 40 },
  { id: 'payment', group: 'flow', ar: 'الدفع', en: 'Payment', detailAr: 'كاش · فيزا · محفظة · آجل', detailEn: 'Cash · card · wallet · on account', x: 300, y: 180 },
  { id: 'shift', group: 'flow', ar: 'الوردية والخزنة', en: 'Shift & cash drawer', detailAr: 'عهدة · تحصيل · عجز وزياة', detailEn: 'Float · collections · over/short', x: 40, y: 180 },
  { id: 'returns', group: 'flow', ar: 'المرتجع', en: 'Return', detailAr: 'بيرجع للعميل ويرجع للمخزن', detailEn: 'Refunded to the customer, restocked', x: 560, y: 180 },
  { id: 'menu', group: 'stock', ar: 'المنيو والوصفات', en: 'Menu & recipes', detailAr: 'كل طبق = مكونات بكميات', detailEn: 'Each dish = ingredients with quantities', x: 40, y: 330 },
  { id: 'stock', group: 'stock', ar: 'المخزون', en: 'Stock', detailAr: 'كل صنف وقد إيه في كل مخزن', detailEn: 'Every item, quantity per warehouse', x: 300, y: 330 },
  { id: 'purchases', group: 'stock', ar: 'المشتريات', en: 'Purchases', detailAr: 'أمر شراء ← استلام ← تكلفة جديدة', detailEn: 'Purchase order → receive → new cost', x: 560, y: 330 },
  { id: 'suppliers', group: 'stock', ar: 'الموردين', en: 'Suppliers', detailAr: 'علينا فلوس قد إيه ولكل واحد', detailEn: 'How much we owe, per supplier', x: 820, y: 330 },
  { id: 'credit', group: 'flow', ar: 'العملاء الآجل', en: 'Credit customers', detailAr: 'لينا عندهم فلوس وحد ائتمان', detailEn: 'They owe us, with a credit limit', x: 820, y: 180 },
  { id: 'expenses', group: 'back', ar: 'المصروفات', en: 'Expenses', detailAr: 'إيجار · مرتبات · كهربا · غاز · صيانة', detailEn: 'Rent · salaries · utilities · gas · repairs', x: 40, y: 480 },
  { id: 'reports', group: 'back', ar: 'التقارير', en: 'Reports', detailAr: 'مبيعات · تكلفة · أرباح · مستحقات', detailEn: 'Sales · food cost · profit · balances', x: 400, y: 480 },
  { id: 'owner', group: 'back', ar: 'صاحب المطعم', en: 'Owner', detailAr: 'قرارات من الأرقام، من أي مكان', detailEn: 'Decisions from the numbers, anywhere', x: 760, y: 480 },
];

export const EDGES = [
  { from: 'customer', to: 'order', ar: 'يطلب', en: 'orders' },
  { from: 'order', to: 'kitchen', ar: 'يتنفذ', en: 'is cooked' },
  { from: 'order', to: 'payment', ar: 'يتحاسب', en: 'is billed' },
  { from: 'payment', to: 'shift', ar: 'يدخل الخزنة', en: 'goes to drawer' },
  { from: 'payment', to: 'credit', ar: 'آجل', en: 'on account', dashed: true },
  { from: 'order', to: 'menu', ar: 'بياخد أسعار', en: 'takes prices', dashed: true },
  { from: 'menu', to: 'stock', ar: 'بينقص مكونات', en: 'consumes stock' },
  { from: 'stock', to: 'purchases', ar: 'لما يخلص', en: 'when low' },
  { from: 'purchases', to: 'suppliers', ar: 'بيتسجل علينا', en: 'becomes payable' },
  { from: 'suppliers', to: 'payment', ar: 'بنحاسبهم', en: 'we pay them', dashed: true },
  { from: 'payment', to: 'returns', ar: 'لو رجع', en: 'if returned', dashed: true },
  { from: 'returns', to: 'stock', ar: 'بيرجع مخزن', en: 'restocks' },
  { from: 'shift', to: 'reports', ar: 'يومية الخزنة', en: 'daily cash' },
  { from: 'stock', to: 'reports', ar: 'قيمة المخزون', en: 'stock value' },
  { from: 'expenses', to: 'reports', ar: 'مصروفات', en: 'costs' },
  { from: 'credit', to: 'reports', ar: 'مستحق لينا', en: 'receivables', dashed: true },
  { from: 'reports', to: 'owner', ar: 'قرار', en: 'decision' },
];

const W = 210;
const H = 84;

export function nodeText(node, lang) {
  return lang === 'en' ? node.en : node.ar;
}

export function renderSvg(lang = 'ar', { width = 1080 } = {}) {
  const pos = new Map(NODES.map((n) => [n.id, n]));
  const edges = EDGES.map((e) => {
    const a = pos.get(e.from);
    const b = pos.get(e.to);
    const ax = a.x + W / 2;
    const ay = a.y + H / 2;
    const bx = b.x + W / 2;
    const by = b.y + H / 2;
    // trim to node edges
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    const sx = ax + (dx / len) * (Math.abs(dx) > Math.abs(dy) ? W / 2 : H / 2);
    const sy = ay + (dy / len) * (Math.abs(dx) > Math.abs(dy) ? H / 2 : H / 2);
    const ex = bx - (dx / len) * (Math.abs(dx) > Math.abs(dy) ? W / 2 : H / 2);
    const ey = by - (dy / len) * (Math.abs(dx) > Math.abs(dy) ? H / 2 : H / 2);
    const mx = (sx + ex) / 2;
    const my = (sy + ey) / 2;
    const label = lang === 'en' ? e.en : e.ar;
    return `<g class="edge">
      <line x1="${sx}" y1="${sy}" x2="${ex}" y2="${ey}" stroke="#9aa3ad" stroke-width="1.6" ${e.dashed ? 'stroke-dasharray="5 4"' : ''} marker-end="url(#arrow)"/>
      <rect x="${mx - label.length * 3.6}" y="${my - 20}" width="${label.length * 7.2}" height="16" rx="4" fill="#ffffff" opacity="0.92"/>
      <text x="${mx}" y="${my - 8}" text-anchor="middle" font-size="11" fill="#4b5563">${escapeXml(label)}</text>
    </g>`;
  }).join('');

  const nodes = NODES.map((n) => {
    const g = GROUPS[n.group];
    const title = nodeText(n, lang);
    const detail = lang === 'en' ? n.detailEn : n.detailAr;
    return `<g class="node">
      <rect x="${n.x}" y="${n.y}" width="${W}" height="${H}" rx="14" fill="${g.fill}" stroke="${g.color}" stroke-width="1.6"/>
      <rect x="${n.x}" y="${n.y}" width="6" height="${H}" rx="3" fill="${g.color}"/>
      <text x="${n.x + W / 2}" y="${n.y + 32}" text-anchor="middle" font-size="15" font-weight="700" fill="#111827">${escapeXml(title)}</text>
      <text x="${n.x + W / 2}" y="${n.y + 54}" text-anchor="middle" font-size="11" fill="#4b5563">${escapeXml(detail.length > 34 ? detail.slice(0, 33) + '…' : detail)}</text>
    </g>`;
  }).join('');

  const legend = Object.values(GROUPS).map((g) => `<span><i style="background:${g.fill};border:1.5px solid ${g.color}"></i>${escapeXml(lang === 'en' ? g.en : g.ar)}</span>`).join('');

  return `<div class="diagram-wrap">
  <svg viewBox="0 0 ${width} 600" width="${width}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${lang === 'en' ? 'How the restaurant system connects' : 'خريطة ربط أجزاء النظام'}">
    <defs>
      <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M 0 0 L 10 5 L 0 10 z" fill="#9aa3ad"/>
      </marker>
    </defs>
    ${edges}
    ${nodes}
  </svg>
  <div class="legend">${legend}</div>
  </div>`;
}

function escapeXml(s) {
  return String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

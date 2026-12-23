// ESC/POS receipt bytes for an 80mm thermal printer (48 characters at the usual
// font). Two ways to use it: the browser route /sales/:id/escpos downloads the
// raw bytes, and scripts/print-tcp.mjs sends them straight to a network printer
// on port 9100. Arabic goes out in CP1256, which is the code page these
// printers understand.
import { encodeCp1256 } from './cp1256.js';

const ESC = 0x1B;
const GS = 0x1D;

export const CMD = {
  init: [ESC, 0x40],
  codePageArabic: [ESC, 0x74, 22], // 22 = CP1256
  alignLeft: [ESC, 0x61, 0],
  alignCenter: [ESC, 0x61, 1],
  boldOn: [ESC, 0x45, 1],
  boldOff: [ESC, 0x45, 0],
  doubleOn: [ESC, 0x21, 0x38], // double width and height
  sizeNormal: [ESC, 0x21, 0x00],
  feed3: [ESC, 0x64, 3],
  cut: [GS, 0x56, 66, 0], // partial cut with feed
  drawer: [ESC, 0x70, 0x00, 0x19, 0xFA],
};

/** Pad or cut a line to the printer width. */
export function fit(text, width, align = 'left') {
  const s = String(text ?? '');
  if (s.length >= width) return s.slice(0, width);
  const pad = width - s.length;
  if (align === 'right') return ' '.repeat(pad) + s;
  if (align === 'center') return ' '.repeat(Math.floor(pad / 2)) + s;
  return s + ' '.repeat(pad);
}

/** "name .... amount" on one line, amount kept whole. */
export function twoColumns(left, right, width) {
  const l = String(left ?? '');
  const r = String(right ?? '');
  const room = width - r.length - 1;
  const name = l.length > room ? `${l.slice(0, Math.max(0, room - 1))}…` : l;
  return name + ' '.repeat(Math.max(1, width - name.length - r.length)) + r;
}

const money = (cents) => (Number(cents || 0) / 100).toFixed(2);

/**
 * The receipt as bytes. Pure: give it the sale, the lines and the tenant, it
 * gives back what the printer should receive.
 */
export function buildReceipt({ tenant, sale, lines = [], payments = [], lang = 'ar', width = 48, drawer = false }) {
  const out = [];
  const push = (bytes) => { for (const b of bytes) out.push(b); };
  const text = (s) => push(encodeCp1256(`${s}\n`));
  const rule = () => text('-'.repeat(width));

  push(CMD.init);
  push(CMD.codePageArabic);

  push(CMD.alignCenter);
  push(CMD.doubleOn);
  text(tenant?.name || '');
  push(CMD.sizeNormal);
  if (tenant?.name_en) text(tenant.name_en);
  if (tenant?.address) text(tenant.address);
  if (tenant?.tax_number) text(`Tax No: ${tenant.tax_number}`);
  push(CMD.alignLeft);
  rule();
  text(twoColumns(sale?.number || '', String(sale?.created_at || '').slice(0, 16).replace('T', ' '), width));
  const channel = { dine_in: { ar: 'صالة', en: 'Dine-in' }, takeaway: { ar: 'تيك أواي', en: 'Takeaway' }, delivery: { ar: 'دليفري', en: 'Delivery' }, qr: { ar: 'QR', en: 'QR' } };
  const ch = channel[sale?.channel];
  if (ch) text(twoColumns(lang === 'en' ? ch.en : ch.ar, sale?.table_code || '', width));
  rule();
  for (const line of lines) {
    text(twoColumns(`${line.name_snapshot || line.name} x${line.qty}`, money(line.line_total_cents), width));
  }
  rule();
  text(twoColumns(lang === 'en' ? 'Subtotal' : 'الإجمالي', money(sale?.subtotal_cents), width));
  if (sale?.discount_cents) text(twoColumns(lang === 'en' ? 'Discount' : 'خصم', `-${money(sale.discount_cents)}`, width));
  if (sale?.service_cents) text(twoColumns(lang === 'en' ? 'Service' : 'خدمة', money(sale.service_cents), width));
  text(twoColumns(lang === 'en' ? 'VAT' : 'ضريبة', money(sale?.tax_cents), width));
  push(CMD.boldOn);
  text(twoColumns(lang === 'en' ? 'TOTAL' : 'الإجمالي', money(sale?.total_cents), width));
  push(CMD.boldOff);
  for (const p of payments) {
    const label = { cash: { ar: 'كاش', en: 'Cash' }, card: { ar: 'فيزا', en: 'Card' }, wallet: { ar: 'محفظة', en: 'Wallet' }, credit: { ar: 'آجل', en: 'Credit' } }[p.method];
    text(twoColumns(lang === 'en' ? (label?.en || p.method) : (label?.ar || p.method), money(p.amount_cents), width));
  }
  rule();
  push(CMD.alignCenter);
  text(tenant?.receipt_footer || (lang === 'en' ? 'Thank you' : 'شكرًا لزيارتكم'));
  if (drawer) push(CMD.drawer);
  push(CMD.feed3);
  push(CMD.cut);
  return Uint8Array.from(out);
}

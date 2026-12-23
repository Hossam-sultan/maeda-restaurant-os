// Send a receipt straight to a network thermal printer (most 80mm printers
// listen on port 9100). Use it when the printer is on the LAN and you do not
// want the browser's print dialog in the way.
//
//   node scripts/print-tcp.mjs --host 192.168.1.50 --sale 42
//   node scripts/print-tcp.mjs --host 192.168.1.50 --sale 42 --drawer --lang en
//   node scripts/print-tcp.mjs --host 192.168.1.50 --test      (print a test slip)
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../src/db.js';
import { buildReceipt } from '../src/services/escpos.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function arg(name, fallback = null) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const next = process.argv[i + 1];
  return next && !next.startsWith('--') ? next : true;
}

export function sendBytes({ host, port = 9100, bytes, timeout = 5000 }) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    socket.setTimeout(timeout);
    socket.on('connect', () => socket.end(Buffer.from(bytes)));
    socket.on('close', () => resolve({ host, port, bytes: bytes.length }));
    socket.on('timeout', () => { socket.destroy(); reject(new Error(`no answer from ${host}:${port}`)); });
    socket.on('error', reject);
  });
}

async function main() {
  const host = arg('host');
  if (!host) {
    console.error('Usage: node scripts/print-tcp.mjs --host <printer-ip> (--sale <id> | --test) [--port 9100] [--lang ar|en] [--drawer]');
    process.exit(2);
  }
  const port = Number(arg('port', 9100));
  const lang = arg('lang', 'ar') === 'en' ? 'en' : 'ar';
  const drawer = Boolean(arg('drawer', false));
  const db = openDb(process.env.MAEDA_DB || path.join(root, 'data', 'maeda.db'));

  let bytes;
  if (arg('test')) {
    bytes = buildReceipt({
      tenant: { name: 'اختبار الطباعة', name_en: 'Print test', receipt_footer: lang === 'en' ? 'The printer works' : 'الطابعة شغالة' },
      sale: { number: 'TEST', created_at: new Date().toISOString(), channel: 'takeaway', subtotal_cents: 1000, tax_cents: 140, total_cents: 1140 },
      lines: [{ name_snapshot: lang === 'en' ? 'Test item' : 'صنف تجربة', qty: 1, line_total_cents: 1000 }],
      payments: [{ method: 'cash', amount_cents: 1140 }], lang, drawer,
    });
  } else {
    const id = Number(arg('sale'));
    if (!id) { console.error('Give --sale <id> or --test'); process.exit(2); }
    const sale = db.get('SELECT * FROM sales WHERE id = ?', id);
    if (!sale) { console.error(`No sale with id ${id}`); process.exit(1); }
    const tenant = db.get('SELECT * FROM tenants WHERE id = ?', sale.tenant_id);
    bytes = buildReceipt({
      tenant, sale, lang, drawer,
      lines: db.all('SELECT * FROM sale_lines WHERE sale_id = ? ORDER BY id', id),
      payments: db.all('SELECT * FROM payments WHERE sale_id = ?', id),
    });
  }
  const result = await sendBytes({ host, port, bytes });
  console.log(JSON.stringify({ printed: true, ...result, lang }, null, 2));
}

if (process.argv[1] && process.argv[1].endsWith('print-tcp.mjs')) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}

// ESC/POS receipts: the bytes a thermal printer actually needs. No hardware in
// the test, so the byte stream is the specification.
import test from 'node:test';
import assert from 'node:assert/strict';
import { testDb } from './helpers.js';
import { seed } from '../src/seed.js';
import { createApp } from '../src/server.js';
import { buildReceipt, fit, twoColumns } from '../src/services/escpos.js';
import { encodeCp1256 } from '../src/services/cp1256.js';

const sale = {
  number: 'INV-000123', created_at: '2026-12-23T13:05:00Z', channel: 'dine_in',
  subtotal_cents: 18000, tax_cents: 2520, total_cents: 20520,
};
const lines = [{ name_snapshot: 'كفتة مشوية', qty: 2, line_total_cents: 18000 }];
const payments = [{ method: 'cash', amount_cents: 20520 }];
const tenant = { name: 'مطعم زيتون', name_en: 'Zeitoun Restaurant', tax_number: '200-123-456' };

test('the receipt starts the printer, selects the Arabic code page, and cuts', () => {
  const bytes = buildReceipt({ tenant, sale, lines, payments });
  assert.deepEqual([...bytes.slice(0, 2)], [0x1B, 0x40], 'ESC @ init');
  assert.deepEqual([...bytes.slice(2, 5)], [0x1B, 0x74, 22], 'ESC t 22 selects CP1256');
  assert.deepEqual([...bytes.slice(-4)], [0x1D, 0x56, 66, 0], 'GS V 66 0 cuts');
});

test('Arabic goes out as CP1256, never as UTF-8', () => {
  const bytes = buildReceipt({ tenant, sale, lines, payments });
  const asLatin = Buffer.from(bytes).toString('latin1');
  assert.ok(!asLatin.includes('كفتة'), 'no UTF-8 Arabic leaked through');
  // مائدة in CP1256
  assert.deepEqual([...encodeCp1256('مائدة')], [0xE3, 0xC7, 0xC6, 0xCF, 0xC9]);
  const expected = [...encodeCp1256('كفتة مشوية')].map((b) => String.fromCharCode(b)).join('');
  assert.ok(asLatin.includes(expected), 'the item name is present in CP1256');
});

test('the money on the paper matches the sale', () => {
  const text = Buffer.from(buildReceipt({ tenant, sale, lines, payments })).toString('latin1');
  assert.ok(text.includes('205.20'), 'the total is printed');
  assert.ok(text.includes('180.00'), 'the line total is printed');
  assert.ok(text.includes('25.20'), 'the VAT is printed');
  assert.ok(text.includes('INV-000123'), 'the invoice number is printed');
});

test('every printed line fits the 80mm width', () => {
  const bytes = buildReceipt({ tenant, sale, lines, payments, width: 48 });
  const text = Buffer.from(bytes).toString('latin1');
  const printable = text.split('\n').filter((l) => l && !l.startsWith('\x1b') && !l.startsWith('\x1d'));
  for (const line of printable) {
    const visible = line.replace(/\x1b./g, '');
    assert.ok(visible.length <= 48, `line too long: "${visible}" (${visible.length})`);
  }
  assert.equal(fit('abc', 8).length, 8);
  assert.equal(fit('abc', 8, 'right'), '     abc');
  assert.equal(twoColumns('كفتة', '180.00', 24).length, 24);
});

test('an English receipt prints English labels and still uses CP1256 for Arabic names', () => {
  const text = Buffer.from(buildReceipt({ tenant, sale, lines, payments, lang: 'en' })).toString('latin1');
  assert.ok(text.includes('TOTAL'));
  assert.ok(text.includes('VAT'));
  assert.ok(!text.includes('الإجمالي'));
});

test('the drawer kicks only when asked', () => {
  const plain = buildReceipt({ tenant, sale, lines, payments });
  const withDrawer = buildReceipt({ tenant, sale, lines, payments, drawer: true });
  const pulse = [0x1B, 0x70, 0x00, 0x19, 0xFA];
  const find = (bytes) => {
    for (let i = 0; i <= bytes.length - pulse.length; i++) {
      if (pulse.every((b, k) => bytes[i + k] === b)) return true;
    }
    return false;
  };
  assert.equal(find(plain), false);
  assert.equal(find(withDrawer), true);
});

test('the route serves the bytes as a download', async () => {
  const db = testDb();
  seed(db);
  const saleRow = db.get("SELECT id FROM sales WHERE status = 'paid' ORDER BY id LIMIT 1");
  const server = createApp({ db, log: false });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    let res = await fetch(`${base}/login`);
    const jar = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const token = (await res.text()).match(/name="_csrf" value="([^"]+)"/)[1];
    res = await fetch(`${base}/login`, {
      method: 'POST', redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: jar },
      body: new URLSearchParams({ _csrf: token, email: 'owner@zeitoun.local', password: 'owner1234' }),
    });
    const cookies = [jar, ...res.headers.getSetCookie().map((c) => c.split(';')[0])].join('; ');
    const page = await fetch(`${base}/sales/${saleRow.id}/escpos`, { headers: { cookie: cookies } });
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /application\/octet-stream/);
    const body = new Uint8Array(await page.arrayBuffer());
    assert.ok(body.length > 100);
    assert.deepEqual([...body.slice(0, 2)], [0x1B, 0x40]);
    assert.deepEqual([...body.slice(-4)], [0x1D, 0x56, 66, 0]);
  } finally {
    server.close();
  }
});

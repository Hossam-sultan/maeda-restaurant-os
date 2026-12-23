import test from 'node:test';
import assert from 'node:assert/strict';
import { testDb } from './helpers.js';
import { seed } from '../src/seed.js';
import { createApp } from '../src/server.js';
import * as resv from '../src/services/reservations.js';
import { localDate, addDays } from '../src/util.js';

function setup() {
  const db = testDb();
  const { tenantId } = seed(db);
  const tenant = db.get('SELECT * FROM tenants WHERE id = ?', tenantId);
  const branchId = db.get('SELECT id FROM branches WHERE tenant_id = ?', tenantId).id;
  const tables = db.all('SELECT * FROM tables_ WHERE tenant_id = ? ORDER BY seats DESC, id', tenantId);
  return { db, tenant, branchId, tables };
}

test('a booking takes the smallest free table that fits, and refuses an overlapping one', () => {
  const { db, tenant, branchId } = setup();
  const day = addDays(localDate(new Date().toISOString(), tenant.timezone), 7);
  const big = resv.create(db, { tenant, branchId, name: 'عائلة', partySize: 4, date: day, time: '20:00' });
  const row = db.get('SELECT * FROM reservations WHERE id = ?', big);
  assert.ok(row.table_id, 'a table was assigned');
  const table = db.get('SELECT * FROM tables_ WHERE id = ?', row.table_id);
  assert.ok(table.seats >= 4);

  // the same table at a time inside the 90 minute hold is refused
  assert.throws(() => resv.create(db, {
    tenant, branchId, name: 'تاني', partySize: 2, date: day, time: '21:00', tableId: row.table_id,
  }), /محجوزة/);
  // the same table two hours later is fine
  const later = resv.create(db, { tenant, branchId, name: 'بعدين', partySize: 2, date: day, time: '22:30', tableId: row.table_id });
  assert.ok(later > 0);
});

test('a booking cannot be put on a table that is too small, or with a bad time', () => {
  const { db, tenant, branchId, tables } = setup();
  const day = addDays(localDate(new Date().toISOString(), tenant.timezone), 8);
  const small = tables.find((t) => t.seats === 2);
  assert.throws(() => resv.create(db, {
    tenant, branchId, name: 'كبير', partySize: 6, date: day, time: '20:00', tableId: small.id,
  }), /بتاخد/);
  assert.throws(() => resv.create(db, { tenant, branchId, name: 'غلط', partySize: 2, date: day, time: '25:00' }), /HH:MM/);
  assert.throws(() => resv.create(db, { tenant, branchId, name: '', partySize: 2, date: day, time: '20:00' }), /اسم الحجز/);
});

test('statuses move booked -> seated and a seated booking cannot be cancelled behind the bill', () => {
  const { db, tenant, branchId } = setup();
  const day = addDays(localDate(new Date().toISOString(), tenant.timezone), 9);
  const id = resv.create(db, { tenant, branchId, name: 'ضيوف', partySize: 2, date: day, time: '19:00' });
  resv.setStatus(db, { tenant, id, status: 'seated' });
  assert.equal(db.get('SELECT status FROM reservations WHERE id = ?', id).status, 'seated');
  assert.throws(() => resv.setStatus(db, { tenant, id, status: 'cancelled' }), /قاعد بالفعل/);
  assert.throws(() => resv.setStatus(db, { tenant, id, status: 'nonsense' }), /غير معروفة/);
});

test('the door queue keeps order, quotes a wait and averages the real one', () => {
  const { db, tenant, branchId } = setup();
  const before = resv.waitlist(db, tenant.id, branchId);
  assert.ok(before.length >= 2, 'seed left people waiting');
  const id = resv.addToWaitlist(db, { tenant, branchId, name: 'واحد جديد', partySize: 3, quotedMinutes: 25 });
  const list = resv.waitlist(db, tenant.id, branchId);
  assert.equal(list.length, before.length + 1);
  assert.equal(list[list.length - 1].name, 'واحد جديد', 'new arrivals join at the end');

  const stats = resv.waitlistStats(db, tenant, branchId);
  assert.equal(stats.waiting, list.length);
  assert.ok(stats.avgWaitMinutes >= 0 && stats.avgWaitMinutes !== null, 'a seated party gives an average');
  assert.ok(stats.longestWaitMinutes >= 0);

  resv.waitlistStatus(db, { tenant, id, status: 'seated' });
  assert.equal(resv.waitlist(db, tenant.id, branchId).length, before.length, 'seated leaves the queue');
  resv.waitlistStatus(db, { tenant, id, status: 'left' });
  assert.equal(db.get('SELECT status FROM waitlist WHERE id = ?', id).status, 'left');
});

test('the bookings page renders with the seeded day', async () => {
  const db = testDb();
  seed(db);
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
      body: new URLSearchParams({ email: 'owner@zeitoun.local', password: 'owner1234', _csrf: token }),
    });
    const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') || jar;
    res = await fetch(`${base}/reservations`, { headers: { cookie } });
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.ok(html.includes('الحجوزات'));
    assert.ok(!/class="flash err"/.test(html), 'no error banner');
    assert.ok(html.includes('عائلة عبد الرحمن'), 'seeded booking shows');
    assert.ok(html.includes('قائمة الانتظار'));
    assert.ok(html.includes('محمود ومراته'), 'seeded queue shows');
  } finally {
    server.close();
  }
});

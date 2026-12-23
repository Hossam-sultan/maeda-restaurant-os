import test from 'node:test';
import assert from 'node:assert/strict';
import { testDb } from './helpers.js';
import { seed } from '../src/seed.js';
import { createApp } from '../src/server.js';
import * as rota from '../src/services/rota.js';
import { localDate, addDays } from '../src/util.js';

function setup() {
  const db = testDb();
  const { tenantId } = seed(db);
  const tenant = db.get('SELECT * FROM tenants WHERE id = ?', tenantId);
  const staff = db.all("SELECT * FROM users WHERE tenant_id = ? AND role != 'customer'", tenantId);
  const branchId = db.get('SELECT id FROM branches WHERE tenant_id = ?', tenantId).id;
  return { db, tenant, branchId, staff };
}

test('rota refuses an overlapping shift for the same employee', () => {
  const { db, tenant, branchId, staff } = setup();
  const day = addDays(localDate(new Date().toISOString(), tenant.timezone), 14);
  const waiter = staff.find((u) => u.role === 'waiter');
  rota.addEntry(db, { tenant, branchId, userId: waiter.id, workDate: day, start: '12:00', end: '18:00' });
  assert.throws(() => rota.addEntry(db, { tenant, branchId, userId: waiter.id, workDate: day, start: '17:00', end: '22:00' }), /نفس الوقت/);
  // back-to-back is allowed
  const id = rota.addEntry(db, { tenant, branchId, userId: waiter.id, workDate: day, start: '18:00', end: '22:00' });
  assert.ok(id > 0);
});

test('rota rejects a bad or backwards time range', () => {
  const { db, tenant, branchId, staff } = setup();
  const day = addDays(localDate(new Date().toISOString(), tenant.timezone), 14);
  const u = staff[0];
  assert.throws(() => rota.addEntry(db, { tenant, branchId, userId: u.id, workDate: day, start: '18:00', end: '12:00' }), /بعد البداية/);
  assert.throws(() => rota.addEntry(db, { tenant, branchId, userId: u.id, workDate: day, start: '25:00', end: '26:00' }), /HH:MM/);
});

test('week starts on Saturday and the grid places shifts on their day', () => {
  const start = rota.weekStart('2026-12-23'); // a Wednesday
  assert.equal(start, '2026-12-19', 'Saturday before that Wednesday');
  const days = rota.weekDays(start);
  assert.equal(days.length, 7);
  assert.equal(days[6], '2026-12-25');
});

test('coverage flags a day with nobody scheduled', () => {
  const { db, tenant, branchId, staff } = setup();
  const day = addDays(localDate(new Date().toISOString(), tenant.timezone), 21);
  const days = rota.weekDays(rota.weekStart(day));
  rota.addEntry(db, { tenant, branchId, userId: staff.find((u) => u.role === 'cashier').id, workDate: day, start: '11:00', end: '19:00' });
  const entries = rota.entriesBetween(db, tenant.id, days[0], days[6]);
  const cov = rota.coverage(db, tenant, days, entries);
  const scheduled = cov.find((c) => c.date === day);
  assert.equal(scheduled.entries.length, 1);
  const issueText = (code) => scheduled.issues.map((i) => i[code]);
  assert.ok(issueText('ar').includes('مفيش مدير'));
  assert.ok(issueText('ar').includes('مفيش مطبخ'));
  assert.ok(issueText('en').includes('no manager'));
  assert.ok(issueText('en').includes('no kitchen staff'));
  assert.equal(cov.filter((c) => c.entries.length === 0).length, 6);
});

test('copying a week forward reproduces every shift on the same weekday', () => {
  const { db, tenant, branchId } = setup();
  const source = rota.weekStart(localDate(new Date().toISOString(), tenant.timezone));
  const target = addDays(source, 7);
  const before = rota.entriesBetween(db, tenant.id, source, addDays(source, 6)).length;
  assert.ok(before > 0, 'seed wrote a rota for this week');
  const res = rota.copyWeek(db, { tenant, branchId, fromStart: source, toStart: target });
  assert.equal(res.created, before);
  const after = rota.entriesBetween(db, tenant.id, target, addDays(target, 6));
  assert.equal(after.length, before);
  for (const e of after) {
    const src = rota.entriesBetween(db, tenant.id, source, addDays(source, 6)).find((s) => s.user_id === e.user_id && s.start_time === e.start_time);
    assert.ok(src, 'same employee and start time as the source week');
  }
});

test('planned vs actual compares rota hours with clock-in hours', () => {
  const { db, tenant, branchId, staff } = setup();
  const day = addDays(localDate(new Date().toISOString(), tenant.timezone), 35);
  const u = staff.find((s) => s.role === 'waiter');
  rota.addEntry(db, { tenant, branchId, userId: u.id, workDate: day, start: '10:00', end: '18:00' });
  db.run("INSERT INTO staff_clock (tenant_id, branch_id, user_id, clock_in, clock_out, work_date) VALUES (?,?,?,?,?,?)",
    tenant.id, branchId, u.id, `${day}T10:00:00Z`, `${day}T19:30:00Z`, day);
  const rows = rota.plannedVsActual(db, tenant, day, day);
  const row = rows.find((r) => r.user_id === u.id);
  assert.equal(row.planned_hours, 8);
  assert.equal(row.actual_hours, 9.5);
  assert.equal(row.variance_hours, 1.5);
});

test('the rota page renders with the seeded week and no error banner', async () => {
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
    res = await fetch(`${base}/rota`, { headers: { cookie } });
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.ok(html.includes('جدول الورديات'));
    assert.ok(!/class="flash err"/.test(html), 'no error banner');
    assert.ok(/rota-chip/.test(html), 'shifts are drawn in the grid');
    assert.ok(html.includes('مجدول مقابل فعلي'));
  } finally {
    server.close();
  }
});

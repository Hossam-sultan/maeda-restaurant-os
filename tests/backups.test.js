// The database is the restaurant, so these tests are about not losing it: a
// daily copy beside it, an honest last-backup line, a clear message when the
// file did not open cleanly, and a warning before a till window closes on an
// open bill.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { testDb } from './helpers.js';
import { seed } from '../src/seed.js';
import { createApp } from '../src/server.js';
import { openDb } from '../src/db.js';
import * as backups from '../src/services/backups.js';

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'maeda-backup-'));
}

test('the daily backup writes one copy a day and does not write a second', () => {
  const dir = tmpDir();
  const dbFile = path.join(dir, 'maeda.db');
  const db = openDb(dbFile);
  seed(db);
  const first = backups.dailyBackup(db, { dbFile, timezone: 'Africa/Cairo', now: Date.parse('2026-12-23T09:00:00Z') });
  assert.ok(first.path, 'a copy was written');
  assert.ok(fs.existsSync(first.path));
  assert.ok(first.size > 0);
  const again = backups.dailyBackup(db, { dbFile, timezone: 'Africa/Cairo', now: Date.parse('2026-12-23T21:00:00Z') });
  assert.equal(again.skipped, 'already-today');
  assert.equal(backups.listBackups(backups.backupDirFor(dbFile)).length, 1);
  db.close();
});

test('the copy is a working database, not a partial file', () => {
  const dir = tmpDir();
  const dbFile = path.join(dir, 'maeda.db');
  const db = openDb(dbFile);
  const { tenantId } = seed(db);
  const out = backups.dailyBackup(db, { dbFile, now: Date.parse('2026-12-23T09:00:00Z') });
  db.close();
  const restored = openDb(out.path);
  assert.equal(restored.get('SELECT COUNT(*) AS n FROM tenants WHERE id = ?', tenantId).n, 1);
  assert.ok(restored.get('SELECT COUNT(*) AS n FROM sales').n > 0);
  restored.close();
});

test('old copies are pruned and the newest are kept', () => {
  const dir = tmpDir();
  const dbFile = path.join(dir, 'maeda.db');
  const db = openDb(dbFile);
  seed(db);
  const keep = 3;
  for (let day = 1; day <= 6; day++) {
    backups.dailyBackup(db, { dbFile, keep, now: Date.parse(`2026-12-0${day}T09:00:00Z`) });
  }
  const left = backups.listBackups(backups.backupDirFor(dbFile));
  assert.equal(left.length, keep);
  assert.deepEqual(left.map((b) => b.date), ['2026-12-06', '2026-12-05', '2026-12-04']);
  db.close();
});

test('the last-backup line says how old the copy is, and flags a stale one', () => {
  const dir = tmpDir();
  const dbFile = path.join(dir, 'maeda.db');
  const db = openDb(dbFile);
  seed(db);
  const empty = backups.backupHealth(backups.backupDirFor(dbFile));
  assert.equal(empty.last, null);
  assert.equal(empty.stale, true);
  const out = backups.dailyBackup(db, { dbFile, now: Date.parse('2026-12-23T09:00:00Z') });
  const dir2 = backups.backupDirFor(dbFile);
  const sameDay = backups.backupHealth(dir2, { today: '2026-12-23' });
  assert.equal(sameDay.last.path, out.path);
  assert.equal(sameDay.ageDays, 0);
  assert.equal(sameDay.stale, false);
  const yesterday = backups.backupHealth(dir2, { today: '2026-12-24' });
  assert.equal(yesterday.ageDays, 1);
  assert.equal(yesterday.stale, false);
  const stale = backups.backupHealth(dir2, { today: '2026-12-26' });
  assert.equal(stale.ageDays, 3);
  assert.equal(stale.stale, true);
  db.close();
});

test('a healthy database reports itself healthy, an empty one does not pretend to be a fresh install', () => {
  const dir = tmpDir();
  const dbFile = path.join(dir, 'maeda.db');
  const db = openDb(dbFile);
  seed(db);
  const healthy = backups.inspectDatabase(db, dbFile);
  assert.equal(healthy.healthy, true);
  assert.equal(healthy.integrity, 'ok');
  assert.equal(healthy.empty, false);
  assert.equal(healthy.suspicious, false);
  db.close();

  // a file with bytes in it but no restaurant: the case that must not look like
  // a new installation
  const brokenFile = path.join(dir, 'broken.db');
  const broken = openDb(brokenFile);
  const empty = backups.inspectDatabase(broken, brokenFile);
  assert.equal(empty.tenants, 0);
  assert.equal(empty.suspicious, true);
  broken.close();
});

test('an empty database page names the newest backup instead of saying "not set up"', async () => {
  const dir = tmpDir();
  const dbFile = path.join(dir, 'maeda.db');
  const db = openDb(dbFile);
  db.exec('CREATE TABLE IF NOT EXISTS tenants (id INTEGER PRIMARY KEY)'); // bytes on disk, no restaurant
  db.close();
  const reopened = openDb(dbFile);
  const server = createApp({ db: reopened, dbFile, log: false });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const res = await fetch(`${base}/login?lang=en`);
    const html = await res.text();
    assert.equal(res.status, 503);
    assert.match(html, /did not open cleanly/);
    assert.match(html, /Integrity check/);
    assert.match(html, /not a fresh install/);
    const arabic = await (await fetch(`${base}/login`)).text();
    assert.match(arabic, /قاعدة البيانات مش سليمة/, 'the page speaks Arabic by default');
  } finally {
    server.close();
    reopened.close();
  }
});

test('the dashboard shows the last backup and warns when there is none', async () => {
  const dir = tmpDir();
  const dbFile = path.join(dir, 'maeda.db');
  const db = openDb(dbFile);
  seed(db);
  const server = createApp({ db, dbFile, log: false });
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
    let page = await (await fetch(`${base}/`, { headers: { cookie: cookies } })).text();
    assert.match(page, /Last backup|آخر نسخة احتياطية/);
    assert.match(page, /There is no backup beside the database|مفيش نسخة احتياطية/);

    backups.dailyBackup(db, { dbFile });
    page = await (await fetch(`${base}/`, { headers: { cookie: cookies } })).text();
    assert.ok(!/There is no backup beside the database/.test(page), 'the warning clears once a copy exists');
    assert.match(page, /KB/);
  } finally {
    server.close();
    db.close();
  }
});

test('a till with an open bill warns before the window closes', async () => {
  const db = testDb();
  const { tenantId } = seed(db);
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
    const openSale = db.get("SELECT id FROM sales WHERE status = 'open' LIMIT 1");
    const page = await (await fetch(`${base}/orders/${openSale.id}`, { headers: { cookie: cookies } })).text();
    assert.match(page, /data-unsaved="[^"]+"/, 'the order page is marked as holding an open bill');
    // a paid bill is not marked
    const paidSale = db.get("SELECT id FROM sales WHERE status = 'paid' LIMIT 1");
    const paidPage = await (await fetch(`${base}/orders/${paidSale.id}`, { headers: { cookie: cookies } })).text();
    assert.ok(!/data-unsaved=/.test(paidPage), 'a paid bill carries no warning');
    void tenantId;
  } finally {
    server.close();
  }
});

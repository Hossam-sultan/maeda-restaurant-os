// Two rules the interface has to keep: every user-visible string follows the
// interface language, and the reports list matches the reports that exist.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { testDb } from './helpers.js';
import { seed } from '../src/seed.js';
import { createApp } from '../src/server.js';
import { REPORT_LIST } from '../src/views/pages4.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ARABIC = /[\u0600-\u06FF]/;
// A line may carry Arabic when it goes through the translator, when it is a
// bilingual label ("عربي · English") meant to show both, or when it is part of
// a `lang === 'en' ? ... : ...` expression.
const TRANSLATED = /t\(lang|t\(ctx\.lang|t_\(|tr\(|flash\(|ar:|\.ar\b|'ar'|"ar"/;
const BILINGUAL_LABEL = /(['"`])[^'"`]* · [A-Za-z][^'"`]*\1/;
// Arabic punctuation is a separator, not a word: '،' joins option names.
const PUNCTUATION = /'، '/g;

function files(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) files(p, out);
    else if (entry.name.endsWith('.js')) out.push(p);
  }
  return out;
}

test('no user-visible Arabic is hardcoded outside the translation layer', () => {
  const offenders = [];
  const dirs = ['views', 'routes'].map((d) => path.join(root, 'src', d));
  const all = dirs.flatMap((d) => files(d));
  for (const file of all) {
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, i) => {
      // a deliberate exemption carries its reason on the line above
      if (/i18n-exempt/.test(line) || lines.slice(Math.max(0, i - 3), i).some((l) => /i18n-exempt/.test(l))) return;
      const bare = line.replace(PUNCTUATION, '');
      if (!ARABIC.test(bare)) return;
      if (TRANSLATED.test(line)) return;
      if (BILINGUAL_LABEL.test(bare)) return;
      // a data pair on one line: 'عربي', 'English'
      if (/['"`][^'"`]*[\u0600-\u06FF][^'"`]*['"`][^;]*?['"`][A-Za-z][^'"`]*['"`]/.test(bare)) return;
      const context = lines.slice(Math.max(0, i - 2), i + 1).join('\n');
      if (/lang === 'en'|lang === 'ar'/.test(context)) return;
      offenders.push(`${path.relative(root, file)}:${i + 1}: ${line.trim().slice(0, 100)}`);
    });
  }
  assert.deepEqual(offenders, [], `hardcoded Arabic outside the translator:\n${offenders.join('\n')}`);
});

test('the dashboard alerts follow the interface language', async () => {
  const { analytics } = await import('../src/services/analytics.js');
  const db = testDb();
  const { tenantId } = seed(db);
  const tenant = db.get('SELECT * FROM tenants WHERE id = ?', tenantId);
  const a = analytics(db, tenant, { days: 7 });
  assert.ok(a.alerts.length > 0, 'the demo has alerts to show');
  for (const alert of a.alerts) {
    assert.ok(alert.ar && alert.en, `alert has both languages: ${JSON.stringify(alert)}`);
    assert.notEqual(alert.ar, alert.en);
  }
});

test('the reports list has one entry per report, with no key used twice', () => {
  const keys = REPORT_LIST.map((r) => r.key);
  assert.equal(new Set(keys).size, keys.length, `duplicate report key: ${keys.join(', ')}`);
  assert.equal(REPORT_LIST.length, 17);
  for (const r of REPORT_LIST) {
    assert.ok(r.ar && r.en, `${r.key} has both labels`);
    assert.match(r.key, /^[a-z][a-z-]*$/);
  }
});

test('every report in the list opens the report it names', async () => {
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
      body: new URLSearchParams({ _csrf: token, email: 'owner@zeitoun.local', password: 'owner1234' }),
    });
    const cookies = [jar, ...res.headers.getSetCookie().map((c) => c.split(';')[0])].join('; ');
    const titles = new Map();
    for (const r of REPORT_LIST) {
      const page = await fetch(`${base}/reports/${r.key}`, { headers: { cookie: cookies } });
      assert.equal(page.status, 200, `${r.key} answered ${page.status}`);
      const html = await page.text();
      const title = (html.match(/<h1[^>]*>([^<]+)<\/h1>/) || [])[1] || '';
      assert.ok(title.trim(), `${r.key} rendered a title`);
      titles.set(r.key, title.trim());
    }
    // the two that used to share a key now open different pages
    assert.notEqual(titles.get('hours'), titles.get('labour-hours'));
    assert.equal(new Set(titles.values()).size, REPORT_LIST.length, 'each report has its own title');
  } finally {
    server.close();
  }
});

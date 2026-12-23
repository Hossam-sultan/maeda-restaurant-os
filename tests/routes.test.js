// Every GET route must render for an owner. This is the test that catches a page
// whose view function was never imported: the route exists, the render throws.
import test from 'node:test';
import assert from 'node:assert/strict';
import { testDb } from './helpers.js';
import { seed } from '../src/seed.js';
import { createApp } from '../src/server.js';
import coreRoutes from '../src/routes/core.js';
import stockRoutes from '../src/routes/stock.js';
import adminRoutes from '../src/routes/admin.js';

const GET_ROUTES = [...coreRoutes, ...stockRoutes, ...adminRoutes]
  .filter((r) => r.method === 'GET' && r.path !== '/portal' && r.path !== '/portal/orders/:id');

function concrete(path, db) {
  const variant = db.get('SELECT id FROM menu_items WHERE variant_of IS NOT NULL LIMIT 1')?.id ?? 1;
  const withOptions = db.get('SELECT DISTINCT menu_item_id AS id FROM menu_option_groups LIMIT 1')?.id ?? 1;
  const fixed = {
    '/pos/variants': `/pos/variants?item=${variant}`,
    '/pos/options': `/pos/options?item=${withOptions}`,
    '/reports/:name': '/reports/sales',
    '/library/:id': '/library/daily-sales',
  };
  if (fixed[path]) return fixed[path];
  return path
    .replace(':token', db.get('SELECT qr_token FROM tables_ LIMIT 1')?.qr_token ?? 'x')
    .replace(/:[a-z_]+/g, '1');
}

test('every GET page renders for the owner', async () => {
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
      body: new URLSearchParams({ _csrf: token, email: 'owner@zeitoun.local', password: 'owner1234' }).toString(),
    });
    const sid = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const cookie = `${jar}; ${sid}`;

    const failures = [];
    for (const route of GET_ROUTES) {
      const path = concrete(route.path, db);
      const page = await fetch(base + path, { headers: { cookie }, redirect: 'manual' });
      const html = await page.text();
      const crashed = /flash err/.test(html) || page.status >= 400;
      if (crashed) failures.push(`${path} → ${page.status} ${(html.match(/flash err">([^<]*)/) || [])[1] || ''}`);
    }
    assert.deepEqual(failures, [], `pages that failed to render:\n${failures.join('\n')}`);

    // the customer portal has its own login
    let r2 = await fetch(`${base}/login`);
    const jar2 = r2.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const tok2 = (await r2.text()).match(/name="_csrf" value="([^"]+)"/)[1];
    r2 = await fetch(`${base}/login`, {
      method: 'POST', redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: jar2 },
      body: new URLSearchParams({ _csrf: tok2, email: 'customer@zeitoun.local', password: 'customer1234' }).toString(),
    });
    const sid2 = r2.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const portal = await fetch(`${base}/portal`, { headers: { cookie: `${jar2}; ${sid2}` } });
    const portalHtml = await portal.text();
    assert.equal(portal.status, 200, 'customer portal renders');
    assert.ok(!/flash err/.test(portalHtml), 'customer portal has no error banner');
  } finally { server.close(); }
});

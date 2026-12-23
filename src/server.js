import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { DEMO } from './demo.js';
import * as backups from './services/backups.js';
import { sessionUser, login, logout, csrfOk, can, PERMS } from './auth.js';
import { layout, t } from './views/layout.js';
import coreRoutes from './routes/core.js';
import stockRoutes from './routes/stock.js';
import adminRoutes from './routes/admin.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const ROUTES = [...coreRoutes, ...stockRoutes, ...adminRoutes].map((r) => ({ ...r, regex: toRegex(r.path) }));

function toRegex(pattern) {
  const parts = pattern.split('/').filter(Boolean).map((seg) => {
    if (!seg.startsWith(':')) return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const dot = seg.indexOf('.');
    const name = dot === -1 ? seg.slice(1) : seg.slice(1, dot);
    const suffix = dot === -1 ? '' : seg.slice(dot).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return `(?<${name}>[^/]+?)${suffix}`;
  });
  return new RegExp(`^/${parts.join('/')}/?$`);
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > -1) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function readBody(req, limit = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function parseForm(raw) {
  const out = {};
  const params = new URLSearchParams(raw);
  for (const [k, v] of params.entries()) {
    if (k.endsWith('[]')) {
      const key = k.slice(0, -2);
      (out[key] ||= []).push(v);
    } else if (k in out) {
      out[k] = Array.isArray(out[k]) ? [...out[k], v] : [out[k], v];
    } else out[k] = v;
  }
  return out;
}

const MIME = {
  '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
};

function sendHtml(res, html, status = 200, headers = {}) {
  res.writeHead(status, {
    'content-type': 'text/html; charset=utf-8',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'SAMEORIGIN',
    'referrer-policy': 'same-origin',
    'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'",
    ...headers,
  });
  res.end(html);
}

function sendJson(res, obj, status = 200) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff' });
  res.end(JSON.stringify(obj));
}

export function createApp({ db, log = true, dbFile = null } = {}) {
  const database = db || openDb();
  // where this app's database lives, so backups and the dashboard can find it
  const appDbFile = dbFile || process.env.MAEDA_DB || path.join(ROOT, 'data', 'maeda.db');
  return http.createServer(async (req, res) => {
    const started = Date.now();
    const url = new URL(req.url, 'http://localhost');
    const cookies = parseCookies(req.headers.cookie || '');
    let sid = cookies.sid;
    const user = sessionUser(database, sid);

    // language preference
    const lang = (url.searchParams.get('lang') || cookies.lang || 'ar') === 'en' ? 'en' : 'ar';
    const headers = {};
    const cookieParts = [];
    if (url.searchParams.get('lang')) cookieParts.push(`lang=${lang}; Path=/; Max-Age=31536000; SameSite=Lax`);
    const anonCsrf = cookies.csrf || crypto.randomBytes(18).toString('hex');
    if (!cookies.csrf) cookieParts.push(`csrf=${anonCsrf}; Path=/; Max-Age=604800; SameSite=Lax`);
    if (cookieParts.length) headers['set-cookie'] = cookieParts;

    try {
      if (url.pathname.startsWith('/public/')) {
        const file = path.join(ROOT, 'public', path.basename(url.pathname));
        if (!fs.existsSync(file)) { sendHtml(res, 'Not found', 404); return; }
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'public, max-age=3600' });
        fs.createReadStream(file).pipe(res);
        return;
      }
      if (url.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }

      // Demo mode: the public demo is a read-only walkthrough. Visitors can sign
      // in with the demo logins and look at everything, but nothing they do can
      // change the shared data - no orders, no settings, no shifts, no backup
      // download of the whole database.
      if (DEMO) {
        const writes = req.method !== 'GET' && req.method !== 'HEAD';
        const allowedWrite = url.pathname === '/login' || url.pathname === '/logout' || url.pathname === '/demo/login';
        const blockedGet = url.pathname === '/backup' || url.pathname === '/qr';
        if ((writes && !allowedWrite) || (req.method === 'GET' && blockedGet)) {
          const tenant = user ? database.get('SELECT * FROM tenants WHERE id = ?', user.tenant_id) : null;
          sendHtml(res, layout({ lang, user, tenant },
            t(lang, 'نسخة العرض', 'Demo build'),
            `<div class="flash err">${t(lang, 'دي نسخة عرض للقراءة فقط — أي تعديل أو حفظ أو تنزيل للنسخة الاحتياطية متوقف فيها.', 'This is a read-only demo build. Changes, saves and database downloads are turned off here.')}</div>
             <a class="btn" href="${user ? '/' : '/login'}">${t(lang, 'رجوع', 'Back')}</a>`), 403);
          return;
        }
      }

      // An empty database means setup was never run. Say so in plain words
      // instead of failing every screen with a database error.
      if (url.pathname !== '/health' && database.get('SELECT COUNT(*) AS n FROM tenants').n === 0) {
        const health = backups.inspectDatabase(database, appDbFile);
        const dir = backups.backupDirFor(appDbFile);
        const last = backups.lastBackup(dir);
        const restore = health.suspicious || last
          ? `<p><strong>${t(lang, 'الملف موجود بس فاضي — مش تنصيب جديد.', 'The file is there but holds no restaurant, so this is not a fresh install.')}</strong></p>
             <p>${t(lang, 'آخر نسخة احتياطية', 'Newest backup')}: ${last ? `<code>${last.path}</code> (${last.date}, ${(last.size / 1024).toFixed(0)} KB)` : t(lang, 'مفيش نسخة جانب الملف', 'none beside the file')}</p>
             <p>${t(lang, 'اقفل البرنامج، وبدّل ملف قاعدة البيانات بواحدة من النسخ الاحتياطية، وبعدها شغّله تاني.', 'Stop the program, put a backup file in place of the database, then start it again.')}</p>
             <p>${t(lang, 'فحص السلامة', 'Integrity check')}: <code>${health.integrity}</code></p>`
          : '';
        if (restore) {
          sendHtml(res, `<!doctype html><html dir="${lang === 'en' ? 'ltr' : 'rtl'}" lang="${lang}"><meta charset="utf-8">
            <title>Maeda</title>
            <body style="font-family:system-ui;max-width:38rem;margin:4rem auto;line-height:1.7;padding:0 1rem">
            <h1>${t(lang, 'قاعدة البيانات مش سليمة', 'The database did not open cleanly')}</h1>
            ${restore}
            </body></html>`, 503);
          return;
        }
        sendHtml(res, `<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8">
          <title>Maeda</title>
          <body style="font-family:system-ui;max-width:34rem;margin:4rem auto;line-height:1.7;padding:0 1rem">
          <!-- i18n-exempt: a standalone bilingual page shown before setup, both languages on the page -->
          <h1>مائدة — لسه ما اتنصّبتش</h1>
          <p>قاعدة البيانات فاضية. شغّل <code>start.cmd</code> على ويندوز، أو
          <code>node scripts/setup.js</code> من سطر الأوامر، وبعدها افتح الصفحة تاني.</p>
          <hr>
          <h2 style="font-size:1.1rem">Maeda is not set up yet</h2>
          <p>The database is empty. Run <code>start.cmd</code> on Windows, or
          <code>node scripts/setup.js</code> from a terminal, then reload this page.</p>
          </body></html>`, 200);
        return;
      }

      const route = ROUTES.find((r) => r.method === req.method && r.regex.test(url.pathname));
      if (!route) {
        const body = layout({ lang, user, tenant: user ? database.get('SELECT * FROM tenants WHERE id = ?', user.tenant_id) : null },
          '404', `<p>الصفحة مش موجودة · Page not found</p><p><a class="btn" href="/">${t(lang, 'الرئيسية', 'Home')}</a></p>`);
        sendHtml(res, body, 404);
        return;
      }
      const m = url.pathname.match(route.regex);
      const params = m?.groups || {};
      const body = req.method === 'POST' ? parseForm(await readBody(req)) : {};
      const dbFile = appDbFile;

      const tenant = user
        ? database.get('SELECT * FROM tenants WHERE id = ?', user.tenant_id)
        : database.get('SELECT * FROM tenants ORDER BY id LIMIT 1');

      // Screen lock: a session left idle longer than the tenant allows is
      // locked and has to be reopened with the user's own password, so an
      // unattended till cannot be used by whoever walks up to it.
      if (user) {
        const limit = Number(tenant?.idle_lock_minutes ?? 15);
        const lockExempt = ['/lock', '/logout', '/login', '/demo/login'].includes(url.pathname)
          || url.pathname.startsWith('/public/');
        if (limit > 0 && !lockExempt && !DEMO) {
          const last = user.last_seen ? new Date(user.last_seen).getTime() : new Date(user.expires_at).getTime();
          const idleMinutes = (Date.now() - last) / 60000;
          if (!user.locked && idleMinutes >= limit) {
            database.run('UPDATE sessions SET locked = 1 WHERE id = ?', user.sid);
            user.locked = 1;
          }
          if (user.locked) {
            const next = encodeURIComponent(url.pathname + url.search);
            res.writeHead(302, { location: `/lock?next=${next}`, ...headers });
            res.end();
            return;
          }
          database.run('UPDATE sessions SET last_seen = ? WHERE id = ?', new Date().toISOString(), user.sid);
        }
      }

      if (!route.public && !user) {
        res.writeHead(302, { location: '/login', ...headers });
        res.end();
        return;
      }
      if (route.perm && !can(user.role, route.perm)) {
        sendHtml(res, layout({ lang, user, tenant, csrf: user.csrf }, '403', `<div class="flash err">${t(lang, 'مش مسموح لك تدخل الصفحة دي', 'You do not have access to this page')}</div><a class="btn" href="/">${t(lang, 'الرئيسية', 'Home')}</a>`), 403);
        return;
      }
      if (req.method === 'POST') {
        const token = body._csrf || req.headers['x-csrf'];
        const ok = user ? csrfOk(user, token) : Boolean(token && token === anonCsrf);
        if (!ok) { sendHtml(res, layout({ lang, user, tenant, csrf: user?.csrf }, '403', '<div class="flash err">CSRF check failed. Reload the page and try again.</div>'), 403); return; }
      }

      const branchId = user?.branch_id
        || database.get('SELECT id FROM branches WHERE tenant_id = ? ORDER BY id LIMIT 1', tenant?.id)?.id
        || null;
      const ctx = {
        db: database, dbFile, req, res, user, tenant, lang, params, body, query: url.searchParams,
        csrf: user?.csrf || anonCsrf, branchId, demo: DEMO,
        flash: url.searchParams.get('msg') || '', flashType: url.searchParams.get('type') || 'ok',
        perms: PERMS,
        stockItems: tenant ? database.all('SELECT * FROM stock_items WHERE tenant_id = ? AND active = 1 ORDER BY name', tenant.id) : [],
        branches: tenant ? database.all('SELECT * FROM branches WHERE tenant_id = ? ORDER BY id', tenant.id) : [],
      };

      const out = await route.handler(ctx, params);
      const rh = { ...headers, ...(out?.headers || {}) };
      if (!out) { sendHtml(res, 'ok'); return; }
      if (out.redirect) {
        const sep = out.redirect.includes('?') ? '&' : '?';
        const extra = out.msg ? `${sep}msg=${encodeURIComponent(out.msg)}&type=${out.type || 'ok'}` : '';
        res.writeHead(302, { location: out.redirect + extra, ...rh });
        res.end();
        return;
      }
      if (out.json) { sendJson(res, out.json, out.status || 200); return; }
      if (out.csv) {
        res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${out.csv.filename}"`, ...rh });
        res.end(out.csv.content);
        return;
      }
      if (out.file) {
        const stat = fs.statSync(out.file);
        res.writeHead(200, {
          'content-type': 'application/octet-stream',
          'content-length': stat.size,
          'content-disposition': `attachment; filename="${out.filename || path.basename(out.file)}"`,
          ...rh,
        });
        fs.createReadStream(out.file).pipe(res);
        return;
      }
      if (out.raw) {
        // raw bytes, e.g. an ESC/POS receipt for a thermal printer
        res.writeHead(out.status || 200, {
          'content-type': 'application/octet-stream',
          'content-length': out.raw.length,
          ...(out.headers || {}),
          ...rh,
        });
        res.end(out.raw);
        return;
      }
      if (out.html) { sendHtml(res, out.html, out.status || 200, rh); return; }
      sendHtml(res, 'ok');
    } catch (err) {
      // A user-facing error carries both languages; show the interface one.
      const msg = err && err.userFacing
        ? (lang === 'en' ? err.en : err.ar)
        : (err?.message || String(err));
      if (log) console.error(`[${req.method} ${url.pathname}]`, msg);
      const wantsHtml = !url.pathname.startsWith('/api');
      if (!wantsHtml) { sendJson(res, { error: msg }, 400); return; }
      const ref = req.headers.referer || '/';
      try {
        const target = new URL(ref, 'http://localhost');
        if (req.method === 'POST' && target.pathname !== url.pathname) {
          target.searchParams.set('msg', msg);
          target.searchParams.set('type', 'err');
          res.writeHead(302, { location: target.pathname + target.search, ...headers });
          res.end();
          return;
        }
      } catch { /* ignore */ }
      const tenant = user ? database.get('SELECT * FROM tenants WHERE id = ?', user.tenant_id) : null;
      sendHtml(res, layout({ lang, user, tenant, csrf: user?.csrf }, 'خطأ', `<div class="flash err">${String(msg).replaceAll('<', '&lt;')}</div><a class="btn" href="/">${t(lang, 'رجوع', 'Back')}</a>`), 400);
    } finally {
      if (log) {
        const ms = Date.now() - started;
        if (ms > 1500) console.log(`slow ${req.method} ${url.pathname} ${ms}ms`);
      }
    }
  });
}

export function start({ port = process.env.PORT || 3000, dbFile } = {}) {
  const db = openDb(dbFile);
  const health = backups.inspectDatabase(db, dbFile);
  if (!health.healthy) {
    console.error(`[db] integrity check says: ${health.integrity}`);
  }
  if (health.suspicious) {
    const dir = backups.backupDirFor(dbFile);
    const last = backups.lastBackup(dir);
    console.error(`[db] the file at ${dbFile} has data in it but no restaurant: ${health.tenants} tenants, ${health.users} users.`);
    console.error(last ? `[db] newest backup: ${last.path} (${last.date})` : '[db] no backups found beside it.');
  }
  // one copy a day beside the database, and a check every six hours so a till
  // left running overnight still gets its backup
  const tenant = db.get('SELECT * FROM tenants ORDER BY id LIMIT 1');
  const timezone = tenant?.timezone || 'Africa/Cairo';
  const runBackup = () => {
    try {
      const r = backups.dailyBackup(db, { dbFile, timezone });
      if (r.path && !r.skipped) console.log(`[backup] wrote ${r.path} (${(r.size / 1024).toFixed(0)} KB)`);
    } catch (e) {
      console.error('[backup] failed:', e.message);
    }
  };
  runBackup();
  const timer = setInterval(runBackup, 6 * 3600 * 1000);
  if (timer.unref) timer.unref();
  const server = createApp({ db, dbFile });
  server.listen(port, () => {
    console.log(`Maeda Restaurant OS running on http://localhost:${port}`);
  });
  return { server, db, health };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) start({ port: Number(process.env.PORT || 3000) });

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.join(root, 'dist', 'maeda-windows');

test('the Windows package builds and carries everything a restaurant needs', () => {
  execFileSync(process.execPath, ['--no-warnings', 'scripts/package-windows.mjs'], { cwd: root });
  for (const f of ['start.cmd', 'backup.cmd', 'package.json', 'README-WINDOWS.md', 'README-WINDOWS.ar.md', 'src/server.js', 'src/seed.js', 'public/tailwind.css', 'scripts/start.js', 'scripts/setup.js']) {
    assert.ok(fs.existsSync(path.join(out, f)), `missing ${f}`);
  }
  assert.ok(fs.existsSync(path.join(out, 'data')), 'data folder');
});

test('the package ships with no database and no backups in it', () => {
  const data = path.join(out, 'data');
  const entries = fs.existsSync(data) ? fs.readdirSync(data) : [];
  assert.deepEqual(entries, [], `data/ should be empty, found: ${entries.join(', ')}`);
});

test('the launcher checks for Node before it tries to start, and the READMEs explain the backup', () => {
  const cmd = fs.readFileSync(path.join(out, 'start.cmd'), 'utf8');
  assert.match(cmd, /where node/);
  assert.match(cmd, /scripts\\setup\.js/);
  assert.match(cmd, /scripts\\start\.js/);
  assert.match(cmd, /localhost:3000/);
  const en = fs.readFileSync(path.join(out, 'README-WINDOWS.md'), 'utf8');
  const ar = fs.readFileSync(path.join(out, 'README-WINDOWS.ar.md'), 'utf8');
  assert.match(en, /backup\.cmd/);
  assert.match(ar, /backup\.cmd/);
  assert.match(ar, /maeda\.db/);
});

test('the packaged copy seeds itself and answers the login page', async () => {
  const dbFile = path.join(out, 'data', 'packaging-test.db');
  fs.rmSync(dbFile, { force: true });
  const { spawn } = await import('node:child_process');
  const child = spawn(process.execPath, ['--no-warnings', 'scripts/start.js'], {
    cwd: out, env: { ...process.env, MAEDA_DB: dbFile, PORT: '3599' }, stdio: 'ignore',
  });
  try {
    let ok = false;
    for (let i = 0; i < 40 && !ok; i++) {
      await new Promise((r) => setTimeout(r, 250));
      try {
        const res = await fetch('http://127.0.0.1:3599/login');
        ok = res.ok;
      } catch { /* not up yet */ }
    }
    assert.ok(ok, 'the packaged server answered /login');
  } finally {
    child.kill();
    fs.rmSync(dbFile, { force: true });
    fs.rmSync(`${dbFile}-wal`, { force: true });
    fs.rmSync(`${dbFile}-shm`, { force: true });
    // the copy the packaged app makes for itself must not ship with the package
    fs.rmSync(path.join(out, 'data', 'backups'), { recursive: true, force: true });
  }
});

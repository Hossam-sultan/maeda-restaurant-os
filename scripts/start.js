// Production/demo entry point. On a host with an ephemeral filesystem the
// database file is gone after every redeploy, restart or sleep, so this seeds
// the demo data when it is missing and then starts the server.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../src/db.js';
import { seed } from '../src/seed.js';
import { start } from '../src/server.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dbFile = process.env.MAEDA_DB || path.join(root, 'data', 'maeda.db');
fs.mkdirSync(path.dirname(dbFile), { recursive: true });

const fresh = !fs.existsSync(dbFile) || fs.statSync(dbFile).size === 0;
if (fresh) {
  console.log(`[start] no database at ${dbFile}, seeding demo data`);
  const db = openDb(dbFile);
  seed(db);
  db.close();
  console.log('[start] demo data ready');
}

start({ port: Number(process.env.PORT || 3000), dbFile });

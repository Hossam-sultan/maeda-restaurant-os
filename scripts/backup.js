// Consistent online backup of the live database (VACUUM INTO).
// usage: node scripts/backup.js [--out /path/file.db]
import fs from 'node:fs';
import path from 'node:path';
import { openDb } from '../src/db.js';
import { localDate } from '../src/util.js';

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const db = openDb();
const tenant = db.get('SELECT * FROM tenants ORDER BY id LIMIT 1');
const stamp = localDate(new Date().toISOString(), tenant?.timezone || 'Africa/Cairo');
const target = outIdx > -1 ? args[outIdx + 1] : path.join(process.cwd(), `maeda-backup-${stamp}.db`);
fs.mkdirSync(path.dirname(path.resolve(target)), { recursive: true });
if (fs.existsSync(target)) fs.rmSync(target);
db.exec(`VACUUM INTO '${path.resolve(target).replaceAll("'", "''")}'`);
const size = fs.statSync(target).size;
db.close();
console.log(`backup written: ${path.resolve(target)} (${(size / 1024).toFixed(0)} KB)`);

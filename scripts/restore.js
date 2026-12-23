// Restore a backup. Stops nothing by itself: run it while the app is stopped.
// usage: node scripts/restore.js /path/backup.db --yes
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const [file, flag] = process.argv.slice(2);
if (!file || !fs.existsSync(file)) { console.error('usage: node scripts/restore.js <backup.db> --yes'); process.exit(1); }
if (flag !== '--yes') { console.error('this overwrites the live database. Re-run with --yes when the app is stopped.'); process.exit(1); }
const target = process.env.MAEDA_DB || path.join(process.cwd(), 'data', 'maeda.db');
// sanity check: the file must be a readable Maeda database
const check = new DatabaseSync(file, { readOnly: true });
const tables = check.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='sales'").all();
const rows = check.prepare('SELECT COUNT(*) AS n FROM sales').get();
check.close();
if (!tables.length) { console.error('not a Maeda backup: sales table missing'); process.exit(1); }
fs.mkdirSync(path.dirname(target), { recursive: true });
for (const suffix of ['', '-wal', '-shm']) { if (fs.existsSync(target + suffix)) fs.rmSync(target + suffix); }
fs.copyFileSync(file, target);
console.log(`restored ${file} -> ${target} (${rows.n} sales in the backup)`);

// First-run setup for a fresh install, driven from the Windows launcher.
// Creates the database, the branch and the owner login, and can seed the demo
// data if the buyer wants to see a filled system first.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { fileURLToPath } from 'node:url';
import { openDb } from '../src/db.js';
import { createUser } from '../src/auth.js';
import { seed } from '../src/seed.js';
import { now } from '../src/util.js';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dbFile = process.env.MAEDA_DB || path.join(root, 'data', 'maeda.db');
fs.mkdirSync(path.dirname(dbFile), { recursive: true });

const db = openDb(dbFile);
const existing = db.get('SELECT COUNT(*) AS n FROM users').n;
if (existing > 0 && !process.argv.includes('--force')) {
  console.log(`A database already exists at ${dbFile} with ${existing} users. Nothing to do.`);
  console.log('Run with --force to set up again (this does not delete anything).');
  db.close();
  process.exit(0);
}

const rl = readline.createInterface({ input: stdin, output: stdout });
const ask = async (question, fallback = '') => {
  const answer = (await rl.question(fallback ? `${question} [${fallback}]: ` : `${question}: `)).trim();
  return answer || fallback;
};
const askHidden = async (question) => {
  // no terminal echo handling in plain node; ask twice and compare instead
  const first = await rl.question(`${question}: `);
  const second = await rl.question('Once more to be sure: ');
  if (first !== second) throw new Error('The two passwords do not match.');
  if (first.length < 8) throw new Error('Use at least 8 characters.');
  return first;
};

console.log('');
console.log('Maeda Restaurant OS - first run setup');
console.log('=====================================');
console.log('');

const name = await ask('Restaurant name (Arabic or English)', 'مطعمي');
const nameEn = await ask('Restaurant name in English (optional)', '');
const taxNumber = await ask('Tax number (optional, leave blank if none)', '');
const ownerName = await ask('Your name', 'صاحب المطعم');
const ownerEmail = await ask('Your sign-in email', 'owner@restaurant.local');
const ownerPassword = await askHidden('Choose a password (at least 8 characters)');
const withDemo = (await ask('Load the demo menu and data so you can look around first? (y/n)', 'n')).toLowerCase().startsWith('y');
rl.close();

if (withDemo) {
  // the demo seeds its own tenant and users; the owner keeps the email chosen above
  seed(db);
  db.run("UPDATE users SET email = ?, name = ? WHERE role = 'owner'", ownerEmail.toLowerCase(), ownerName);
  const { hashPassword } = await import('../src/util.js');
  db.run("UPDATE users SET password_hash = ? WHERE role = 'owner'", hashPassword(ownerPassword));
  const tenant = db.get("SELECT * FROM tenants ORDER BY id LIMIT 1");
  db.run('UPDATE tenants SET name = ?, name_en = ?, tax_number = ? WHERE id = ?', name, nameEn, taxNumber, tenant.id);
  console.log(`Demo data loaded. Sign in as ${ownerEmail} with the password you chose.`);
} else {
  const ts = now();
  const tenantId = Number(db.run(
    `INSERT INTO tenants (name, name_en, currency, tax_rate, service_rate, tax_number, receipt_footer, timezone, created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    name, nameEn, 'EGP', 14, 0, taxNumber, 'شكرًا لزيارتكم', 'Africa/Cairo', ts,
  ).lastInsertRowid);
  const branchId = Number(db.run(
    'INSERT INTO branches (tenant_id, code, name, name_en, address, phone) VALUES (?,?,?,?,?,?)',
    tenantId, 'MAIN', name, nameEn, '', '',
  ).lastInsertRowid);
  for (const [code, ar, en, kind] of [
    ['MAIN', 'المخزن الرئيسي', 'Main store', 'main'],
    ['KITCHEN', 'مخزن المطبخ', 'Kitchen store', 'kitchen'],
    ['BAR', 'مخزن البار', 'Bar store', 'bar'],
  ]) {
    db.run('INSERT INTO warehouses (tenant_id, branch_id, code, name, name_en, kind) VALUES (?,?,?,?,?,?)',
      tenantId, branchId, `${code}`, ar, en, kind);
  }
  createUser(db, {
    tenantId, branchId, name: ownerName, email: ownerEmail, password: ownerPassword, role: 'owner',
  });
  console.log(`Done. Sign in as ${ownerEmail} with the password you chose.`);
}

db.close();
console.log('');
console.log('The system is ready. Start it with start.bat.');

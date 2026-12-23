// Builds the folder a restaurant actually receives: the app, a launcher, and a
// README in plain Arabic and English. No build step, no internet, no installer.
// Run `npm run package:windows`, then zip the folder and hand it over.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.join(root, 'dist', 'maeda-windows');

function copy(from, to) {
  const src = path.join(root, from);
  const dest = path.join(out, to ?? from);
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true });
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

for (const entry of ['src', 'public', 'scripts', 'package.json', 'render.yaml', '.node-version', 'README.md']) {
  if (entry === 'scripts') continue;
  copy(entry);
}
for (const script of ['start.js', 'setup.js', 'backup.js']) copy(`scripts/${script}`, `scripts/${script}`);
fs.mkdirSync(path.join(out, 'data'), { recursive: true });

fs.writeFileSync(path.join(out, 'start.cmd'), [
  '@echo off',
  'chcp 65001 >nul',
  'title Maeda - Restaurant OS',
  'cd /d "%~dp0"',
  'where node >nul 2>nul',
  'if errorlevel 1 (',
  '  echo.',
  '  echo Node.js is not installed on this computer.',
  '  echo Install the LTS version from https://nodejs.org then run this file again.',
  '  echo.',
  '  pause',
  '  exit /b 1',
  ')',
  'if not exist "data\\maeda.db" (',
  '  node --no-warnings scripts\\setup.js',
  '  if errorlevel 1 ( pause & exit /b 1 )',
  ')',
  'echo.',
  'echo Starting Maeda. Keep this window open while the restaurant is working.',
  'echo Open http://localhost:3000 in the browser.',
  'echo.',
  'start "" http://localhost:3000',
  'node --no-warnings scripts\\start.js',
  'pause',
  '',
].join('\r\n'));

fs.writeFileSync(path.join(out, 'backup.cmd'), [
  '@echo off',
  'chcp 65001 >nul',
  'cd /d "%~dp0"',
  'node --no-warnings scripts\\backup.js',
  'pause',
  '',
].join('\r\n'));

fs.writeFileSync(path.join(out, 'README-WINDOWS.md'), `# Maeda on Windows

## What this is
A restaurant management system that runs on one Windows computer inside the
restaurant. No internet, no subscription, no account. The till, the kitchen
screen, stock, suppliers, shifts and reports all work from that one machine,
and any phone or tablet on the same Wi-Fi can open the same screens.

## Install (once)
1. Install Node.js LTS from <https://nodejs.org> (click the big green button, then Next to the end).
2. Copy this folder anywhere on the computer, for example \`C:\\Maeda\`.
3. Double-click \`start.cmd\`.

The first run asks for the restaurant name, tax number, owner email and a
password, then offers to fill the system with demo data so you can look around
before entering your own menu.

## Every day
- Double-click \`start.cmd\`. A black window opens and the browser opens on
  <http://localhost:3000>.
- Keep the window open. Closing it stops the system.
- Sign in with the owner email and password you set on the first run.

## Other computers, phones and tablets
While the black window is open, find the computer's address with \`ipconfig\`
(look for IPv4, something like 192.168.1.20) and open
\`http://192.168.1.20:3000\` from the other device. Windows may ask to allow
Node.js through the firewall the first time: allow it on private networks.

## Backup
The system now copies the database into the \`backups\` folder by itself: one
copy a day, on every start, and every six hours after that. Fourteen copies are
kept and the oldest is removed. The dashboard shows the last backup and warns
when it is more than a day old.

\`backup.cmd\` still exists for a copy on demand, for example before a big
change. Copy the newest file from \`backups\` to a USB stick or a cloud folder
every week: the copies sit on the same disk as the database, so a disk failure
takes both.

## What lives where
- \`data\\maeda.db\` — everything: sales, stock, staff, settings. Copy this file
  and you have copied the system.
- \`backups\\\` — the dated copies made by \`backup.cmd\`.
- \`public\\\` — the stylesheet. Do not edit.
- \`src\\\` — the program itself. Do not edit.

## Printing
- Receipts and kitchen tickets print from the browser (Ctrl+P) to any printer
  Windows already knows, including 80mm thermal printers with their driver
  installed. Choose the paper size 80mm when the dialog asks.
- For a thermal printer connected by network cable, \`docs/thermal-printing.md\`
  explains the direct ESC/POS route.

## Troubleshooting
- **"Node.js is not installed"** — install it from nodejs.org and run
  \`start.cmd\` again.
- **The browser says the site cannot be reached** — the black window was
  closed. Run \`start.cmd\` again.
- **Forgot the password** — stop the system, then run
  \`node --no-warnings scripts/setup.js --force\` in a command window in this
  folder to set a new owner login. Your data is not deleted.
`);
fs.writeFileSync(path.join(out, 'README-WINDOWS.ar.md'), `# مائدة على ويندوز

## إيه ده
سيستم إدارة مطاعم بيشتغل على جهاز ويندوز واحد جوه المطعم. من غير إنترنت، من
غير اشتراك، ومن غير حساب. الكاشير، شاشة المطبخ، المخزون، الموردين، الورديات
والتقارير كلها من الجهاز ده، وأي موبايل أو تابلت على نفس الواي فاي بيفتح نفس
الشاشات.

## التنصيب (مرة واحدة)
1. نزّل Node.js LTS من <https://nodejs.org> (الزرار الأخضر، وبعدها Next لحد الآخر).
2. انقل الفولدر ده لأي مكان على الجهاز، مثلاً \`C:\\Maeda\`.
3. دوس دبل كليك على \`start.cmd\`.

أول تشغيل بيسأل على اسم المطعم، الرقم الضريبي، إيميل صاحب المطعم وكلمة سر،
وبعدها بيعرض عليك تحميل بيانات تجريبية تشوف النظام شغال قبل ما تدخل منيوك.

## كل يوم
- دبل كليك على \`start.cmd\`. هتفتح شاشة سودة والمتصفح هيفتح على
  <http://localhost:3000>.
- سيب الشاشة السودة مفتوحة. لو قفلتها النظام بيقف.
- ادخل بإيميل صاحب المطعم وكلمة السر اللي ظبطتهم أول مرة.

## أجهزة تانية والموبايلات
وانت الشاشة السودة مفتوحة، اعرف عنوان الجهاز من \`ipconfig\` (شوف IPv4، حاجة
زي 192.168.1.20) وافتح \`http://192.168.1.20:3000\` من الجهاز التاني. ويندوز
ممكن يسألك تسمح لـ Node.js تعدي الفايروول أول مرة: اسمح على الشبكة الخاصة.

## النسخ الاحتياطي
دبل كليك على \`backup.cmd\`. بينسخ قاعدة البيانات في فولدر \`backups\` بتاريخ
اليوم. اعملها آخر كل أسبوع وانقل الملف على فلاشة أو على درايف.

## إيه اللي فين
- \`data\\maeda.db\` — كل حاجة: المبيعات، المخزون، الموظفين، الإعدادات. الملف ده
  هو النظام. انسخه يبقى نسخت النظام.
- \`backups\\\` — النسخ اللي \`backup.cmd\` بيعملها.
- \`public\\\` و \`src\\\` — بتوع البرنامج نفسه. متعدلهمش.

## الطباعة
- الفواتير وتذاكر المطبخ بتطبع من المتصفح (Ctrl+P) على أي طابعة ويندوز
  عارفها، بما فيها طابعات ٨٠ مل اللي ليها درايفر. اختار مقاس الورق 80mm في
  نافذة الطباعة.
- طابعة حرارية على الشبكة بالكابل: \`docs/thermal-printing.md\` فيه الطريقة
  المباشرة بـ ESC/POS.

## لو حصلت مشكلة
- **"Node.js is not installed"** — نزّله من nodejs.org وشغّل \`start.cmd\` تاني.
- **المتصفح بيقول الموقع مش متاح** — الشاشة السودة اتقفلت. شغّل \`start.cmd\` تاني.
- **نسيت كلمة السر** — وقّف النظام، وبعدين شغّل
  \`node --no-warnings scripts/setup.js --force\` من نافذة أوامر في الفولدر ده
  وظبط بيانات دخول جديدة. بياناتك مش بتتمسح.
`);

const size = fs.readdirSync(out);
console.log(JSON.stringify({ folder: out, entries: size, ready: true }, null, 2));

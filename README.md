# Maeda — Restaurant OS

A complete restaurant management system. Arabic and English, runs on one machine inside the restaurant with no internet, and the code belongs to whoever buys it.

Node 22.13+, zero runtime dependencies, SQLite file for data, no paid service anywhere.

---

## Run it in a minute

```bash
cd restaurant-os
node src/seed.js      # demo data: Zeitoun restaurant (menu, stock, suppliers, 37 bills)
npm start             # http://localhost:3000
```

Nothing to install at runtime: `npm install` is not needed to run the app, and there is no build step in production. Tailwind CSS is compiled and committed as `public/tailwind.css`. If you change the CSS classes: `npm install` once (dev only), then `npm run build:css`.

### Demo logins

| Role | Email | Password |
| --- | --- | --- |
| Owner | owner@zeitoun.local | owner1234 |
| Manager | manager@zeitoun.local | manager1234 |
| Cashier | cashier@zeitoun.local | cashier1234 |
| Waiter | waiter@zeitoun.local | waiter1234 |
| Kitchen (KDS) | kitchen@zeitoun.local | kitchen1234 |
| Storekeeper | store@zeitoun.local | store1234 |
| Customer (portal) | customer@zeitoun.local | customer1234 |

Change every one of these before any real use (Users page, or Settings).

---

## What it does

**POS and orders**
- Dine-in, takeaway, delivery and QR orders; tables with live status and one-click open.
- Discount on the bill or on a single line, cash rounding, guest count, service %, VAT %, split payment (cash + card, for example) with change calculated.
- Credit sale against a customer account with a credit limit, refused automatically when the limit is passed.
- Void an unpaid order; return on a paid one (restock or not, refund or credit the customer account).
- 80mm receipt printing and an end-of-shift Z report.

**Kitchen**
- Kitchen display: new → preparing → ready → served, per line, with table and timing.

**Splitting the bill**
- Tick the lines that pay separately and the system opens a new bill with them, losing and creating nothing.

**Gift cards**
- Issue a card for an amount; pay with it in full or part (alongside cash or card); the balance is deducted and recorded.

**Sales forecast**
- A seven-day forecast from the last four weeks of the same weekday, with an hourly shape. For planning, not a promise.

**Options and extras**
- Option groups per item (size, doneness, extras): required or optional, min/max selections, price delta per choice.
- Turn any size group into real variant items with their own price, recipe and stock; the cashier picks the size before adding.
- The choice shows on the bill and the kitchen screen, and consumes stock when it is linked to a stock item.

**Nested modifiers**
- A group can hang off an option item: pick "add cheese" and the "which cheese" group appears (cheddar, roumi +5, mozzarella +5).
- The server refuses a parent without its required child, and refuses a child answered while its parent is not chosen.
- Parent and child prices both land on the line, the printed receipt and the e-invoice line.

**Seat printing**
- Every line carries a seat number; "print seat" prints that guest's share: their items, then net, service, VAT and their share, with the bill total underneath.
- Service and VAT are allocated by value with the rounding remainder on the last line, so the seats add up to the bill exactly. Separate from "split by seat", which makes a real bill per seat.

**Bookings and the door queue**
- A day book per branch: name, phone, party size and time; the system picks the smallest free table that fits.
- A booking holds its table for 90 minutes; another booking on the same table inside that window is refused, naming the clash and its time.
- Statuses: seated, no-show, cancelled, with a seated booking protected from cancellation (it is closed from the bill).
- A walk-in queue: position, how long they have actually waited, what they were quoted, an "over" flag past the quote, and the real average wait for the day.

**Loyalty**
- Points per customer: one point per 10 EGP, redeemable at checkout (1 point = 1 EGP), with the balance on the customer page and in the portal.

**Staff rota**
- A full week grid (Saturday first) for everyone, one-click add, and the server refuses overlapping shifts for the same person.
- Per-day coverage warnings: no cashier, no manager, no kitchen.
- "Copy last week" moves every shift onto the same weekday, naming anything it had to skip.
- Planned hours against clocked hours per employee, with the difference.

**Time clock**
- Clock in and out per employee, hours over the last 14 days, and who is on right now.

**Menu and recipes**
- Categories and items, stations (grill/fry/cold/bar), extras.
- A recipe per dish: every ingredient with its quantity, so food cost and margin come from current stock prices, and stock is consumed on every sale.

**Stock**
- Multiple warehouses per branch (main, kitchen, bar) plus a central branch.
- Every item in its own unit (kg/litre/piece/box), a balance per warehouse, and a reorder level.
- Full movement history: purchase, sale, return, waste, transfer, count.
- Transfers leave the source immediately and arrive on receipt.
- Counts adjust the differences automatically; waste is recorded at cost.
- Stock valuation, items below the reorder level, and idle stock (no movement in 30 days).

**Suppliers and purchasing**
- Suppliers with opening balances, purchase orders, and receipts that raise stock and update average cost.
- Money owed to each supplier with ageing (0-30, 31-60, 61-90, 90+) and payments.
- A purchase becomes payable only when it is received, which is what stops the debt figure inflating.

**Customers and credit**
- Customers with a credit limit, statement, collection, and ageing (0-30 … 90+).
- Customer portal: they sign in with their email and see their own orders, balance and statement, and nothing else.

**Shifts and the drawer**
- Open a shift with a float, pay in/out, cash expenses, supplier payments.
- Expected cash is computed from actual movement; the physical count gives the variance (short/over), recorded against whoever closed.

**Expenses and accounts**
- Expenses by category (rent, wages, electricity, gas, maintenance, supplies, marketing, delivery, other).
- A simple income statement: revenue excluding VAT − ingredient cost − expenses = net profit, plus the food cost percentage.
- A VAT summary (sales − returns) ready for the accountant.

**Reports**
Fourteen reports: daily sales, items and margin, categories, channels, payment methods, peak hours, staff performance, stock and valuation, waste, supplier payables, customer receivables, expenses, VAT, profit and loss. Every report exports CSV.

**Monthly targets and alerts**
- A target per branch per month: sales, a food cost ceiling and a labour ceiling.
- The page shows sales so far against the target, where the month is pacing to by today, and food cost and labour against their ceilings.
- The dashboard raises a line when any of the three is crossed, in the same place as the other warnings, so an owner sees it without opening a report.

**Labour cost**
- An hourly rate per employee, effective-dated: raising a wage today does not change last month's labour percentage.
- Labour cost, hours, labour as a percentage of sales and sales per labour hour, on the dashboard and per employee.
- Employees with no rate are counted and flagged, so a missing wage cannot quietly flatter the number.

**Importing a list**
- CSV import for menu items and stock items: paste the file, see a preview with every problem reported by line number, then import.
- Existing items are skipped by default, or updated from the file if the owner chooses. New categories are created as needed, and a stock import can carry an opening quantity into the warehouse.

**Backups that happen without anyone remembering**
- On every start, and every six hours after that, the system writes a consistent copy of the database into a `backups` folder beside it (`VACUUM INTO`, so the till keeps working while it copies). One copy a day, fourteen kept.
- The dashboard shows the last backup, its size and how many are kept, and raises an alert when there is none or the newest is more than a day old.
- If the database file exists but holds no restaurant, the app says so plainly and names the newest backup to restore, instead of showing an empty restaurant as if it were a new install. The same page prints the result of SQLite's integrity check.
- A till window with an unpaid bill warns before it closes; the bill itself is already saved on the server.

**Running it on Windows**
- `npm run package:windows` builds `dist/maeda-windows`: the app, `start.cmd` (checks for Node, runs first-time setup, opens the browser), `backup.cmd`, and two READMEs in Arabic and English.
- The restaurant needs Node.js LTS and nothing else. No installer, no internet, no account; the whole system is one folder and one database file.
- A fresh database says plainly that setup has not been run instead of failing every screen.

**The week in numbers**
- One page for Monday morning: the last seven days against the seven before, sales, orders, average ticket and net with the change on each.
- Then the four lists an owner acts on: top five items, what needs ordering, what was wasted, and any stock count taken during the week.
- Prints on one sheet, so it can be pinned in the office.

**Branch against branch**
- One page, one month, one row per branch: sales, orders, average ticket, food cost percentage, labour percentage, expenses, net profit and net margin, with a total row.
- Each row checks itself against that branch's monthly target where one is set, so a branch that is behind shows it in red.
- Labour is costed per branch from that branch's own clock-ins, so a busy branch does not flatter a quiet one.

**Stock count history**
- Every count is kept: the warehouse, the day, who counted, and every line with the system quantity, what was found and the unit cost on that day.
- The history page totals the shortage, the surplus and the net difference, so an owner can see whether losses are getting worse month over month.
- A count is never rewritten by a later price change: the cost of the shortage is the cost on the day it was found.

**Supplier price history**
- Every received purchase line is kept: what was paid, to which supplier, on which date.
- A prices page lists each item with the last price, the price before it and the change, the cheapest supplier we have bought it from, and the average cost that feeds costing.
- Any item opens its own history, so an owner can see exactly when a supplier moved and by how much before he argues about it.

**Menu pricing**
- A prices page lists every item with its price, recipe cost and margin, and lets the owner set new prices in one save.
- Bulk change by percentage for a whole category (for example +10% on the grill section when meat goes up), with rounding to the pound so prices read 45 and 50 rather than 44.75. Every change is written to the audit log with the old and new price.

**Thermal receipt printing**
- The receipt page declares 80mm paper, so a thermal printer with a Windows driver prints it from the browser with nothing to set up.
- For a network printer, the receipt has an ESC/POS button that downloads the raw byte stream, and `scripts/print-tcp.mjs` sends it to the printer on port 9100 (with an optional cash-drawer kick). Arabic goes out in CP1256.
- `docs/thermal-printing.md` covers both routes and states the one real limit: printers without Arabic shaping print isolated letters, and those should use the browser route.

**Printables**
- A purchase order prints as a clean sheet for the supplier: number, date, supplier and phone, lines with unit costs, subtotal, VAT and total, with the restaurant's tax number at the foot.
- A count sheet prints for a warehouse: every item with its unit and system quantity, plus blank "counted" and "difference" columns to walk the shelves with.

**Data library** (`/library`)
Nineteen reports written in plain Arabic and English, each with the SQL that actually runs on the database, a T-SQL twin for an accountant on SQL Server, what question it answers, and who may run it. Execution is limited to a single read-only statement over the stored queries.

**System map** (`/diagram`)
A page drawing every part and how they connect (customer → order → kitchen → payment → drawer → stock → purchasing → suppliers → expenses → reports), Arabic and English, printable, generated from `src/diagram.js` so it can be edited.

**Egyptian e-invoice**
- An export per invoice for any date range using the Egyptian Tax Authority's published field names (issuer, receiver, tax number, line items, VAT, total), as JSON or CSV, from `/einvoice`.
- The page shows four columns that add up on their face: net + service + VAT = total. Service is charged on the net and VAT on net + service, which is why net + VAT alone does not reach the total. Each invoice is marked as balancing when its lines reconcile.
- The file is labelled a demo export with synthetic data: not signed, not submitted. Signing and submission need the client's own ETA certificate.

**Screen lock**
- A session idle past the limit (15 minutes by default, set in Settings, 0 turns it off) is locked.
- The lock is enforced on the server: the next request goes to a lock page asking for that user's own password, then returns them to the page they wanted.
- This is what stops someone else using an unattended till.

**Dashboard**
- Today's sales, period sales against the previous period, orders and items, the expected drawer, food cost, net profit, supplier payables with ageing, customer receivables, stock value, open orders, today's bookings with seated and no-show counts, and who is waiting at the door. Every tile links through to the page behind it.

**Administration**
- Eight roles with permissions enforced on the server, not hidden in the interface: owner, manager, cashier, waiter, kitchen, storekeeper, accountant, customer.
- Multiple branches, each with its own warehouses, tables and shifts.
- An audit log for every sensitive action.
- One-click backup (a complete, consistent database file).

---

## Permissions

| Permission | Owner | Manager | Cashier | Waiter | Kitchen | Store | Accountant | Customer |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| POS and orders | ✓ | ✓ | ✓ | ✓ | | | | |
| Void / refund | ✓ | ✓ | | | | | | |
| Menu and recipes | ✓ | ✓ | ✓ | ✓ | | | | |
| Kitchen display | ✓ | ✓ | | | ✓ | | | |
| Stock, transfers, counts | ✓ | ✓ | | | | ✓ | read | |
| Purchasing and suppliers | ✓ | ✓ | | | | ✓ | read/pay | |
| Customers and collection | ✓ | ✓ | ✓ | | | | ✓ | |
| Shifts | ✓ | ✓ | ✓ | | | | read | |
| Financial reports | ✓ | ✓ | daily | | | | ✓ | |
| Users and settings | ✓ | ✓ | | | | | | |
| Own portal | | | | | | | | ✓ |

---

## Security

- scrypt password hashing with a per-user salt; sessions stored in the database, not just signed cookies.
- Account locked for 15 minutes after 8 failed sign-ins.
- CSRF on every POST, security headers and a content security policy.
- Every query is scoped to the tenant and branch; a customer sees only their own data.
- Every money or stock operation is written to `audit_log` with the user who did it.

## Demo build

The public demo runs read-only:

```bash
MAEDA_DEMO=1 MAEDA_DB=data/demo.db node src/server.js
```

Sign-in and every page work, but any save, edit or backup download is refused with a clear message, so a visitor cannot change the shared demo data. The login page also shows three one-click buttons (owner, cashier, customer); the documented logins above still work.

## Hosting the demo (free tier)

The app needs Node 22.13 or newer (`node:sqlite` stopped needing a flag at 22.13), one writable SQLite file, and three environment variables: `PORT`, `MAEDA_DB`, `MAEDA_DEMO`. No external service, no API key.

- `scripts/start.js` creates the data directory, seeds the demo data when the database file is missing, then starts the server. That is what makes an ephemeral host workable.
- `render.yaml` is a Render blueprint: one free web service, `MAEDA_DEMO=1`, health check on `/login`.
- `.node-version` pins Node 24.24.0 so the runtime does not drift.

Render free, step by step (no card):
1. Create a Render account and connect GitHub.
2. New → Blueprint, pick this repository; Render reads `render.yaml`.
3. Wait for the first build; the URL is `https://<service-name>.onrender.com`.

Free-tier limits worth knowing: the service sleeps after 15 minutes without traffic and the first visit afterwards takes about a minute; the filesystem is ephemeral, so local data is lost on redeploy, restart or sleep. For this demo that is fine: it is read-only and reseeds itself.

## Backup and restore

```bash
npm run backup                       # writes a consistent VACUUM INTO copy
node scripts/backup.js --out /path/maeda.db
node scripts/restore.js /path/maeda.db --yes
```

## Deployment

```bash
PORT=8080 MAEDA_DB=/var/maeda/maeda.db node src/server.js
```

Or with Docker:

```bash
docker build -t maeda .
docker run -p 3000:3000 -v maeda-data:/data -e MAEDA_DB=/data/maeda.db maeda
```

The app runs on the restaurant's own network (a laptop or mini PC): cashier, tables and kitchen open it in a browser. Internet is only needed to reach it from outside.

## Tests

The suite includes a pass that hits every GET page with hostile query parameters (an impossible date, a non-numeric id, an out-of-range seat) and fails if any page returns a server error or an error banner. That is the check that keeps a public demo from breaking in a stranger's hands.


```bash
npm install          # once, development only (Tailwind CLI)
npm run build:css    # rebuilds public/tailwind.css
npm test             # 95 tests: order accounting, stock, purchasing, drawer, permissions, CSRF, QR, rota, bookings, e-invoice, demo mode
```

## What still needs work before selling to customers, honestly

1. **ETA e-invoice submission**: the invoice carries the tax number and every figure, and the export matches the authority's field names, but signing and submitting need the client's own ETA certificate and registration.
2. **Delivery apps (Talabat, Elmenus, Uber Eats)**: orders are entered by hand or by QR; there is no API integration with the aggregators.
3. **Direct thermal printing**: the receipt is laid out for 80mm browser printing, not ESC/POS.
4. **True multi-branch**: branches exist and data is separated by branch, but there is no central kitchen or automatic inter-branch transfer.
5. **Card terminal**: no integration with Geidea or Network International; card payments are recorded, not processed.

All of these are additions on the same foundation.

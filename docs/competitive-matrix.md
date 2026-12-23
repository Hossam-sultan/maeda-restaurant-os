# Competitive audit — Maeda against Foodics, Toast, Square, Lightspeed, Loyverse

Written 23 December 2026. Sources are the vendors' own product pages, read that day; where a feature was confirmed inside a product rather than a marketing page, the note says so. Every row is a decision: build it, or leave it out with the reason.

Sources:
- Foodics product page — <https://www.foodics.com/product/> (marketing; the Egyptian price list is on their pricing page)
- Toast products — <https://pos.toasttab.com/products>
- Square for Restaurants — <https://squareup.com/us/en/restaurants>
- Lightspeed Restaurant features — <https://www.lightspeedhq.com/pos/restaurant/features/>
- Loyverse features — <https://loyverse.com/features> (also confirmed inside a live free account created 23 December)

Legend: **Them** = they have it and we do not. **Both** = we both have it. **Us** = we have it and they do not.

## 1. They have it, we do not — and what happens to each

| Feature | Who has it | Decision | Why |
| --- | --- | --- | --- |
| CSV import of menu items and stock items | Loyverse, Toast, Square, Lightspeed, Foodics | **Build** | A restaurant switching from Foodics arrives with a spreadsheet. Without import, day one is manual entry of 150 items, and that alone stops the switch. |
| Barcode scanning at the till (USB or Bluetooth scanner) | Loyverse, Lightspeed, Square | **Build** | A scanner types the code and presses Enter; the app only needs a barcode field and a lookup. No licence, no integration. |
| Weight-embedded barcodes from a scale | Loyverse | **Build (small)** | Same lookup with a prefix rule. Egyptian supermarkets and bakeries use them; restaurants less so, so it is cheap and low risk. |
| Customer-facing display on a second screen | Loyverse, Lightspeed | **Build** | A read-only page showing the open order and total. One route, no hardware beyond a second monitor. Strong in a demo. |
| Move an open order from one table to another | Lightspeed, Toast, Square | **Build** | A party moves mid-meal every night. Cheap: one action, one audit row. |
| Drag-and-drop floor plan | Lightspeed, Toast, Square | **Leave out (for now)** | It is the most visible difference in a side-by-side demo, but it is a week of UI work for a feature the buyer uses once at setup. The table list with zones covers the need; revisit after the first sale. |
| Online ordering website (their own) | Toast, Square, Lightspeed, Foodics | **Leave out** | We ship a QR menu and a customer portal; a public ordering site needs hosting, payments and support, and the buyer in Egypt mostly sells through Talabat and the phone. |
| Delivery aggregator integrations (Talabat, Elmenus, Uber Eats) | Foodics, Toast (US partners) | **Leave out** | Needs partner credentials and a commercial agreement. Parked as partner work, stated as a gap. |
| Card terminal integration (Geidea, Network International) | Foodics (Foodics Pay), Toast, Square | **Leave out** | Needs a payment provider contract and a certified SDK. Card payments are recorded today; processing is the partner's job. |
| Payroll with tax and insurance rules | Toast, Square | **Leave out** | Egyptian payroll rules change and carry liability. We give hours and sales per employee; the accountant runs payroll. |
| Email and SMS marketing campaigns | Toast, Square | **Leave out** | Needs an email/SMS provider account and consent handling. Customer data and loyalty are already here. |
| Self-order kiosk | Toast, Square, Foodics | **Leave out** | Hardware and a locked-down UI; a project of its own. The QR menu covers phone ordering. |
| Hotel PMS integration | Lightspeed | **Leave out** | Only relevant to hotels; a client-specific integration if one ever asks. |
| Shelf-label and barcode printing | Loyverse, Lightspeed | **Leave out** | Needs label-printer support per model. Purchase orders and count sheets already print on A4. |
| Native mobile apps for owners | Toast, Square, Foodics | **Leave out (for now)** | The web app is responsive and works on a phone browser. A native app is a store listing and a second codebase. |
| Multi-currency | Foodics, Lightspeed | **Leave out** | One currency per install (EGP). Adding it changes every money field for no buyer in this market. |
| Franchise royalty and central kitchen | Foodics, Toast | **Leave out (for now)** | Branches exist; central production is a different product. Stated as a gap. |

## 2. Both have it

POS with tables and channels (dine-in, takeaway, delivery, QR) · kitchen display · modifiers and nested modifiers · item variants · split bills by item and by seat · split payment · discounts on bill and line · refunds and voids · gift cards with balance · loyalty points · customers with credit and statements · stock with multiple warehouses, transfers, counts and waste · recipes and dish cost · purchase orders and supplier balances with ageing · expenses and a simple P&L · VAT summary · shift and drawer reconciliation with variance · time clock · staff permissions per role · reports with CSV export · audit log · offline operation (we are local-first, they cache) · multi-branch data separation · Arabic interface · reservations and a waitlist (we built this on 23 December).

## 3. We have it, they do not

| Feature | Detail |
| --- | --- |
| One-time price, code owned by the restaurant | Every one of the five is a subscription; Foodics basic is EGP 2,848.95/month on annual billing, roughly EGP 102,600 over three years before hardware. |
| Runs on the restaurant's own machine with no internet | The others are cloud-first. Ours is a local server on the restaurant's network; the internet is only needed for remote access. |
| Data library of 19 reports with the SQL and a T-SQL twin | Written for the restaurant's own accountant. No competitor ships the queries. |
| Egyptian e-invoice export in the authority's field names | Net, service and VAT reconciled per invoice, JSON and CSV. Competitors either integrate the authority's system commercially or leave it to the accountant. |
| Per-seat printing with allocated service and VAT | Shares add up to the bill exactly. Lightspeed splits by seat; none of the five print an allocated share. |
| Supplier payables with ageing built in at this price | The inexpensive POS systems have no supplier ledger at all. |
| System map page and an in-app data dictionary | Explains the product to a new manager without a manual. |
| Read-only demo mode with one-click role sign-in | Useful for the sales process, not for the buyer's day. |

## 4. Build order from this audit

1. CSV import for menu items and stock items, with a preview before anything is written.
2. Barcode field on items and a scan lookup at the till, plus weight-prefixed barcodes.
3. Customer display: a read-only second screen for the open order.
4. Move an open order between tables.

Each one is justified by the switching question ("can I get my menu in, and can my scanner work?"), not by feature counting.

## 5. Note on verification

Cells in section 2 were checked against the vendor's own feature pages on 23 December 2026. Foodics' page is marketing copy without a feature list, so its rows lean on its pricing page, its app-marketplace mention and the earlier trial; Loyverse's rows were confirmed inside a live account, which is the strongest evidence of the five.

## 6. The management side — what an owner uses to run the place

The first pass weighted the till. This section weights the tools an owner opens weekly: labour against sales, food cost and waste, purchasing, counts, targets, alerts, branch comparison. Sources are the vendors' own reporting pages and support documentation, read 23 December 2026:

- Toast Reporting and the Labor Cost Breakdown / Location Overview reports — <https://pos.toasttab.com/products/reporting>, <https://support.toasttab.com/en/article/Labor-Cost-Breakdown-Report-Overview>, <https://support.toasttab.com/en/article/Restaurant-Management-Location-Overview-Report>
- Toast weekly reporting dashboard (sales, labour, guests, menu in one weekly view) — <https://support.toasttab.com/en/article/How-to-Use-the-Toast-Reporting-Dashboard>
- Square reports and Square Restaurant Inventory by MarketMan — <https://my.squareup.com/help/us/en/topic/reports>, <https://squareup.com/us/en/inventory-management/restaurants>
- Lightspeed Restaurant features (employee reports, end of day, location reporting) — <https://www.lightspeedhq.com/pos/restaurant/features/>
- Loyverse features (cash management, inventory history, low stock notifications) — <https://loyverse.com/features>
- Foodics product page (dashboards, inventory, loyalty, app marketplace) — <https://www.foodics.com/product/>

| Management capability | Who has it | Where we stand | Decision |
| --- | --- | --- | --- |
| Labour cost as a percentage of sales, by day and by hour | Toast (Labor Cost Breakdown), Lightspeed (employee reports) | We have hours from the time clock and sales per employee, but no hourly wage on the employee and no labour percentage | **Build** |
| Sales per labour hour and per employee against a target | Toast, Square | We have sales per employee; no target to compare against | **Build** |
| Food cost percentage over time, not just today | Toast, Square (MarketMan), Foodics | We compute food cost for the period and per item; no trend line, no target | **Build** |
| Waste recorded at cost, with a reason and a trend | Square (MarketMan), Toast | Waste is recorded at cost with a reason; no trend view | **Build (small)** |
| Supplier price history per item | Square (MarketMan), Foodics | **Done.** Every received purchase line is kept per supplier and item; the prices page shows the last price, the one before it, the change, the cheapest supplier and the average cost, with a per-item history. | **Done** |
| Stock count variance history (who counted, what the difference cost) | Toast, Square, Lightspeed | **Done.** Every count is kept with the system quantity, the counted one and the unit cost of that day; a history page totals shortage and surplus, and each count opens its own lines. | **Done** |
| Targets and budgets per month (sales, food cost, labour) | Toast, Square | None | **Build** |
| Alerts when a line is crossed (food cost, labour, cash variance, low stock, big discount) | Toast, Square, Loyverse (low stock only) | Low stock only, on the dashboard | **Build** |
| Branch against branch comparison | Toast (Location Overview), Lightspeed (location reporting), Foodics | **Done.** One page, one month, one row per branch: sales, orders, average ticket, food cost, labour, expenses, net and net margin, against that branch's target, with a total row. | **Done** |
| A weekly owner summary (the numbers an owner reads Monday morning) | Toast (weekly dashboard) | **Done.** One page: the last seven days against the seven before, top items, what needs ordering, waste, counts, and the net. | **Done** |
| Custom report builder | Square, Toast | Fixed 14 reports plus 19 SQL entries | **Leave out** | The SQL library is the answer for a power user; a builder is a month of work for a feature most owners never open. |
| Scheduled report emails | Toast, Square | None | **Leave out for now** | Needs an email provider account; the weekly page covers the need until a client asks. |
| Benchmark against other restaurants | Toast (US only) | None | **Leave out** | Requires aggregated customer data we do not have and should not ask for. |
| Forecasting purchases from sales | Foodics, MarketMan | Sales forecast exists; purchasing is manual | **Leave out for now** | A forecast-driven order needs supplier lead times and pack sizes to be trustworthy; wrong suggestions cost more than they save. |

### Build order for the management side

1. **Cost of labour**: hourly rate per employee, labour cost per day and per hour, labour as a percentage of sales, sales per labour hour.
2. **Targets and alerts**: a monthly target per branch (sales, food cost %, labour %), with a line on the dashboard when one is missed.
3. **Supplier price history**: every received purchase line kept per supplier and item, with the last price, the change and the cheapest supplier for that item.
4. **Count variance history**: done - every count kept as a record with its costed difference and who did it.
5. **Branch against branch** and the **weekly owner summary**: done.

**Thermal printing.** All five print to 80mm thermal printers through the browser, and so do we. The ESC/POS byte stream we ship as well is what the cheap local systems leave out: it lets a network printer be driven directly, without a driver on every till. The limit is honest and documented: a printer without Arabic shaping prints isolated letters, and those must go through the browser.

**Delivery on the restaurant's own computer.** None of the five sells a Windows build you own: all are cloud subscriptions. `npm run package:windows` builds a folder with a launcher, a backup command and two READMEs (Arabic and English), needs only Node.js on the machine, and runs on the restaurant's own hardware with no internet. This is a gap none of the competitors can close.

Ordering reason: labour percentage and targets are the two numbers an owner quotes when deciding whether to keep a system; supplier price history is what he cannot get from a cheap POS; the branch comparison and the weekly page are what he shows his partner.

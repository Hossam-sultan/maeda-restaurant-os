# Competitive matrix — Maeda Restaurant OS

One document, feature by feature, against the best restaurant systems in the world and in Egypt.
Legend: ✓ has it · ~ partial / add-on / higher tier · ✗ not offered · ? not verified in this pass (the vendor's public page did not state it).

Sources (read 23 Dec 2026): Toast <https://pos.toasttab.com/> and <https://pos.toasttab.com/products>; Square for Restaurants <https://squareup.com/us/en/restaurants>; Lightspeed Restaurant <https://www.lightspeedhq.com/pos/restaurant/>; TouchBistro <https://www.touchbistro.com/features/>; Loyverse <https://loyverse.com/features> (plus a real account created on 23 Dec and its first-run feature screen); Foodics <https://www.foodics.com/en/features> and <https://www.foodics.com/ar/foodics-pricing-egypt/>; Odoo <https://www.odoo.com/app/point-of-sale-shop>; Daftra <https://www.daftra.com/en/pos>; Egyptian market framing <https://www.devo-eg.com/restaurant-software-egypt/>.

| Capability | Toast | Square | Lightspeed | TouchBistro | Loyverse | Foodics | Odoo POS | Maeda |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| **Order taking** | | | | | | | | |
| Dine-in / takeaway / delivery channels | ? | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Table & floor plan | ? | ✓ | ✓ | ✓ | ~ | ? | ~ | ~ (table list, no drag-drop floor plan) |
| Reservations & waitlist | ✓ | ✓ | ✓ | ✓ | ✗ | ? | ~ | ✓ (day book, auto table assignment, 90-minute hold, door queue with real wait times) |
| Open tickets / tabs | ? | ✓ | ✓ | ✓ | ✓ | ? | ✓ | ✓ |
| Split bills | ? | ? | ? | ✓ | ~ | ? | ? | ✓ (by items, by seat, and per-seat printing) |
| Tableside ordering (waiter device) | ? | ? | ? | ✓ | ~ (POS app) | ? | ? | ✓ (responsive web) |
| QR self-ordering at the table | ? | ? | ? | ? | ? | ? | ? | ✓ |
| Item modifiers / nested options | ✓ | ✓ | ✓ | ✓ | ✓ | ? | ✓ | ✓ (groups, min/max, price deltas, stock, one level of nesting) |
| Item variants (size/colour) | ? | ? | ? | ? | ✓ | ? | ✓ | ✓ (real variant items with own price & recipe) |
| Per-item discount | ? | ✓ | ✓ | ✓ | ✓ | ? | ✓ | ✓ |
| Order-level discount | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Tips | ? | ✓ | ✓ | ✓ | ? | ? | ~ | ✓ |
| Guest count per bill (covers) | ? | ? | ? | ? | ? | ? | ? | ✓ |
| Void with reason / audit | ? | ✓ | ✓ | ✓ | ✓ | ? | ✓ | ✓ |
| **Kitchen** | | | | | | | | |
| Kitchen display (KDS) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ~ | ✓ |
| Kitchen printing | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ~ (browser print, no ESC/POS) |
| Per-station routing | ? | ? | ? | ✓ | ~ | ? | ✓ | ✓ |
| Prep timers / ticket age | ? | ? | ? | ✓ | ? | ? | ? | ✓ (oldest ticket, service time) |
| **Payments & cash** | | | | | | | | |
| Split payment (cash + card) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Cash drawer / shift reconciliation | ? | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| End-of-day Z report | ? | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Integrated card payments | ✓ | ✓ | ✓ | ✓ | ~ | ✓ | ~ | ✗ (records card, no terminal) |
| Offline mode | ✓ | ~ | ~ | ✓ | ✓ | ? | ✓ | ✓ (local-first) |
| **Inventory** | | | | | | | | |
| Stock per item and per store | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Recipes / bill of materials | ? | ? | ? | ? | ✓ | ✓ | ✓ | ✓ |
| Dish cost & margin from recipes | ? | ? | ? | ? | ~ | ✓ | ✓ | ✓ |
| Transfers between stores | ? | ? | ? | ? | ? | ✓ | ✓ | ✓ |
| Stock counts | ? | ✓ | ✓ | ✓ | ✓ | ? | ✓ | ✓ |
| Waste / spoilage | ? | ? | ? | ? | ~ | ? | ✓ | ✓ |
| Low-stock alerts | ? | ✓ | ✓ | ✓ | ✓ (email) | ✓ | ✓ | ✓ (in-app) |
| Dead stock report | ? | ? | ✓ | ? | ? | ? | ✓ | ✓ |
| Purchase orders to suppliers | ? | ? | ✓ | ? | ✓ | ✓ | ✓ | ✓ |
| Supplier balances & aging (what we owe traders) | ? | ? | ✓ | ? | ~ | ? | ✓ | ✓ |
| **Customers** | | | | | | | | |
| Customer profiles & history | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Credit accounts with limits | ? | ? | ~ | ? | ~ | ? | ✓ | ✓ |
| Receivables aging | ? | ? | ? | ? | ? | ? | ✓ | ✓ |
| Loyalty points / gift cards | ✓ | ✓ | ✓ | ? | ✓ | ✓ | ~ | ✓ (points + gift cards) |
| Customer self-service portal | ? | ? | ? | ? | ? | ? | ~ | ✓ |
| **Staff** | | | | | | | | |
| Roles & permissions | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Time clock / hours | ✓ | ? | ✓ | ✓ | ✓ | ? | ✓ | ✓ |
| Staff rota / scheduling | ✓ | ✓ | ✓ | ✓ | ✗ | ✓ | ✓ | ✓ (week grid, coverage warnings, copy last week, planned vs actual) |
| Sales per employee | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| **Reporting & analytics** | | | | | | | | |
| Real-time dashboard | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ (full analytics page) |
| 50+ reports | ✓ | ? | ✓ | ✓ | ✓ | ✓ | ✓ | ~ (14 reports + 19 SQL entries) |
| Sales forecasting | ✓ | ? | ✓ | ? | ? | ? | ~ | ✓ (4-week weekday average, 7-day projection) |
| Menu engineering (stars/dogs) | ? | ? | ? | ? | ? | ? | ? | ✓ |
| Export to CSV / accounting | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Staff-facing SQL library with T-SQL twin | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ |
| **Platform** | | | | | | | | |
| Arabic UI, RTL | ✗ | ✗ | ✗ | ✗ | ~ | ✓ | ✓ | ✓ |
| One-time price, code owned by the restaurant | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ | ~ | ✓ |
| Runs offline on the restaurant's own machine | ~ | ~ | ~ | ~ | ~ | ✗ | ✓ | ✓ |
| Egyptian tax e-invoice link | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ~ | ~ (submission-ready export; signature needs the client certificate) |
| Delivery-aggregator APIs (Talabat/Elmenus) | ✗ | ✗ | ✗ | ✗ | ✗ | ✓ | ✗ | ✗ |
| Native mobile app | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ~ | ✗ (responsive web) |

## Where Maeda already wins

1. **Price and ownership.** One-time licence with the source code, offline, no subscription. Toast/Square/Lightspeed/TouchBistro are hardware-plus-subscription; Foodics is 2,848.95 EGP/month; Naslest 25–60k EGP/year per branch.
2. **Recipe costing wired into stock.** Every plate consumes ingredients at live cost, so dish margin and food-cost % are real numbers, not estimates — and the same engine drives purchasing.
3. **Supplier payables with aging.** The "how much do we owe the traders" question, which the cheap POS plans answer with a spreadsheet.
4. **Arabic-first, RTL, two languages on every screen** including the staff diagram and the data library. None of the global four do Arabic at all.
5. **A data library the accountant can read**: 19 reports explained in Arabic and English with the SQLite SQL and the T-SQL twin. No competitor ships this.
6. **Customer portal and QR ordering** included in the base product rather than as a paid module.

## Gaps that matter to a restaurant buyer, and the plan

| Gap | Why it matters | Plan |
| --- | --- | --- |
| ~~Split by seat~~ | Groups splitting a table | Done: lines carry a seat, per-seat printing allocates service and VAT so the shares add up to the bill |
| ~~Gift card expiry and top-up~~ | Sold by Toast/Square/Lightspeed | Done: top-up on an existing card, 30-day expiry warning on the gift-cards page |
| ~~Sales forecasting~~ | Toast advertises it; useful for prep | Done: forecast by weekday from recent sales, on the forecast page |
| ~~Staff rota~~ | Toast/Square/Lightspeed sell scheduling as an add-on | Done: week grid, overlap refusal, coverage warnings, copy last week, planned vs actual hours |
| ~~Cashier screen lock~~ | An unattended till is a cash risk | Done: server-enforced idle lock with the user's own password to reopen |
| Integrated card terminal | Egypt: Geidea/Network International terminals | Partnership item, not code (parked) |
| Delivery-aggregator APIs | Talabat/Elmenus integration | Needs partner credentials; scope per client (parked) |
| Egyptian tax e-invoice | Legal requirement for registered businesses | Export built (JSON/CSV, ETA field names, net + service + VAT reconciling). Signature and submission need the client's ETA certificate, so it stays a file export until a client supplies one |

## Note on verification

Cells marked ? were not confirmed on the vendor's public page in this pass. Toast's product pages, Square's restaurant page, Lightspeed's and TouchBistro's feature pages were read; Foodics' feature page is marketing copy without a feature list, so most Foodics cells stay ?. The Loyverse account created on 23 Dec confirmed their module map and feature toggles first-hand.

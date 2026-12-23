# Competitor walkthrough — what we compared against (Dec 2026)

## Loyverse account actually created and walked (this pass)

Signed up at <https://loyverse.com/en/signup> with `hossamsultan11+loyverse@gmail.com` (plus-addressed Gmail, user-approved) and a generated password kept out of chat. No email verification code was requested: the form (email, password, business name, country, terms checkbox) went straight through to `r.loyverse.com`.

What the real back office showed:
- Left rail modules: Items, Inventory management, Employees, Customers, Reports, Integrations, Settings, Help.
- A first-run "Feature settings" screen with switches, each with its own help link: Shifts, Time clock, Open tickets, Kitchen printers, Customer displays, Dining options (dine-in/takeout/delivery), Low stock notifications (daily email), Negative stock alerts, Weight-embedded barcodes.
- Their UI localised itself to Arabic once the account was created (the setup guide card read "Setup guide — 9 steps" in Arabic).
- The account is empty on creation: no demo data, and the demo account link on their site did not resolve.

The onboarding modal blocked deeper screens (reports/inventory lists) before the run ended, so the comparison below is: their published feature list + what the real account showed.

What I actually did before this pass: read the vendors' own published feature lists and pricing pages, plus their user guide where available, and tried their demos.
- Loyverse: full feature list read at <https://loyverse.com/features>; demo back-office page read at <https://loyverse.com/demo>. The "try now" control did not open a working demo session for the browser (the direct demo URL answered 404), so the screen-by-screen walk was not completed. Their own list is detailed enough to compare feature by feature.
- Foodics: pricing read at <https://www.foodics.com/ar/foodics-pricing-egypt/>; features page read at <https://www.foodics.com/en/features>. No self-serve trial: demos are sales-gated (a rep books it), so nothing was signed up for.
- Naslest (Egyptian): pricing and plan matrix read at <https://www.naslst.com/ar/pricing>. Demos are booked with sales.
- Daftra: POS page read at <https://www.daftra.com/en/pos>; they advertise a 14-day trial with no card, but it needs an email-verified account, which I did not create in this run.
- Market framing and the buyer's 8 questions: <https://www.devo-eg.com/restaurant-software-egypt/>.
- Full competitor feature list: <https://imdady.com/all-features>.

## What they have that Maeda does not (yet)

| Capability | Who has it | Status in Maeda |
| --- | --- | --- |
| Item variants (size/colour) | Loyverse | Not built — workaround is separate menu items |
| Modifier groups ("how it's prepared", required choices) | Loyverse, Foodics | Partly: flat add-ons only |
| Per-item discounts | Loyverse | Order-level discount only |
| Barcode scanning / weight barcodes | Loyverse, Daftra | Not built |
| Email / e-receipt to the customer | Loyverse, Foodics | Print only |
| Customer display screen | Loyverse | Not built |
| Loyalty points | Loyverse, Foodics, Naslest Pro | Not built |
| Delivery aggregator APIs (Talabat/Elmenus/Uber Eats) | Foodics | Not built (QR and manual only) |
| Self-order kiosk | Foodics | Not built (QR at table is built) |
| ETA e-invoice integration | Foodics, Daftra | Invoice carries tax data; link not built |
| Low-stock notifications by email/push | Loyverse | In-app alerts only |
| Central kitchen / inter-branch replenishment | Foodics, Naslest | Branches + transfers only |
| Native mobile apps | all | Responsive web only |

## What Maeda has that they charge extra for or don't do

- **Recipe costing from real stock prices** on every plate (Loyverse does composite items; Foodics has recipes but it is an add-on tier).
- **Supplier payables with aging** — the "how much do we owe the traders" question; the cheap POS plans don't do it.
- **One-time price, code owned by the restaurant**, offline on the restaurant's own machine — against 2,848.95 EGP/month at Foodics or 25–60k EGP/year at Naslest.
- **Staff data library with the SQL and a T-SQL twin** — for the accountant, nothing comparable in the Egyptian POS plans.

## What changed in Maeda after this comparison

1. **The dashboard became a full analytics view** (their back office's main selling point): today's numbers, 30-day trend, channels, payment mix, hourly sales, best sellers with margin, quiet items, stock value/low/dead/waste, supplier payables with aging, customer receivables, drawer and shift state, expenses by category, staff, kitchen load and service time, and an alerts strip for negative stock, low stock, credit limits, stale orders and stale shifts.
2. **Kitchen screen limited to the last 24 hours** so settled historical orders don't pile up as tickets.
3. Next on the list, in this order: modifier groups, per-item discounts, loyalty points, email receipts, barcode scanning.

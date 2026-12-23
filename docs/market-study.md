# The Egyptian restaurant-software market — December 2026

> Prices come from the vendors' own pages as they appeared from Egypt in late November / December 2026. Prices move, so any quote is re-checked before it goes to a customer.

## 1. Three kinds of product, sold to three different buyers

| Kind | What it does | Who it suits |
| --- | --- | --- |
| Ready POS | Order + bill + kitchen screen + simple stock + sales reports | A restaurant or cafe with one or two branches |
| Ready ERP | POS + purchasing + warehouses + accounts + staff | A chain that wants everything in one program |
| Custom system | Built around the restaurant's own workflow: branches, central kitchen, cost per dish, a drawer per branch | A chain of three or more branches, or a restaurant with an unusual operation |

Source: Devo's guide to restaurant software in Egypt, last updated 12 December 2026 — <https://www.devo-eg.com/restaurant-software-egypt/>

## 2. Published prices (the ones we compare against)

| Product | Kind | Published price | Source |
| --- | --- | --- | --- |
| Foodics | Restaurant POS / management | EGP 2,848.95/month (basic) and EGP 3,733.67/month (advanced), on annual billing | <https://www.foodics.com/ar/foodics-pricing-egypt/> |
| Naslest (Cairo) | POS + ERP + online ordering + KDS | EGP 25,000 / 35,000 / 60,000 per branch per year, or Business Go: EGP 1 per POS order and EGP 2 per online order | <https://www.naslst.com/ar/pricing> |
| Odoo | ERP with a POS | USD 7.25/user/month (standard, first year) plus implementation partner cost | <https://www.odoo.com/pricing> |
| Loyverse | POS | Core is free; full sales history USD 5/month per store, advanced inventory USD 25/month per store | <https://loyverse.com/pricing> |
| Custom builds in Egypt | Project | EGP 10,000 to 500,000 one-off, code owned by the client | Devo guide (above) |

**The arithmetic that decides it for a customer (three years):**
- Foodics basic: 2,848.95 × 36 ≈ **EGP 102,600**, hardware excluded.
- Naslest Starter: 25,000 × 3 = **EGP 75,000**.
- A custom build, once: **EGP 25,000–45,000** plus hosting and support.

## 3. What the buyer asks before paying (from the same market sources)

1. Is the program fully Arabic, reports and invoices included?
2. If the internet drops, can the cashier keep working?
3. Is it connected to the Egyptian Tax Authority e-invoice system?
4. Does it connect to the delivery apps?
5. Does it compute the cost of a dish from the recipe and stock?
6. Does it support more than one branch, a central kitchen and transfers?
7. Can the data be taken out if they change systems?
8. Is support in Arabic and available during the restaurant's late hours?

Same source: Devo guide, December 2026. This list works as a checklist for any pitch.

## 4. What competitors sell as features (from one vendor's full feature page)

Fast POS, kitchen screen, recipes and dish cost, stock and inter-branch transfers, purchasing and purchase orders and suppliers, accounts and ERP link, live profit reports, online and QR ordering, loyalty, HR.

Source: <https://imdady.com/all-features>

## 5. Where the opening is

- **Almost everyone charges an annual subscription forever.** A system like Maeda is paid once and belongs to the restaurant, which fits the Egyptian market's instinct (the same thing Devo sells as a differentiator).
- **Recipes and dish cost** are the real separator: most cheap POS systems count sales only, and the owner does not know what a dish costs them. Maeda computes it from stock itself.
- **Supplier money owed** is missing from the inexpensive POS systems, and every restaurant that buys on credit needs it — the same problem CreditLedger solves in retail.
- **A real distribution advantage**: General Trade sells kitchen equipment to restaurants. Every equipment customer is a prospect for the system, and the other way round. The sale becomes "machine + system" on one invoice.

## 6. Suggested pricing (a proposal, not a decision)

| Package | Price | What is included |
| --- | --- | --- |
| Single branch | EGP 25,000–35,000 one-off + 15% support a year | Everything, one branch, unlimited users |
| Three branches | EGP 55,000–75,000 + 18% support | Plus branches and inter-warehouse transfers |
| Monthly alternative | EGP 1,500–2,500/month | For buyers who will not pay once |
| Install and training | EGP 3,000–5,000 | A day in the restaurant plus menu and stock migration |

Quick comparison: far cheaper than Foodics over three years, cheaper than Naslest annually, and the code belongs to the client.

## 7. What has to be said to a customer plainly (limits of the current build)

- ETA e-invoice: the data is there and the export matches the authority's fields, but the live submission needs the client's certificate — done at installation.
- Delivery apps: entered by hand or by QR, no API.
- Thermal printing from the browser (80mm), not direct ESC/POS.
- Central kitchen / inter-branch transfers: branches are supported, the central kitchen is not built yet.

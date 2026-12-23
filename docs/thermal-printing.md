# Thermal receipt printing (80mm)

Two routes, both in the box. Use whichever matches the printer you have.

## 1. Through the browser (works with any Windows printer driver)

The receipt page already carries the paper size, so nothing has to be set by
hand:

- Open a sale and press **طباعة / Print**. The page declares
  `@page { size: 80mm auto; margin: 2mm }`.
- In the print dialog pick the thermal printer and leave the paper size alone.
- Chrome and Edge remember the choice per printer after the first time.

This is the right route for a USB printer that Windows already sees, and for a
kitchen ticket printer with a vendor driver. It prints Arabic exactly as the
screen shows it, because the driver does the shaping.

## 2. Straight to the printer (ESC/POS, no driver)

For a printer on the network cable, port 9100 is almost always open and accepts
raw ESC/POS.

- **From the app:** the ESC/POS button on a receipt downloads the byte stream
  (`/sales/:id/escpos`). Add `?drawer=1` to kick the cash drawer.
- **From the command line,** on the machine that can reach the printer:

```
node scripts/print-tcp.mjs --host 192.168.1.50 --test
node scripts/print-tcp.mjs --host 192.168.1.50 --sale 42
node scripts/print-tcp.mjs --host 192.168.1.50 --sale 42 --drawer --lang en
```

`--port` defaults to 9100. `MAEDA_DB` picks the database, as everywhere else.

### What the byte stream contains

| Command | Bytes | Why |
| --- | --- | --- |
| Initialise | `1B 40` | reset the printer before every receipt |
| Code page | `1B 74 16` | CP1256, the Arabic code page |
| Align / bold / double | `1B 61`, `1B 45`, `1B 21` | centre the header, bold the total |
| Feed and cut | `1B 64 03`, `1D 56 42 00` | three lines of feed, partial cut |
| Drawer | `1B 70 00 19 FA` | only when `--drawer` or `?drawer=1` |

Arabic is encoded to CP1256 from the Unicode consortium's mapping table, which
is generated into `src/services/cp1256.js`. A character the code page does not
carry is printed as `?`.

### Honest limits

- **Shaping.** ESC/POS has no text shaping. Printers that support CP1256 with
  Arabic shaping (most Epson-compatible 80mm units sold in Egypt) join the
  letters correctly. A cheap unit that does not will print isolated letters.
  Test one receipt on the actual printer before promising it to a client; if it
  prints disconnected letters, use the browser route, which shapes correctly.
- **Width.** 48 characters is the standard 80mm font. The receipt is cut to
  that width; a 58mm printer needs `width: 32` passed to `buildReceipt`.
- **Cash drawer** kick is wired but needs the drawer on the printer's RJ11 port.
- No hardware is in the test suite, so `tests/thermal.test.js` checks the byte
  stream itself: the init, the code page, the cut, CP1256 encoding, line width,
  and the route that serves it.

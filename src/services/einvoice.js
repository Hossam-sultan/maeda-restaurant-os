// Egyptian Tax Authority e-invoice: a submission-ready document per sale.
// Field names follow the published ETA invoice schema so an accountant (or a
// later ETA SDK integration) can map them straight across. The signature and
// the actual submission need the client's ETA certificate and are not done here.
//
// Every document carries its own arithmetic: net + service + VAT must equal the
// total, and the line amounts must add up to those same figures. Service is
// charged on the net and VAT is charged on net + service, which is how the
// Egyptian receipt works and why net + VAT alone does not reach the total.
import { localDate } from '../util.js';

const TAX_RATE_FALLBACK = 14;

export const DEMO_NOTE = {
  ar: 'ملف تجريبي ببيانات وهمية من نسخة العرض — مش موقّع ومش مقدّم لمنظومة مصلحة الضرائب.',
  en: 'Demo export with synthetic data from the demo build. Not signed and not submitted to the Egyptian Tax Authority.',
};

function cents(n) { return Number((n / 100).toFixed(2)); }

export function buildDocuments(db, tenant, from, to) {
  const sales = db.all(
    `SELECT s.*, b.name AS branch_name, b.address AS branch_address, c.name AS customer_name, c.tax_number AS customer_tax
       FROM sales s JOIN branches b ON b.id = s.branch_id LEFT JOIN customers c ON c.id = s.customer_id
      WHERE s.tenant_id = ? AND s.business_date BETWEEN ? AND ? AND s.status = 'paid'
      ORDER BY s.id`,
    tenant.id, from, to,
  );
  return sales.map((s) => {
    const rows = db.all('SELECT * FROM sale_lines WHERE sale_id = ? ORDER BY id', s.id);
    const addons = db.all('SELECT a.* FROM sale_line_addons a JOIN sale_lines l ON l.id = a.sale_line_id WHERE l.sale_id = ?', s.id);
    const rate = Number(tenant.tax_rate) || TAX_RATE_FALLBACK;
    const net = s.subtotal_cents - s.discount_cents;
    const service = s.service_cents;
    const tax = s.tax_cents;

    // service is spread over the lines by value so line VAT adds up to document VAT
    const gross = rows.map((l) => {
      const lineAddons = addons.filter((a) => a.sale_line_id === l.id);
      const addonTotal = lineAddons.reduce((a, x) => a + Math.round(x.price_cents * x.qty), 0);
      return { line: l, addonTotal, lineAddons, amount: l.line_total_cents + addonTotal - l.discount_cents };
    });
    const base = gross.reduce((a, g) => a + g.amount, 0) || 1;
    let assignedService = 0;
    let assignedTax = 0;
    const lines = gross.map((g, i) => {
      const last = i === gross.length - 1;
      const share = last ? service - assignedService : Math.round((service * g.amount) / base);
      const lineTax = last ? tax - assignedTax : Math.round(((g.amount + share) * rate) / 10000);
      assignedService += share;
      assignedTax += lineTax;
      return {
        description: g.line.name_snapshot + (g.lineAddons.length ? ` + ${g.lineAddons.map((a) => a.name_snapshot).join(', ')}` : ''),
        itemType: 'GS1',
        itemCode: String(g.line.menu_item_id),
        unitType: 'EA',
        quantity: g.line.qty,
        unitValue: { currencySold: tenant.currency, amountEGP: cents(g.line.unit_price_cents) },
        salesTotal: cents(g.line.line_total_cents + g.addonTotal),
        discount: { amount: cents(g.line.discount_cents) },
        serviceCharge: cents(share),
        netTotal: cents(g.amount),
        taxRate: rate,
        taxAmount: cents(lineTax),
        lineNumber: i + 1,
      };
    });

    const doc = {
      saleId: s.id,
      internalID: s.number,
      documentType: 'I',
      documentTypeVersion: '1.0',
      dateTimeIssued: s.closed_at || s.created_at,
      taxpayerActivityCode: '5610',
      issuer: {
        type: 'B',
        id: tenant.tax_number || '',
        name: tenant.name,
        address: { country: 'EG', governate: s.branch_address || '' },
      },
      receiver: {
        type: 'B',
        id: s.customer_tax || '',
        name: s.customer_name || '',
      },
      invoiceLines: lines,
      totalSalesAmount: cents(net),
      totalDiscountAmount: cents(s.discount_cents),
      totalServiceAmount: cents(service),
      totalTaxAmount: cents(tax),
      netAmount: cents(net + service),
      totalAmount: cents(s.total_cents),
      paymentMethod: 'CASH',
      tip: cents(s.tip_cents),
    };
    doc.reconciliation = reconcile(doc);
    doc._check = { net_cents: net, service_cents: service, tax_cents: tax, total_cents: s.total_cents };
    return doc;
  });
}

// The four numbers a reader will add up on their face.
export function reconcile(doc) {
  const toC = (v) => Math.round(Number(v || 0) * 100);
  const sum = toC(doc.totalSalesAmount) + toC(doc.totalServiceAmount) + toC(doc.totalTaxAmount);
  const lineNet = doc.invoiceLines.reduce((a, l) => a + toC(l.netTotal), 0);
  const lineTax = doc.invoiceLines.reduce((a, l) => a + toC(l.taxAmount), 0);
  const lineService = doc.invoiceLines.reduce((a, l) => a + toC(l.serviceCharge), 0);
  return {
    total_matches: sum === toC(doc.totalAmount),
    difference_cents: toC(doc.totalAmount) - sum,
    lines_match_net: lineNet === toC(doc.totalSalesAmount),
    lines_match_service: lineService === toC(doc.totalServiceAmount),
    lines_match_tax: lineTax === toC(doc.totalTaxAmount),
  };
}

export function totals(documents) {
  return documents.reduce((a, d) => ({
    documents: a.documents + 1,
    sales: a.sales + Math.round(d.totalSalesAmount * 100),
    service: a.service + Math.round(d.totalServiceAmount * 100),
    tax: a.tax + Math.round(d.totalTaxAmount * 100),
    total: a.total + Math.round(d.totalAmount * 100),
  }), { documents: 0, sales: 0, service: 0, tax: 0, total: 0 });
}

// The downloadable JSON: no internal fields, an explicit demo label, and the
// arithmetic restated at the top so the file cannot be read as ETA-validated.
export function exportPayload(documents, { tenant, from, to, lang = 'ar' }) {
  const sums = totals(documents);
  return {
    demo: true,
    disclaimer: DEMO_NOTE[lang] || DEMO_NOTE.ar,
    issuer: { name: tenant.name, taxNumber: tenant.tax_number },
    from,
    to,
    arithmetic: {
      formula: 'totalAmount = totalSalesAmount + totalServiceAmount + totalTaxAmount',
      totalSalesAmount: cents(sums.sales),
      totalServiceAmount: cents(sums.service),
      totalTaxAmount: cents(sums.tax),
      totalAmount: cents(sums.total),
      balanced: sums.sales + sums.service + sums.tax === sums.total,
    },
    documents: documents.map((d) => {
      const { _check, saleId, ...rest } = d;
      return rest;
    }),
  };
}

export function periodFor(tenant, from, to) {
  return { from: from || localDate(new Date().toISOString(), tenant.timezone), to: to || localDate(new Date().toISOString(), tenant.timezone) };
}

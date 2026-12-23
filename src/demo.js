// The public demo build: read-only, with one-click sign-in for the three
// personas a visitor would want to see the product through.
export const DEMO = process.env.MAEDA_DEMO === '1';

export const DEMO_LOGINS = [
  { role: 'owner', email: 'owner@zeitoun.local', password: 'owner1234', ar: 'صاحب المطعم', en: 'Owner', hintAr: 'كل حاجة: مبيعات، مخازن، تقارير، إعدادات', hintEn: 'Everything: sales, stock, reports, settings' },
  { role: 'cashier', email: 'cashier@zeitoun.local', password: 'cashier1234', ar: 'كاشير', en: 'Cashier', hintAr: 'شاشة الكاشير والوردية', hintEn: 'The POS and the shift' },
  { role: 'customer', email: 'customer@zeitoun.local', password: 'customer1234', ar: 'عميل', en: 'Customer', hintAr: 'بوابة العميل: فواتيره وحسابه', hintEn: 'The customer portal: their bills and balance' },
];

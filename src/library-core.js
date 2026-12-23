// The staff data library: every report written in plain Arabic and English,
// with the exact SQLite query the app runs and a T-SQL twin for SQL Server users.
// Placeholders :from / :to are dates (YYYY-MM-DD).

export const LIBRARY_CORE = [
  {
    id: 'daily-sales',
    group: 'المبيعات · Sales',
    title_ar: 'مبيعات كل يوم',
    title_en: 'Sales by day',
    description: {
      ar: 'بتوريك كل يوم في الفترة: عدد الفواتير، إجمالي المبيعات، الضريبة، وتكلفة المكونات. الرقم اللي بتقارن بيه كل يوم.',
      en: 'Every day in the range: number of bills, gross sales, VAT and the cost of ingredients. The number you compare day to day.',
    },
    answers: { ar: 'إحنا بعنا بكام النهاردة وأول إمبارح؟', en: 'How much did we sell today and yesterday?' },
    roles: ['owner', 'manager', 'accountant'],
    params: [{ name: 'from', label: { ar: 'من', en: 'From' }, type: 'date', default: '2026-01-01' }, { name: 'to', label: { ar: 'إلى', en: 'To' }, type: 'date', default: '2030-01-01' }],
    sql: `SELECT business_date                       AS day,
       COUNT(*)                            AS bills,
       SUM(total_cents) / 100.0            AS sales,
       SUM(tax_cents) / 100.0              AS vat,
       SUM(cost_cents) / 100.0             AS food_cost,
       ROUND(1.0 * SUM(total_cents) / COUNT(*)) / 100.0 AS avg_bill
  FROM sales
 WHERE status = 'paid'
   AND business_date BETWEEN :from AND :to
 GROUP BY business_date
 ORDER BY business_date DESC;`,
    tsql: `SELECT CAST(business_date AS date)          AS day,
       COUNT(*)                            AS bills,
       SUM(total_cents) / 100.0            AS sales,
       SUM(tax_cents) / 100.0              AS vat,
       SUM(cost_cents) / 100.0             AS food_cost,
       ROUND(1.0 * SUM(total_cents) / COUNT(*), 2) / 100.0 AS avg_bill
  FROM sales
 WHERE status = 'paid'
   AND business_date BETWEEN @from AND @to
 GROUP BY CAST(business_date AS date)
 ORDER BY day DESC;`,
  },
  {
    id: 'top-items',
    group: 'المبيعات · Sales',
    title_ar: 'الأصناف الأكثر مبيعًا',
    title_en: 'Best-selling items',
    description: {
      ar: 'كل صنف وكمية اللي اتباعت منه وقيمته، مرتب من الأعلى. بتعرف منه مين نجم المنيو ومين بتشتريه ومحدش بيطلبه.',
      en: 'Each item, how many sold and what it brought in, highest first. Shows the menu stars and the items nobody orders.',
    },
    answers: { ar: 'إيه أكتر حاجة بتتباع؟', en: 'What sells the most?' },
    roles: ['owner', 'manager', 'accountant'],
    params: [{ name: 'from', label: { ar: 'من', en: 'From' }, type: 'date', default: '2026-01-01' }, { name: 'to', label: { ar: 'إلى', en: 'To' }, type: 'date', default: '2030-01-01' }],
    sql: `SELECT l.name_snapshot                AS item,
       SUM(l.qty)                     AS qty_sold,
       SUM(l.line_total_cents) / 100.0 AS revenue,
       SUM(l.cost_cents) / 100.0       AS cost,
       (SUM(l.line_total_cents) - SUM(l.cost_cents)) / 100.0 AS margin
  FROM sale_lines l
  JOIN sales s ON s.id = l.sale_id
 WHERE s.status = 'paid'
   AND s.business_date BETWEEN :from AND :to
 GROUP BY l.name_snapshot
 ORDER BY revenue DESC;`,
    tsql: `SELECT l.name_snapshot                AS item,
       SUM(l.qty)                     AS qty_sold,
       SUM(l.line_total_cents) / 100.0 AS revenue,
       SUM(l.cost_cents) / 100.0       AS cost,
       (SUM(l.line_total_cents) - SUM(l.cost_cents)) / 100.0 AS margin
  FROM sale_lines l
  JOIN sales s ON s.id = l.sale_id
 WHERE s.status = 'paid'
   AND s.business_date BETWEEN @from AND @to
 GROUP BY l.name_snapshot
 ORDER BY revenue DESC;`,
  },
  {
    id: 'item-cost',
    group: 'المنيو · Menu',
    title_ar: 'تكلفة وهامش كل طبق من الوصفة',
    title_en: 'Dish cost and margin from the recipe',
    description: {
      ar: 'بتحسب تكلفة كل طبق من مكوناته بأسعار المخزون الحالية، وتطلع الهامش. لو الأسعار غلت، الرقم بيتغير لوحده.',
      en: 'Works out each dish cost from its ingredients at current stock prices and shows the margin. When supplier prices move, the number moves with them.',
    },
    answers: { ar: 'الطبق ده بيكلفني كام وبيكسبني كام؟', en: 'What does this plate cost me and what does it earn?' },
    roles: ['owner', 'manager', 'accountant'],
    params: [],
    sql: `SELECT m.name                                   AS dish,
       m.price_cents / 100.0                      AS price,
       ROUND(SUM(r.qty * s.cost_cents)) / 100.0   AS cost,
       (m.price_cents - ROUND(SUM(r.qty * s.cost_cents))) / 100.0 AS margin,
       ROUND(100.0 * (m.price_cents - ROUND(SUM(r.qty * s.cost_cents))) / m.price_cents, 1) AS margin_pct
  FROM menu_items m
  JOIN recipe_lines r ON r.menu_item_id = m.id
  JOIN stock_items s ON s.id = r.stock_item_id
 WHERE m.active = 1
 GROUP BY m.id
 ORDER BY margin_pct ASC;`,
    tsql: `SELECT m.name                                   AS dish,
       m.price_cents / 100.0                      AS price,
       ROUND(SUM(r.qty * s.cost_cents), 0) / 100.0 AS cost,
       (m.price_cents - ROUND(SUM(r.qty * s.cost_cents), 0)) / 100.0 AS margin,
       ROUND(100.0 * (m.price_cents - ROUND(SUM(r.qty * s.cost_cents), 0)) / m.price_cents, 1) AS margin_pct
  FROM menu_items m
  JOIN recipe_lines r ON r.menu_item_id = m.id
  JOIN stock_items s ON s.id = r.stock_item_id
 WHERE m.active = 1
 GROUP BY m.id, m.name, m.price_cents
 ORDER BY margin_pct ASC;`,
  },
  {
    id: 'low-stock',
    group: 'المخزون · Stock',
    title_ar: 'أصناف تحت حد الطلب',
    title_en: 'Items below reorder level',
    description: {
      ar: 'كل صنف كميته الكلية في كل المخازن وصلت أو نزلت تحت حد الطلب اللي انت محدده، ومعاه قيمة اللي فاضل.',
      en: 'Every item whose total quantity across warehouses has reached or fallen under the reorder level you set, with the value left.',
    },
    answers: { ar: 'إيه اللي محتاج أشتريه بكرة الصبح؟', en: 'What do I need to buy tomorrow morning?' },
    roles: ['owner', 'manager', 'storekeeper'],
    params: [],
    sql: `SELECT s.name                              AS item,
       s.unit                              AS unit,
       ROUND(COALESCE(SUM(sl.qty), 0), 3)  AS on_hand,
       s.reorder_level                     AS reorder_at,
       ROUND(COALESCE(SUM(sl.qty), 0) * s.cost_cents) / 100.0 AS value_left
  FROM stock_items s
  LEFT JOIN stock_levels sl ON sl.stock_item_id = s.id
  LEFT JOIN warehouses w ON w.id = sl.warehouse_id
 WHERE s.active = 1
 GROUP BY s.id
HAVING COALESCE(SUM(sl.qty), 0) <= s.reorder_level
 ORDER BY on_hand ASC;`,
    tsql: `SELECT s.name                              AS item,
       s.unit                              AS unit,
       ROUND(COALESCE(SUM(sl.qty), 0), 3)  AS on_hand,
       s.reorder_level                     AS reorder_at,
       ROUND(COALESCE(SUM(sl.qty), 0) * s.cost_cents, 0) / 100.0 AS value_left
  FROM stock_items s
  LEFT JOIN stock_levels sl ON sl.stock_item_id = s.id
  LEFT JOIN warehouses w ON w.id = sl.warehouse_id
 WHERE s.active = 1
 GROUP BY s.id, s.name, s.unit, s.reorder_level, s.cost_cents
HAVING COALESCE(SUM(sl.qty), 0) <= s.reorder_level
 ORDER BY on_hand ASC;`,
  },
  {
    id: 'stock-value',
    group: 'المخزون · Stock',
    title_ar: 'قيمة المخزون في كل مخزن',
    title_en: 'Stock value per warehouse',
    description: {
      ar: 'فلوسك اللي واقفة على الرف: كل صنف في كل مخزن، الكمية × التكلفة، والإجمالي.',
      en: 'Money sitting on the shelf: every item in every warehouse, quantity × cost, with the total.',
    },
    answers: { ar: 'عندي كام فلوس في المخزن؟', en: 'How much money is in stock?' },
    roles: ['owner', 'manager', 'storekeeper', 'accountant'],
    params: [],
    sql: `SELECT b.name                          AS branch,
       w.name                          AS warehouse,
       s.name                          AS item,
       sl.qty                          AS qty,
       s.unit                          AS unit,
       s.cost_cents / 100.0            AS unit_cost,
       ROUND(sl.qty * s.cost_cents) / 100.0 AS value
  FROM stock_levels sl
  JOIN warehouses w ON w.id = sl.warehouse_id
  JOIN branches b   ON b.id = w.branch_id
  JOIN stock_items s ON s.id = sl.stock_item_id
 WHERE sl.qty <> 0
 ORDER BY value DESC;`,
    tsql: `SELECT b.name                          AS branch,
       w.name                          AS warehouse,
       s.name                          AS item,
       sl.qty                          AS qty,
       s.unit                          AS unit,
       s.cost_cents / 100.0            AS unit_cost,
       ROUND(sl.qty * s.cost_cents, 0) / 100.0 AS value
  FROM stock_levels sl
  JOIN warehouses w ON w.id = sl.warehouse_id
  JOIN branches b   ON b.id = w.branch_id
  JOIN stock_items s ON s.id = sl.stock_item_id
 WHERE sl.qty <> 0
 ORDER BY value DESC;`,
  },
  {
    id: 'dead-stock',
    group: 'المخزون · Stock',
    title_ar: 'أصناف بائرة (مفيش حركة)',
    title_en: 'Dead stock (no movement)',
    description: {
      ar: 'أصناف عندها رصيد بس مفيش عليها استهلاك أو هالك في آخر 30 يوم. دي فلوس واقفة بلا شغل.',
      en: 'Items with stock on hand but no consumption or waste in the last 30 days. That is money sitting idle.',
    },
    answers: { ar: 'إيه الحاجات اللي جبتها ومحدش بيستخدمها؟', en: 'What did I buy that nobody uses?' },
    roles: ['owner', 'manager'],
    params: [],
    sql: `SELECT s.name                             AS item,
       ROUND(COALESCE((SELECT SUM(sl.qty) FROM stock_levels sl
                        JOIN warehouses w ON w.id = sl.warehouse_id
                       WHERE sl.stock_item_id = s.id), 0), 3) AS on_hand,
       ROUND(COALESCE((SELECT SUM(sl.qty) FROM stock_levels sl
                        JOIN warehouses w ON w.id = sl.warehouse_id
                       WHERE sl.stock_item_id = s.id), 0) * s.cost_cents) / 100.0 AS money_idle,
       (SELECT MAX(m.created_at) FROM stock_moves m
         WHERE m.stock_item_id = s.id AND m.kind IN ('sale','waste')) AS last_used
  FROM stock_items s
 WHERE s.active = 1
   AND COALESCE((SELECT SUM(sl.qty) FROM stock_levels sl WHERE sl.stock_item_id = s.id), 0) > 0
   AND COALESCE((SELECT MAX(m.created_at) FROM stock_moves m
                  WHERE m.stock_item_id = s.id AND m.kind IN ('sale','waste')), '2000-01-01')
       < datetime('now', '-30 days')
 ORDER BY money_idle DESC;`,
    tsql: `SELECT s.name                             AS item,
       ROUND(COALESCE((SELECT SUM(sl.qty) FROM stock_levels sl WHERE sl.stock_item_id = s.id), 0), 3) AS on_hand,
       ROUND(COALESCE((SELECT SUM(sl.qty) FROM stock_levels sl WHERE sl.stock_item_id = s.id), 0) * s.cost_cents, 0) / 100.0 AS money_idle,
       (SELECT MAX(m.created_at) FROM stock_moves m WHERE m.stock_item_id = s.id AND m.kind IN ('sale','waste')) AS last_used
  FROM stock_items s
 WHERE s.active = 1
   AND COALESCE((SELECT SUM(sl.qty) FROM stock_levels sl WHERE sl.stock_item_id = s.id), 0) > 0
   AND COALESCE((SELECT MAX(m.created_at) FROM stock_moves m WHERE m.stock_item_id = s.id AND m.kind IN ('sale','waste')), '2000-01-01')
       < DATEADD(day, -30, GETDATE())
 ORDER BY money_idle DESC;`,
  },
  {
    id: 'waste',
    group: 'المخزون · Stock',
    title_ar: 'الهالك وتكلفته',
    title_en: 'Waste and what it costs',
    description: {
      ar: 'كل اللي اترمي أو باظ في الفترة، بالكمية وبفلوسه. الرقم ده أول حاجة بتتظبط لما التكلفة تعلى.',
      en: 'Everything thrown away or spoiled in the range, by quantity and by money. This is the first number to fix when costs climb.',
    },
    answers: { ar: 'أنا برمي كام في الشهر؟', en: 'How much am I throwing away a month?' },
    roles: ['owner', 'manager', 'storekeeper'],
    params: [{ name: 'from', label: { ar: 'من', en: 'From' }, type: 'date', default: '2026-01-01' }, { name: 'to', label: { ar: 'إلى', en: 'To' }, type: 'date', default: '2030-01-01' }],
    sql: `SELECT s.name                     AS item,
       s.unit                     AS unit,
       ROUND(SUM(-m.qty), 3)      AS wasted_qty,
       ROUND(SUM(-m.qty * s.cost_cents)) / 100.0 AS waste_cost,
       COUNT(*)                   AS times
  FROM stock_moves m
  JOIN stock_items s ON s.id = m.stock_item_id
 WHERE m.kind = 'waste'
   AND m.business_date BETWEEN :from AND :to
 GROUP BY s.id
 ORDER BY waste_cost DESC;`,
    tsql: `SELECT s.name                     AS item,
       s.unit                     AS unit,
       ROUND(SUM(-m.qty), 3)      AS wasted_qty,
       ROUND(SUM(-m.qty * s.cost_cents), 0) / 100.0 AS waste_cost,
       COUNT(*)                   AS times
  FROM stock_moves m
  JOIN stock_items s ON s.id = m.stock_item_id
 WHERE m.kind = 'waste'
   AND m.business_date BETWEEN @from AND @to
 GROUP BY s.id, s.name, s.unit
 ORDER BY waste_cost DESC;`,
  },
  {
    id: 'payables',
    group: 'الموردين · Suppliers',
    title_ar: 'فلوس علينا للموردين (أعمار الدين)',
    title_en: 'What we owe suppliers (aging)',
    description: {
      ar: 'كل مورد وفلوسه اللي علينا، مقسومة قد إيه بقالها: لحد 30 يوم، 31-60، 61-90، وأكتر من 90. الفواتير المستلمة بس هي اللي بتتحسب.',
      en: 'Every supplier and what we owe them, split by how long it has been owed: up to 30 days, 31-60, 61-90, over 90. Only received purchases count.',
    },
    answers: { ar: 'أنا مديون لكام مورد وبكام؟', en: 'Which suppliers do I owe, and how much?' },
    roles: ['owner', 'manager', 'accountant', 'storekeeper'],
    params: [],
    sql: `SELECT s.name                                       AS supplier,
       s.phone                                      AS phone,
       s.opening_balance_cents / 100.0              AS opening,
       (SELECT COALESCE(SUM(p.total_cents), 0) FROM purchases p
         WHERE p.supplier_id = s.id AND p.status = 'received') / 100.0 AS purchased,
       (SELECT COALESCE(SUM(pay.amount_cents), 0) FROM supplier_payments pay
         WHERE pay.supplier_id = s.id) / 100.0      AS paid,
       (s.opening_balance_cents
        + (SELECT COALESCE(SUM(p.total_cents), 0) FROM purchases p
            WHERE p.supplier_id = s.id AND p.status = 'received')
        - (SELECT COALESCE(SUM(pay.amount_cents), 0) FROM supplier_payments pay
            WHERE pay.supplier_id = s.id)) / 100.0  AS balance
  FROM suppliers s
 WHERE s.active = 1
 ORDER BY balance DESC;`,
    tsql: `SELECT s.name                                       AS supplier,
       s.phone                                      AS phone,
       s.opening_balance_cents / 100.0              AS opening,
       (SELECT COALESCE(SUM(p.total_cents), 0) FROM purchases p
         WHERE p.supplier_id = s.id AND p.status = 'received') / 100.0 AS purchased,
       (SELECT COALESCE(SUM(pay.amount_cents), 0) FROM supplier_payments pay
         WHERE pay.supplier_id = s.id) / 100.0      AS paid,
       (s.opening_balance_cents
        + (SELECT COALESCE(SUM(p.total_cents), 0) FROM purchases p
            WHERE p.supplier_id = s.id AND p.status = 'received')
        - (SELECT COALESCE(SUM(pay.amount_cents), 0) FROM supplier_payments pay
            WHERE pay.supplier_id = s.id)) / 100.0  AS balance
  FROM suppliers s
 WHERE s.active = 1
 ORDER BY balance DESC;`,
  },
  {
    id: 'receivables',
    group: 'العملاء · Customers',
    title_ar: 'فلوس لينا عند العملاء',
    title_en: 'What customers owe us',
    description: {
      ar: 'أرصدة العملاء الآجل، وحد الائتمان، والفلوس المتأخرة أكتر من 60 يوم.',
      en: 'Credit customer balances, their credit limit, and the money overdue by more than 60 days.',
    },
    answers: { ar: 'مين عليه فلوس ومتأخر؟', en: 'Who owes us, and who is late?' },
    roles: ['owner', 'manager', 'accountant'],
    params: [],
    sql: `SELECT c.name                              AS customer,
       c.phone                             AS phone,
       c.credit_limit_cents / 100.0        AS credit_limit,
       COALESCE(SUM(l.amount_cents), 0) / 100.0 AS balance,
       (c.credit_limit_cents - COALESCE(SUM(l.amount_cents), 0)) / 100.0 AS available
  FROM customers c
  LEFT JOIN customer_ledger l ON l.customer_id = c.id
 WHERE c.active = 1
 GROUP BY c.id
HAVING COALESCE(SUM(l.amount_cents), 0) <> 0
 ORDER BY balance DESC;`,
    tsql: `SELECT c.name                              AS customer,
       c.phone                             AS phone,
       c.credit_limit_cents / 100.0        AS credit_limit,
       COALESCE(SUM(l.amount_cents), 0) / 100.0 AS balance,
       (c.credit_limit_cents - COALESCE(SUM(l.amount_cents), 0)) / 100.0 AS available
  FROM customers c
  LEFT JOIN customer_ledger l ON l.customer_id = c.id
 WHERE c.active = 1
 GROUP BY c.id, c.name, c.phone, c.credit_limit_cents
HAVING COALESCE(SUM(l.amount_cents), 0) <> 0
 ORDER BY balance DESC;`,
  },
  {
    id: 'shift-recon',
    group: 'الخزنة · Cash',
    title_ar: 'تسوية درج النقدية لكل وردية',
    title_en: 'Cash drawer reconciliation per shift',
    description: {
      ar: 'لكل وردية: العهدة، الكاش اللي دخل، مصروفات الكاش، اللي اتسحب، المتوقع، العدّ الفعلي، والفرق. أي فرق هنا معناه فلوس ضايعة أو زيادة.',
      en: 'Per shift: opening float, cash taken, cash expenses, pay-outs, expected, counted, and the difference. Any variance is money lost or gained.',
    },
    answers: { ar: 'مين قصّر في الخزنة؟', en: 'Whose drawer came up short?' },
    roles: ['owner', 'manager', 'accountant'],
    params: [],
    sql: `SELECT sh.id                                      AS shift_no,
       sh.opened_at                               AS opened,
       sh.opening_float_cents / 100.0             AS float,
       COALESCE((SELECT SUM(p.amount_cents) FROM payments p
                  WHERE p.shift_id = sh.id AND p.method = 'cash'), 0) / 100.0 AS cash_in,
       COALESCE((SELECT SUM(e.amount_cents) FROM expenses e
                  WHERE e.shift_id = sh.id AND e.method = 'cash'), 0) / 100.0 AS cash_out,
       sh.expected_cents / 100.0                  AS expected,
       sh.counted_cents / 100.0                   AS counted,
       sh.variance_cents / 100.0                  AS variance
  FROM shifts sh
 ORDER BY sh.id DESC;`,
    tsql: `SELECT sh.id                                      AS shift_no,
       sh.opened_at                               AS opened,
       sh.opening_float_cents / 100.0             AS float,
       COALESCE((SELECT SUM(p.amount_cents) FROM payments p
                  WHERE p.shift_id = sh.id AND p.method = 'cash'), 0) / 100.0 AS cash_in,
       COALESCE((SELECT SUM(e.amount_cents) FROM expenses e
                  WHERE e.shift_id = sh.id AND e.method = 'cash'), 0) / 100.0 AS cash_out,
       sh.expected_cents / 100.0                  AS expected,
       sh.counted_cents / 100.0                   AS counted,
       sh.variance_cents / 100.0                  AS variance
  FROM shifts sh
 ORDER BY sh.id DESC;`,
  },
];

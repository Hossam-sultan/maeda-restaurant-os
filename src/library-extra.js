export const LIBRARY_EXTRA = [
  {
    id: 'expenses-by-cat',
    group: 'المصروفات · Expenses',
    title_ar: 'المصروفات حسب النوع',
    title_en: 'Expenses by category',
    description: {
      ar: 'كل نوع مصروف وإجماليه في الفترة وعدد المرات. بيوريك المصروف اللي بياكل الربح من غير ما تحس.',
      en: 'Each expense category with its total and how often it happened. Shows the cost that eats profit quietly.',
    },
    answers: { ar: 'بصرف أكتر على إيه؟', en: 'Where is most of my spending going?' },
    roles: ['owner', 'manager', 'accountant'],
    params: [{ name: 'from', label: { ar: 'من', en: 'From' }, type: 'date', default: '2026-01-01' }, { name: 'to', label: { ar: 'إلى', en: 'To' }, type: 'date', default: '2030-01-01' }],
    sql: `SELECT category                    AS kind,
       COUNT(*)                    AS times,
       SUM(amount_cents) / 100.0   AS total
  FROM expenses
 WHERE business_date BETWEEN :from AND :to
 GROUP BY category
 ORDER BY total DESC;`,
    tsql: `SELECT category                    AS kind,
       COUNT(*)                    AS times,
       SUM(amount_cents) / 100.0   AS total
  FROM expenses
 WHERE business_date BETWEEN @from AND @to
 GROUP BY category
 ORDER BY total DESC;`,
  },
  {
    id: 'vat',
    group: 'الضرايب · Tax',
    title_ar: 'ملخص الضريبة',
    title_en: 'VAT summary',
    description: {
      ar: 'الضريبة اللي اتجمعت على المبيعات ناقص ضريبة المرتجعات، وصافي الضريبة المستحقة في الفترة. دي الورقة اللي بتقدمها للمحاسب.',
      en: 'VAT collected on sales minus VAT on returns, and the net VAT due for the period. The sheet you hand your accountant.',
    },
    answers: { ar: 'أنا واجب عليا ضريبة كام؟', en: 'How much VAT do I owe?' },
    roles: ['owner', 'accountant'],
    params: [{ name: 'from', label: { ar: 'من', en: 'From' }, type: 'date', default: '2026-01-01' }, { name: 'to', label: { ar: 'إلى', en: 'To' }, type: 'date', default: '2030-01-01' }],
    sql: `SELECT (SELECT COALESCE(SUM(tax_cents), 0) FROM sales
         WHERE status = 'paid' AND business_date BETWEEN :from AND :to) / 100.0 AS vat_on_sales,
       (SELECT COALESCE(SUM(tax_cents), 0) FROM sale_returns
         WHERE business_date BETWEEN :from AND :to) / 100.0 AS vat_on_returns,
       ((SELECT COALESCE(SUM(tax_cents), 0) FROM sales
          WHERE status = 'paid' AND business_date BETWEEN :from AND :to)
        - (SELECT COALESCE(SUM(tax_cents), 0) FROM sale_returns
            WHERE business_date BETWEEN :from AND :to)) / 100.0 AS vat_due;`,
    tsql: `SELECT (SELECT COALESCE(SUM(tax_cents), 0) FROM sales
         WHERE status = 'paid' AND business_date BETWEEN @from AND @to) / 100.0 AS vat_on_sales,
       (SELECT COALESCE(SUM(tax_cents), 0) FROM sale_returns
         WHERE business_date BETWEEN @from AND @to) / 100.0 AS vat_on_returns,
       ((SELECT COALESCE(SUM(tax_cents), 0) FROM sales
          WHERE status = 'paid' AND business_date BETWEEN @from AND @to)
        - (SELECT COALESCE(SUM(tax_cents), 0) FROM sale_returns
            WHERE business_date BETWEEN @from AND @to)) / 100.0 AS vat_due;`,
  },
  {
    id: 'avg-ticket',
    group: 'المبيعات · Sales',
    title_ar: 'متوسط الفاتورة حسب القناة',
    title_en: 'Average bill by channel',
    description: {
      ar: 'متوسط الفاتورة في الصالة والتيك أواي والدليفري. الدليفري غالبًا أعلى، والصالة أعلى ربحًا.',
      en: 'Average bill for dine-in, takeaway and delivery. Delivery is usually bigger; dine-in is usually more profitable.',
    },
    answers: { ar: 'الدليفري بيجيب أكتر ولا الصالة؟', en: 'Does delivery bring more than dine-in?' },
    roles: ['owner', 'manager'],
    params: [{ name: 'from', label: { ar: 'من', en: 'From' }, type: 'date', default: '2026-01-01' }, { name: 'to', label: { ar: 'إلى', en: 'To' }, type: 'date', default: '2030-01-01' }],
    sql: `SELECT channel,
       COUNT(*)                          AS bills,
       SUM(total_cents) / 100.0          AS sales,
       ROUND(1.0 * SUM(total_cents) / COUNT(*)) / 100.0 AS avg_bill
  FROM sales
 WHERE status = 'paid' AND business_date BETWEEN :from AND :to
 GROUP BY channel
 ORDER BY sales DESC;`,
    tsql: `SELECT channel,
       COUNT(*)                          AS bills,
       SUM(total_cents) / 100.0          AS sales,
       ROUND(1.0 * SUM(total_cents) / COUNT(*), 2) / 100.0 AS avg_bill
  FROM sales
 WHERE status = 'paid' AND business_date BETWEEN @from AND @to
 GROUP BY channel
 ORDER BY sales DESC;`,
  },
  {
    id: 'peak-hours',
    group: 'المبيعات · Sales',
    title_ar: 'ساعات الذروة',
    title_en: 'Peak hours',
    description: {
      ar: 'المبيعات على كل ساعة من اليوم (بتوقيت القاهرة). بتحط عليها الشيفتات وتظبيط عدد العمال.',
      en: 'Sales per hour of the day (Cairo time). Use it to plan shifts and staffing.',
    },
    answers: { ar: 'إمتى بيبقى المطعم زحمة؟', en: 'When is the restaurant busiest?' },
    roles: ['owner', 'manager'],
    params: [{ name: 'from', label: { ar: 'من', en: 'From' }, type: 'date', default: '2026-01-01' }, { name: 'to', label: { ar: 'إلى', en: 'To' }, type: 'date', default: '2030-01-01' }],
    sql: `SELECT CAST(strftime('%H', created_at) AS INTEGER) AS hour_utc,
       COUNT(*)                    AS bills,
       SUM(total_cents) / 100.0    AS sales
  FROM sales
 WHERE status = 'paid' AND business_date BETWEEN :from AND :to
 GROUP BY hour_utc
 ORDER BY hour_utc;`,
    tsql: `SELECT DATEPART(hour, created_at) AS hour_utc,
       COUNT(*)                    AS bills,
       SUM(total_cents) / 100.0    AS sales
  FROM sales
 WHERE status = 'paid' AND business_date BETWEEN @from AND @to
 GROUP BY DATEPART(hour, created_at)
 ORDER BY hour_utc;`,
  },
  {
    id: 'staff-sales',
    group: 'الموظفين · Staff',
    title_ar: 'مبيعات كل موظف',
    title_en: 'Sales per staff member',
    description: {
      ar: 'كل كاشير أو ويتر: عدد الطلبات وإجمالي المبيعات في الفترة. مش تقييم كامل، بس صورة سريعة.',
      en: 'Each cashier or waiter: number of orders and total sales in the range. Not a full appraisal, but a quick picture.',
    },
    answers: { ar: 'مين بيبيع أكتر؟', en: 'Who sells the most?' },
    roles: ['owner', 'manager'],
    params: [{ name: 'from', label: { ar: 'من', en: 'From' }, type: 'date', default: '2026-01-01' }, { name: 'to', label: { ar: 'إلى', en: 'To' }, type: 'date', default: '2030-01-01' }],
    sql: `SELECT u.name                       AS staff,
       u.role                       AS role,
       COUNT(*)                     AS bills,
       SUM(s.total_cents) / 100.0   AS sales
  FROM sales s
  JOIN users u ON u.id = s.created_by
 WHERE s.status = 'paid' AND s.business_date BETWEEN :from AND :to
 GROUP BY u.id
 ORDER BY sales DESC;`,
    tsql: `SELECT u.name                       AS staff,
       u.role                       AS role,
       COUNT(*)                     AS bills,
       SUM(s.total_cents) / 100.0   AS sales
  FROM sales s
  JOIN users u ON u.id = s.created_by
 WHERE s.status = 'paid' AND s.business_date BETWEEN @from AND @to
 GROUP BY u.id, u.name, u.role
 ORDER BY sales DESC;`,
  },
  {
    id: 'item-card',
    group: 'المخزون · Stock',
    title_ar: 'كارت صنف (كل حركته)',
    title_en: 'Item card (full movement)',
    description: {
      ar: 'كل حركة على صنف واحد: شراء، بيع، مرتجع، هالك، تحويل، جرد — بالكمية والرصيد بعد كل حركة.',
      en: 'Every movement on one item: purchase, sale, return, waste, transfer, count, with the running balance.',
    },
    answers: { ar: 'الصنف ده راح فين؟', en: 'Where did this item go?' },
    roles: ['owner', 'manager', 'storekeeper', 'accountant'],
    params: [{ name: 'item', label: { ar: 'كود الصنف', en: 'Item id' }, type: 'number', default: '1' }],
    sql: `SELECT m.created_at                AS at,
       m.kind                      AS movement,
       m.qty                       AS change_qty,
       s.unit                      AS unit,
       w.name                      AS warehouse,
       ROUND(SUM(m.qty) OVER (PARTITION BY m.warehouse_id ORDER BY m.id), 3) AS running_balance,
       m.note                      AS note
  FROM stock_moves m
  JOIN stock_items s ON s.id = m.stock_item_id
  JOIN warehouses w ON w.id = m.warehouse_id
 WHERE m.stock_item_id = :item
 ORDER BY m.id;`,
    tsql: `SELECT m.created_at                AS at,
       m.kind                      AS movement,
       m.qty                       AS change_qty,
       s.unit                      AS unit,
       w.name                      AS warehouse,
       ROUND(SUM(m.qty) OVER (PARTITION BY m.warehouse_id ORDER BY m.id), 3) AS running_balance,
       m.note                      AS note
  FROM stock_moves m
  JOIN stock_items s ON s.id = m.stock_item_id
  JOIN warehouses w ON w.id = m.warehouse_id
 WHERE m.stock_item_id = @item
 ORDER BY m.id;`,
  },
  {
    id: 'open-orders',
    group: 'التشغيل · Operations',
    title_ar: 'الطلبات المفتوحة دلوقتي',
    title_en: 'Open orders right now',
    description: {
      ar: 'الطلبات اللي لسه مفتوحة: الطاولة، الكاشير، الوقت اللي فات، والإجمالي لحد دلوقتي.',
      en: 'Orders still open: table, cashier, how long they have been open, and the running total.',
    },
    answers: { ar: 'إيه اللي لسه مفتوح ومستني؟', en: 'What is still open and waiting?' },
    roles: ['owner', 'manager', 'cashier'],
    params: [],
    sql: `SELECT s.number                       AS order_no,
       COALESCE(t.code, '-')          AS table_code,
       u.name                         AS cashier,
       s.created_at                   AS opened_at,
       ROUND((julianday('now') - julianday(s.created_at)) * 24 * 60) AS minutes_open,
       s.total_cents / 100.0          AS total
  FROM sales s
  LEFT JOIN tables_ t ON t.id = s.table_id
  LEFT JOIN users u ON u.id = s.created_by
 WHERE s.status = 'open'
 ORDER BY s.id;`,
    tsql: `SELECT s.number                       AS order_no,
       COALESCE(t.code, '-')          AS table_code,
       u.name                         AS cashier,
       s.created_at                   AS opened_at,
       DATEDIFF(minute, s.created_at, GETDATE()) AS minutes_open,
       s.total_cents / 100.0          AS total
  FROM sales s
  LEFT JOIN tables_ t ON t.id = s.table_id
  LEFT JOIN users u ON u.id = s.created_by
 WHERE s.status = 'open'
 ORDER BY s.id;`,
  },
  {
    id: 'pnl',
    group: 'الحسابات · Accounts',
    title_ar: 'قائمة الدخل المبسطة',
    title_en: 'Simple profit & loss',
    description: {
      ar: 'إيراد بدون ضريبة، ناقص تكلفة المكونات، ناقص المصروفات، يطلع صافي الربح. ده الرقم اللي بيقيس الشهر.',
      en: 'Revenue ex-VAT, minus ingredient cost, minus expenses, equals net profit. This is the number that measures the month.',
    },
    answers: { ar: 'أنا كسبت كام الشهر ده فعلًا؟', en: 'How much did I really make this month?' },
    roles: ['owner', 'accountant'],
    params: [{ name: 'from', label: { ar: 'من', en: 'From' }, type: 'date', default: '2026-01-01' }, { name: 'to', label: { ar: 'إلى', en: 'To' }, type: 'date', default: '2030-01-01' }],
    sql: `SELECT
  (SELECT COALESCE(SUM(total_cents - tax_cents), 0) FROM sales
    WHERE status = 'paid' AND business_date BETWEEN :from AND :to)
  - (SELECT COALESCE(SUM(total_cents - tax_cents), 0) FROM sale_returns
      WHERE business_date BETWEEN :from AND :to)                       AS revenue_ex_vat,
  (SELECT COALESCE(SUM(cost_cents), 0) FROM sales
    WHERE status = 'paid' AND business_date BETWEEN :from AND :to)
  - (SELECT COALESCE(SUM(l.cost_cents), 0) FROM sale_return_lines l
      JOIN sale_returns r ON r.id = l.return_id
     WHERE r.business_date BETWEEN :from AND :to)                      AS food_cost,
  (SELECT COALESCE(SUM(amount_cents), 0) FROM expenses
    WHERE business_date BETWEEN :from AND :to)                         AS expenses;`,
    tsql: `SELECT
  (SELECT COALESCE(SUM(total_cents - tax_cents), 0) FROM sales
    WHERE status = 'paid' AND business_date BETWEEN @from AND @to)
  - (SELECT COALESCE(SUM(total_cents - tax_cents), 0) FROM sale_returns
      WHERE business_date BETWEEN @from AND @to)                       AS revenue_ex_vat,
  (SELECT COALESCE(SUM(cost_cents), 0) FROM sales
    WHERE status = 'paid' AND business_date BETWEEN @from AND @to)
  - (SELECT COALESCE(SUM(l.cost_cents), 0) FROM sale_return_lines l
      JOIN sale_returns r ON r.id = l.return_id
     WHERE r.business_date BETWEEN @from AND @to)                      AS food_cost,
  (SELECT COALESCE(SUM(amount_cents), 0) FROM expenses
    WHERE business_date BETWEEN @from AND @to)                         AS expenses;`,
  },
  {
    id: 'food-cost',
    group: 'الحسابات · Accounts',
    title_ar: 'نسبة تكلفة الطعام يوم بيوم',
    title_en: 'Food cost percentage by day',
    description: {
      ar: 'تكلفة المكونات ÷ الإيراد بدون ضريبة، في المية، لكل يوم. فوق 35% غالبًا فيه مشكلة في الأسعار أو الهالك.',
      en: 'Ingredient cost ÷ revenue ex-VAT, as a percentage, per day. Above 35% usually means pricing or waste trouble.',
    },
    answers: { ar: 'نسبة تكلفة الطعام عندي كام؟', en: 'What is my food cost percentage?' },
    roles: ['owner', 'manager', 'accountant'],
    params: [{ name: 'from', label: { ar: 'من', en: 'From' }, type: 'date', default: '2026-01-01' }, { name: 'to', label: { ar: 'إلى', en: 'To' }, type: 'date', default: '2030-01-01' }],
    sql: `SELECT business_date                                     AS day,
       SUM(total_cents - tax_cents) / 100.0                AS revenue,
       SUM(cost_cents) / 100.0                             AS food_cost,
       ROUND(100.0 * SUM(cost_cents) / NULLIF(SUM(total_cents - tax_cents), 0), 1) AS food_cost_pct
  FROM sales
 WHERE status = 'paid' AND business_date BETWEEN :from AND :to
 GROUP BY business_date
 ORDER BY business_date DESC;`,
    tsql: `SELECT business_date                                     AS day,
       SUM(total_cents - tax_cents) / 100.0                AS revenue,
       SUM(cost_cents) / 100.0                             AS food_cost,
       ROUND(100.0 * SUM(cost_cents) / NULLIF(SUM(total_cents - tax_cents), 0), 1) AS food_cost_pct
  FROM sales
 WHERE status = 'paid' AND business_date BETWEEN @from AND @to
 GROUP BY business_date
 ORDER BY business_date DESC;`,
  },
  {
    id: 'transfers',
    group: 'المخزون · Stock',
    title_ar: 'التحويلات بين المخازن',
    title_en: 'Transfers between warehouses',
    description: {
      ar: 'كل تحويل: من مخزن لإيه، إيه اللي اتحول، واتستلم ولا لسه. التحويل اللي مرسل ومتستلمش معناه بضاعة في النص.',
      en: 'Every transfer: from which store to which, what moved, and whether it was received. A sent-but-not-received transfer means goods in limbo.',
    },
    answers: { ar: 'إيه اللي في النص بين المخازن؟', en: 'What is stuck between stores?' },
    roles: ['owner', 'manager', 'storekeeper'],
    params: [],
    sql: `SELECT tr.id                       AS transfer_no,
       wf.name                     AS from_store,
       wt.name                     AS to_store,
       tr.status                   AS status,
       tr.created_at               AS created,
       (SELECT COUNT(*) FROM transfer_lines tl WHERE tl.transfer_id = tr.id) AS lines
  FROM transfers tr
  JOIN warehouses wf ON wf.id = tr.from_warehouse_id
  JOIN warehouses wt ON wt.id = tr.to_warehouse_id
 ORDER BY tr.id DESC;`,
    tsql: `SELECT tr.id                       AS transfer_no,
       wf.name                     AS from_store,
       wt.name                     AS to_store,
       tr.status                   AS status,
       tr.created_at               AS created,
       (SELECT COUNT(*) FROM transfer_lines tl WHERE tl.transfer_id = tr.id) AS lines
  FROM transfers tr
  JOIN warehouses wf ON wf.id = tr.from_warehouse_id
  JOIN warehouses wt ON wt.id = tr.to_warehouse_id
 ORDER BY tr.id DESC;`,
  },
];

const express = require('express');
const { allQuery, getQuery, runQuery } = require('../database/db');
const { requireLogin, requireRole } = require('../middleware/auth');
const router = express.Router();

// List orders
router.get('/api/orders', requireLogin, async (req, res) => {
  try {
    let sql = `
      SELECT o.*, c.name as customer_name, c.phone as customer_phone,
             u.full_name as created_by_name
      FROM orders o
      JOIN customers c ON o.customer_id = c.id
      LEFT JOIN users u ON o.created_by = u.id
    `;
    const params = [];

    // Salesman sees only own orders
    if (req.session.role === 'salesman') {
      sql += ` WHERE o.created_by = ?`;
      params.push(req.session.userId);
    }

    sql += ` ORDER BY o.created_at DESC`;
    const orders = await allQuery(sql, params);
    res.json(orders);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get order details
router.get('/api/orders/:id', requireLogin, async (req, res) => {
  try {
    const order = await getQuery(
      `SELECT o.*, c.name as customer_name, c.gstin, c.address, c.phone
       FROM orders o JOIN customers c ON o.customer_id = c.id WHERE o.id = ?`,
      [req.params.id]
    );
    if (!order) return res.status(404).json({ error: 'Order not found' });

    const items = await allQuery(
      `SELECT oi.*, p.name as product_name, p.code as product_code, p.hsn_code
       FROM order_items oi JOIN products p ON oi.product_id = p.id
       WHERE oi.order_id = ?`,
      [req.params.id]
    );
    res.json({ order, items });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Create order
router.post('/api/orders', requireLogin, async (req, res) => {
  try {
    const { customer_id, items, notes, order_date } = req.body;
    // items: [{ product_id, quantity, rate }]

    if (!customer_id || !items || !items.length) {
      return res.status(400).json({ error: 'Customer and at least one item required' });
    }

    const count = await getQuery(`SELECT COUNT(*) as c FROM orders`);
    const orderNo = `ORD-${new Date().getFullYear()}-${String((count?.c || 0) + 1).padStart(3, '0')}`;

    let total = 0;
    for (const item of items) {
      total += (item.quantity * item.rate);
    }

    const result = await runQuery(
      `INSERT INTO orders (order_no, customer_id, order_date, status, total_amount, notes, created_by)
       VALUES (?, ?, ?, 'pending', ?, ?, ?)`,
      [orderNo, customer_id, order_date || new Date().toISOString().slice(0, 10), total, notes, req.session.userId]
    );

    for (const item of items) {
      await runQuery(
        `INSERT INTO order_items (order_id, product_id, quantity, rate, amount)
         VALUES (?, ?, ?, ?, ?)`,
        [result.id, item.product_id, item.quantity, item.rate, item.quantity * item.rate]
      );
    }

    await runQuery(
      `INSERT INTO audit_logs (user_id, action, table_name, record_id, new_values)
       VALUES (?, 'CREATE_ORDER', 'orders', ?, ?)`,
      [req.session.userId, result.id, JSON.stringify({ order_no: orderNo, total })]
    );

    res.json({ success: true, id: result.id, order_no: orderNo });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// Approve / Reject order
router.post('/api/orders/:id/status', requireRole('admin', 'owner'), async (req, res) => {
  try {
    const { status } = req.body; // approved / rejected
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const order = await getQuery(`SELECT * FROM orders WHERE id = ?`, [req.params.id]);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (order.status !== 'pending') {
      return res.status(400).json({ error: 'Only pending orders can be approved/rejected' });
    }

    await runQuery(
      `UPDATE orders SET status = ?, approved_by = ?, approved_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [status, req.session.userId, req.params.id]
    );

    res.json({ success: true, status });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Generate GST Invoice from approved order
router.post('/api/orders/:id/invoice', requireRole('admin', 'owner'), async (req, res) => {
  try {
    const order = await getQuery(
      `SELECT o.*, c.name as customer_name, c.gstin, c.address
       FROM orders o JOIN customers c ON o.customer_id = c.id WHERE o.id = ?`,
      [req.params.id]
    );
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (!['approved', 'dispatched'].includes(order.status)) {
      return res.status(400).json({ error: 'Order must be approved first' });
    }

    // Check if invoice already exists
    const existing = await getQuery(`SELECT id FROM invoices WHERE order_id = ?`, [req.params.id]);
    if (existing) return res.status(400).json({ error: 'Invoice already generated for this order' });

    const items = await allQuery(
      `SELECT oi.*, p.name, p.hsn_code, p.gst_rate
       FROM order_items oi JOIN products p ON oi.product_id = p.id
       WHERE oi.order_id = ?`,
      [req.params.id]
    );

    const count = await getQuery(`SELECT COUNT(*) as c FROM invoices`);
    const fy = new Date().getMonth() >= 3 
      ? `${new Date().getFullYear()}-${String(new Date().getFullYear() + 1).slice(2)}`
      : `${new Date().getFullYear() - 1}-${String(new Date().getFullYear()).slice(2)}`;
    const invoiceNo = `INV-${fy}-${String((count?.c || 0) + 1).padStart(3, '0')}`;

    let subtotal = 0;
    let totalCgst = 0, totalSgst = 0, totalIgst = 0;

    // Assume intra-state (CGST+SGST). For inter-state use IGST.
    const isInterState = false; // can be determined from GSTIN state codes

    for (const item of items) {
      const taxable = item.quantity * item.rate;
      const gstRate = item.gst_rate || 5;
      subtotal += taxable;
      if (isInterState) {
        totalIgst += taxable * (gstRate / 100);
      } else {
        totalCgst += taxable * (gstRate / 200);
        totalSgst += taxable * (gstRate / 200);
      }
    }

    const totalAmount = +(subtotal + totalCgst + totalSgst + totalIgst).toFixed(2);

    const invResult = await runQuery(
      `INSERT INTO invoices (invoice_no, order_id, customer_id, invoice_date, financial_year, subtotal, cgst, sgst, igst, total_amount, status, created_by)
       VALUES (?, ?, ?, date('now'), ?, ?, ?, ?, ?, ?, 'issued', ?)`,
      [invoiceNo, order.id, order.customer_id, fy, subtotal, totalCgst, totalSgst, totalIgst, totalAmount, req.session.userId]
    );

    for (const item of items) {
      const taxable = item.quantity * item.rate;
      const gstRate = item.gst_rate || 5;
      const cgst = isInterState ? 0 : +(taxable * gstRate / 200).toFixed(2);
      const sgst = isInterState ? 0 : +(taxable * gstRate / 200).toFixed(2);
      const igst = isInterState ? +(taxable * gstRate / 100).toFixed(2) : 0;
      const amount = +(taxable + cgst + sgst + igst).toFixed(2);

      await runQuery(
        `INSERT INTO invoice_items (invoice_id, product_id, quantity, rate, hsn_code, gst_rate, taxable_amount, cgst, sgst, igst, amount)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [invResult.id, item.product_id, item.quantity, item.rate, item.hsn_code, gstRate, taxable, cgst, sgst, igst, amount]
      );
    }

    // Update customer outstanding
    await runQuery(
      `UPDATE customers SET outstanding = outstanding + ? WHERE id = ?`,
      [totalAmount, order.customer_id]
    );

    res.json({ success: true, invoice_id: invResult.id, invoice_no: invoiceNo, total: totalAmount });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// Dispatch order (reduce stock)
router.post('/api/orders/:id/dispatch', requireRole('admin', 'owner'), async (req, res) => {
  try {
    const order = await getQuery(`SELECT * FROM orders WHERE id = ?`, [req.params.id]);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (order.status !== 'approved') {
      return res.status(400).json({ error: 'Order must be approved before dispatch' });
    }

    const items = await allQuery(`SELECT * FROM order_items WHERE order_id = ?`, [req.params.id]);

    for (const item of items) {
      const product = await getQuery(`SELECT current_stock, unit_id FROM products WHERE id = ?`, [item.product_id]);
      if ((product.current_stock || 0) < item.quantity) {
        return res.status(400).json({ 
          error: `Insufficient stock for product ID ${item.product_id}. Available: ${product.current_stock}` 
        });
      }
      const newStock = product.current_stock - item.quantity;
      await runQuery(`UPDATE products SET current_stock = ? WHERE id = ?`, [newStock, item.product_id]);
      await runQuery(
        `INSERT INTO stock_ledger (transaction_date, material_type, material_id, movement_type, quantity, unit_id, reference_type, reference_id, balance_after, created_by)
         VALUES (date('now'), 'finished', ?, 'out', ?, ?, 'sales', ?, ?, ?)`,
        [item.product_id, item.quantity, product.unit_id, order.id, newStock, req.session.userId]
      );
    }

    await runQuery(`UPDATE orders SET status = 'dispatched' WHERE id = ?`, [req.params.id]);
    res.json({ success: true, message: 'Order dispatched and stock updated' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// List invoices
router.get('/api/invoices', requireLogin, async (req, res) => {
  try {
    const invoices = await allQuery(
      `SELECT i.*, c.name as customer_name 
       FROM invoices i JOIN customers c ON i.customer_id = c.id
       ORDER BY i.invoice_date DESC`
    );
    res.json(invoices);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get invoice detail
router.get('/api/invoices/:id', requireLogin, async (req, res) => {
  try {
    const invoice = await getQuery(
      `SELECT i.*, c.name as customer_name, c.gstin, c.address, c.phone, c.contact_person
       FROM invoices i JOIN customers c ON i.customer_id = c.id WHERE i.id = ?`,
      [req.params.id]
    );
    if (!invoice) return res.status(404).json({ error: 'Invoice not found' });

    const items = await allQuery(
      `SELECT ii.*, p.name as product_name, p.code as product_code
       FROM invoice_items ii JOIN products p ON ii.product_id = p.id
       WHERE ii.invoice_id = ?`,
      [req.params.id]
    );
    res.json({ invoice, items });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;

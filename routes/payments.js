const express = require('express');
const { allQuery, getQuery, runQuery } = require('../database/db');
const { requireLogin, requireRole } = require('../middleware/auth');
const router = express.Router();

router.get('/api/payments', requireLogin, async (req, res) => {
  try {
    const payments = await allQuery(
      `SELECT p.*, c.name as customer_name
       FROM payments p JOIN customers c ON p.customer_id = c.id
       ORDER BY p.payment_date DESC`
    );
    res.json(payments);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/api/payments', requireRole('admin', 'owner', 'accountant'), async (req, res) => {
  try {
    const { customer_id, amount, payment_date, payment_mode, reference_no, notes, invoice_id } = req.body;
    if (!customer_id || !amount) {
      return res.status(400).json({ error: 'Customer and amount required' });
    }

    const count = await getQuery(`SELECT COUNT(*) as c FROM payments`);
    const paymentNo = `PAY-${new Date().getFullYear()}-${String((count?.c || 0) + 1).padStart(3, '0')}`;

    const result = await runQuery(
      `INSERT INTO payments (payment_no, customer_id, payment_date, amount, payment_mode, reference_no, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [paymentNo, customer_id, payment_date || new Date().toISOString().slice(0, 10), amount, payment_mode || 'cash', reference_no, notes, req.session.userId]
    );

    // Allocate to invoice if provided
    if (invoice_id) {
      await runQuery(
        `INSERT INTO payment_allocations (payment_id, invoice_id, amount) VALUES (?, ?, ?)`,
        [result.id, invoice_id, amount]
      );
    }

    // Reduce outstanding
    await runQuery(
      `UPDATE customers SET outstanding = MAX(0, outstanding - ?) WHERE id = ?`,
      [amount, customer_id]
    );

    res.json({ success: true, id: result.id, payment_no: paymentNo });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// Outstanding report
router.get('/api/payments/outstanding', requireLogin, async (req, res) => {
  try {
    const data = await allQuery(
      `SELECT c.id, c.code, c.name, c.phone, c.outstanding, c.customer_type,
              (SELECT MAX(invoice_date) FROM invoices WHERE customer_id = c.id) as last_invoice_date
       FROM customers c
       WHERE c.outstanding > 0 AND c.is_active = 1
       ORDER BY c.outstanding DESC`
    );
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;

const express = require('express');
const { allQuery, getQuery, runQuery } = require('../database/db');
const { requireLogin, requireRole } = require('../middleware/auth');
const router = express.Router();

// Stock summary
router.get('/api/inventory/summary', requireLogin, async (req, res) => {
  try {
    const raw = await allQuery(
      `SELECT rm.id, rm.code, rm.name, rm.current_stock, rm.min_stock, rm.cost_per_unit,
              u.abbreviation as unit,
              CASE WHEN rm.current_stock <= rm.min_stock THEN 1 ELSE 0 END as is_low
       FROM raw_materials rm JOIN units u ON rm.unit_id = u.id ORDER BY rm.name`
    );
    const finished = await allQuery(
      `SELECT p.id, p.code, p.name, p.current_stock, p.min_stock, p.selling_price,
              u.abbreviation as unit,
              CASE WHEN p.current_stock <= p.min_stock THEN 1 ELSE 0 END as is_low
       FROM products p JOIN units u ON p.unit_id = u.id WHERE p.is_active = 1 ORDER BY p.name`
    );
    res.json({ raw, finished });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Stock ledger
router.get('/api/inventory/ledger', requireLogin, async (req, res) => {
  try {
    const { type, material_id, limit } = req.query;
    let sql = `
      SELECT sl.*, 
        CASE 
          WHEN sl.material_type = 'raw' THEN (SELECT name FROM raw_materials WHERE id = sl.material_id)
          WHEN sl.material_type = 'finished' THEN (SELECT name FROM products WHERE id = sl.material_id)
          ELSE 'Unknown'
        END as material_name
      FROM stock_ledger sl
    `;
    const params = [];
    const conditions = [];

    if (type) {
      conditions.push(`sl.material_type = ?`);
      params.push(type);
    }
    if (material_id) {
      conditions.push(`sl.material_id = ?`);
      params.push(material_id);
    }
    if (conditions.length) sql += ` WHERE ` + conditions.join(' AND ');
    sql += ` ORDER BY sl.transaction_date DESC, sl.id DESC LIMIT ?`;
    params.push(parseInt(limit) || 100);

    const ledger = await allQuery(sql, params);
    res.json(ledger);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Record purchase
router.post('/api/inventory/purchase', requireRole('supervisor', 'admin', 'owner'), async (req, res) => {
  try {
    const { supplier_id, purchase_date, invoice_no, items, notes } = req.body;
    // items: [{ raw_material_id, quantity, rate }]

    if (!items || !items.length) {
      return res.status(400).json({ error: 'At least one item required' });
    }

    const count = await getQuery(`SELECT COUNT(*) as c FROM purchases`);
    const purchaseNo = `PUR-${new Date().getFullYear()}-${String((count?.c || 0) + 1).padStart(3, '0')}`;

    let total = 0;
    for (const item of items) total += item.quantity * item.rate;

    const result = await runQuery(
      `INSERT INTO purchases (purchase_no, supplier_id, purchase_date, invoice_no, total_amount, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [purchaseNo, supplier_id, purchase_date || new Date().toISOString().slice(0, 10), invoice_no, total, notes, req.session.userId]
    );

    for (const item of items) {
      const amount = item.quantity * item.rate;
      await runQuery(
        `INSERT INTO purchase_items (purchase_id, raw_material_id, quantity, unit_id, rate, amount)
         VALUES (?, ?, ?, (SELECT unit_id FROM raw_materials WHERE id = ?), ?, ?)`,
        [result.id, item.raw_material_id, item.quantity, item.raw_material_id, item.rate, amount]
      );

      // Update stock
      const rm = await getQuery(`SELECT current_stock, unit_id FROM raw_materials WHERE id = ?`, [item.raw_material_id]);
      const newStock = (rm.current_stock || 0) + item.quantity;
      await runQuery(`UPDATE raw_materials SET current_stock = ?, cost_per_unit = ? WHERE id = ?`, 
        [newStock, item.rate, item.raw_material_id]);

      await runQuery(
        `INSERT INTO stock_ledger (transaction_date, material_type, material_id, movement_type, quantity, unit_id, reference_type, reference_id, balance_after, created_by)
         VALUES (?, 'raw', ?, 'in', ?, ?, 'purchase', ?, ?, ?)`,
        [purchase_date || new Date().toISOString().slice(0, 10), item.raw_material_id, item.quantity, rm.unit_id, result.id, newStock, req.session.userId]
      );
    }

    res.json({ success: true, id: result.id, purchase_no: purchaseNo });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// Batches for QR tracking
router.get('/api/inventory/batches', requireLogin, async (req, res) => {
  try {
    const batches = await allQuery(
      `SELECT sb.*, p.name as product_name, p.code as product_code
       FROM stock_batches sb
       LEFT JOIN products p ON sb.product_id = p.id
       WHERE sb.status = 'active'
       ORDER BY sb.manufacturing_date DESC`
    );
    res.json(batches);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/api/inventory/batches/:batchNo', requireLogin, async (req, res) => {
  try {
    const batch = await getQuery(
      `SELECT sb.*, p.name as product_name, p.code as product_code, p.description
       FROM stock_batches sb
       LEFT JOIN products p ON sb.product_id = p.id
       WHERE sb.batch_no = ?`,
      [req.params.batchNo]
    );
    if (!batch) return res.status(404).json({ error: 'Batch not found' });
    res.json(batch);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;

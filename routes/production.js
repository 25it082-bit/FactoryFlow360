const express = require('express');
const { allQuery, getQuery, runQuery } = require('../database/db');
const { requireLogin, requireRole } = require('../middleware/auth');
const router = express.Router();

// List production runs
router.get('/api/production', requireLogin, async (req, res) => {
  try {
    const runs = await allQuery(
      `SELECT pr.*, p.name as product_name, p.code as product_code,
              u.full_name as created_by_name
       FROM production_runs pr
       JOIN products p ON pr.product_id = p.id
       LEFT JOIN users u ON pr.created_by = u.id
       ORDER BY pr.production_date DESC, pr.id DESC`
    );
    res.json(runs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get single production run with consumption
router.get('/api/production/:id', requireLogin, async (req, res) => {
  try {
    const run = await getQuery(
      `SELECT pr.*, p.name as product_name FROM production_runs pr
       JOIN products p ON pr.product_id = p.id WHERE pr.id = ?`,
      [req.params.id]
    );
    if (!run) return res.status(404).json({ error: 'Production run not found' });

    const consumption = await allQuery(
      `SELECT pc.*, rm.name as material_name, rm.code as material_code, u.abbreviation as unit
       FROM production_consumption pc
       JOIN raw_materials rm ON pc.raw_material_id = rm.id
       JOIN units u ON rm.unit_id = u.id
       WHERE pc.production_run_id = ?`,
      [req.params.id]
    );

    res.json({ run, consumption });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Create production run
router.post('/api/production', requireRole('supervisor', 'admin', 'owner'), async (req, res) => {
  try {
    const { product_id, planned_qty, production_date, notes } = req.body;
    if (!product_id || !planned_qty) {
      return res.status(400).json({ error: 'Product and planned quantity required' });
    }

    // Get active BOM
    const bom = await getQuery(
      `SELECT * FROM bom WHERE product_id = ? AND is_active = 1`,
      [product_id]
    );
    if (!bom) {
      return res.status(400).json({ error: 'No active BOM found for this product' });
    }

    // Generate batch number
    const product = await getQuery(`SELECT code FROM products WHERE id = ?`, [product_id]);
    const count = await getQuery(`SELECT COUNT(*) as c FROM production_runs WHERE product_id = ?`, [product_id]);
    const batchNo = `${product.code.substring(0, 3).toUpperCase()}-${String((count?.c || 0) + 1).padStart(3, '0')}`;

    const result = await runQuery(
      `INSERT INTO production_runs (batch_no, product_id, bom_id, planned_qty, production_date, status, notes, created_by)
       VALUES (?, ?, ?, ?, ?, 'planned', ?, ?)`,
      [batchNo, product_id, bom.id, planned_qty, production_date || new Date().toISOString().slice(0, 10), notes, req.session.userId]
    );

    // Pre-calculate planned consumption based on BOM (scaled)
    const bomItems = await allQuery(`SELECT * FROM bom_items WHERE bom_id = ?`, [bom.id]);
    const scale = planned_qty / (bom.expected_yield || 100);

    for (const item of bomItems) {
      const planned = +(item.quantity * scale).toFixed(3);
      await runQuery(
        `INSERT INTO production_consumption (production_run_id, raw_material_id, planned_qty, actual_qty, variance_qty, variance_pct)
         VALUES (?, ?, ?, 0, 0, 0)`,
        [result.id, item.raw_material_id, planned]
      );
    }

    res.json({ success: true, id: result.id, batch_no: batchNo });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// Complete production run - record actuals
router.post('/api/production/:id/complete', requireRole('supervisor', 'admin', 'owner'), async (req, res) => {
  try {
    const { actual_qty, wastage_qty, consumptions, notes } = req.body;
    // consumptions: [{ raw_material_id, actual_qty, reason }]

    const run = await getQuery(`SELECT * FROM production_runs WHERE id = ?`, [req.params.id]);
    if (!run) return res.status(404).json({ error: 'Not found' });
    if (run.status === 'completed') return res.status(400).json({ error: 'Already completed' });

    // Update consumption records
    if (consumptions && Array.isArray(consumptions)) {
      for (const c of consumptions) {
        const existing = await getQuery(
          `SELECT * FROM production_consumption WHERE production_run_id = ? AND raw_material_id = ?`,
          [req.params.id, c.raw_material_id]
        );
        if (existing) {
          const variance = c.actual_qty - existing.planned_qty;
          const variancePct = existing.planned_qty ? +((variance / existing.planned_qty) * 100).toFixed(2) : 0;
          await runQuery(
            `UPDATE production_consumption SET actual_qty = ?, variance_qty = ?, variance_pct = ?, reason = ?
             WHERE id = ?`,
            [c.actual_qty, variance, variancePct, c.reason || null, existing.id]
          );

          // Stock ledger OUT for raw material
          const rm = await getQuery(`SELECT current_stock, unit_id FROM raw_materials WHERE id = ?`, [c.raw_material_id]);
          const newBalance = (rm.current_stock || 0) - c.actual_qty;
          await runQuery(
            `UPDATE raw_materials SET current_stock = ? WHERE id = ?`,
            [newBalance, c.raw_material_id]
          );
          await runQuery(
            `INSERT INTO stock_ledger (transaction_date, material_type, material_id, movement_type, quantity, unit_id, reference_type, reference_id, batch_no, balance_after, created_by)
             VALUES (date('now'), 'raw', ?, 'out', ?, ?, 'production', ?, ?, ?, ?)`,
            [c.raw_material_id, c.actual_qty, rm.unit_id, req.params.id, run.batch_no, newBalance, req.session.userId]
          );
        }
      }
    }

    // Update finished goods stock
    const product = await getQuery(`SELECT current_stock, unit_id FROM products WHERE id = ?`, [run.product_id]);
    const newFinished = (product.current_stock || 0) + (actual_qty || 0);
    await runQuery(`UPDATE products SET current_stock = ? WHERE id = ?`, [newFinished, run.product_id]);

    await runQuery(
      `INSERT INTO stock_ledger (transaction_date, material_type, material_id, movement_type, quantity, unit_id, reference_type, reference_id, batch_no, balance_after, created_by)
       VALUES (date('now'), 'finished', ?, 'in', ?, ?, 'production', ?, ?, ?, ?)`,
      [run.product_id, actual_qty, product.unit_id, req.params.id, run.batch_no, newFinished, req.session.userId]
    );

    // Create stock batch for QR
    const expiry = new Date();
    expiry.setMonth(expiry.getMonth() + 3);
    await runQuery(
      `INSERT INTO stock_batches (batch_no, product_id, quantity, manufacturing_date, expiry_date, production_run_id, qr_code_data, status)
       VALUES (?, ?, ?, date('now'), ?, ?, ?, 'active')`,
      [run.batch_no, run.product_id, actual_qty, expiry.toISOString().slice(0, 10), req.params.id,
       `BATCH:${run.batch_no}|PRD:${run.product_id}|MFG:${new Date().toISOString().slice(0,10)}|EXP:${expiry.toISOString().slice(0,10)}`]
    );

    // Update production run
    await runQuery(
      `UPDATE production_runs SET actual_qty = ?, wastage_qty = ?, status = 'completed', notes = ?, completed_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [actual_qty, wastage_qty || 0, notes || run.notes, req.params.id]
    );

    res.json({ success: true, message: 'Production completed and stock updated' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// Smart Production Planner - suggest qty based on pending orders
router.get('/api/production/planner/:productId', requireLogin, async (req, res) => {
  try {
    const productId = req.params.productId;
    const product = await getQuery(`SELECT * FROM products WHERE id = ?`, [productId]);
    if (!product) return res.status(404).json({ error: 'Product not found' });

    // Pending order quantity
    const pending = await getQuery(
      `SELECT COALESCE(SUM(oi.quantity), 0) as pending_qty
       FROM order_items oi
       JOIN orders o ON oi.order_id = o.id
       WHERE oi.product_id = ? AND o.status IN ('pending', 'approved')`,
      [productId]
    );

    const available = product.current_stock || 0;
    const pendingQty = pending?.pending_qty || 0;
    const shortfall = Math.max(0, pendingQty - available);
    const suggested = Math.ceil(shortfall);

    res.json({
      product: product.name,
      current_stock: available,
      pending_orders: pendingQty,
      shortfall,
      suggested_production: suggested,
      recommendation: suggested > 0
        ? `Produce ${suggested} additional packets to fulfill pending orders.`
        : 'Stock is sufficient for current pending orders.'
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Variance report
router.get('/api/production/variance', requireLogin, async (req, res) => {
  try {
    const data = await allQuery(
      `SELECT pr.batch_no, pr.production_date, p.name as product,
              pr.planned_qty, pr.actual_qty, 
              ROUND(((pr.actual_qty - pr.planned_qty) / pr.planned_qty) * 100, 2) as yield_variance_pct,
              pc.variance_pct as material_variance, rm.name as material, pc.reason
       FROM production_runs pr
       JOIN products p ON pr.product_id = p.id
       LEFT JOIN production_consumption pc ON pr.id = pc.production_run_id AND ABS(pc.variance_pct) >= 1
       LEFT JOIN raw_materials rm ON pc.raw_material_id = rm.id
       WHERE pr.status = 'completed'
       ORDER BY pr.production_date DESC`
    );
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;

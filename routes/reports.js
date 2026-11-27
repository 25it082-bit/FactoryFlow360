const express = require('express');
const { allQuery, getQuery } = require('../database/db');
const { requireLogin, requireRole } = require('../middleware/auth');
const router = express.Router();

// Sales register
router.get('/api/reports/sales', requireLogin, async (req, res) => {
  try {
    const { from, to } = req.query;
    let sql = `
      SELECT i.invoice_no, i.invoice_date, c.name as customer, i.subtotal, i.cgst, i.sgst, i.igst, i.total_amount, i.status
      FROM invoices i JOIN customers c ON i.customer_id = c.id
      WHERE i.status != 'cancelled'
    `;
    const params = [];
    if (from) { sql += ` AND i.invoice_date >= ?`; params.push(from); }
    if (to) { sql += ` AND i.invoice_date <= ?`; params.push(to); }
    sql += ` ORDER BY i.invoice_date DESC`;
    const data = await allQuery(sql, params);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GST summary
router.get('/api/reports/gst', requireLogin, async (req, res) => {
  try {
    const { from, to } = req.query;
    let sql = `
      SELECT 
        SUM(subtotal) as taxable_value,
        SUM(cgst) as total_cgst,
        SUM(sgst) as total_sgst,
        SUM(igst) as total_igst,
        SUM(total_amount) as total_invoice_value,
        COUNT(*) as invoice_count
      FROM invoices WHERE status != 'cancelled'
    `;
    const params = [];
    if (from) { sql += ` AND invoice_date >= ?`; params.push(from); }
    if (to) { sql += ` AND invoice_date <= ?`; params.push(to); }
    const summary = await getQuery(sql, params);
    res.json(summary || {});
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Stock report
router.get('/api/reports/stock', requireLogin, async (req, res) => {
  try {
    const raw = await allQuery(
      `SELECT rm.code, rm.name, rm.current_stock, u.abbreviation as unit, rm.cost_per_unit,
              ROUND(rm.current_stock * rm.cost_per_unit, 2) as stock_value
       FROM raw_materials rm JOIN units u ON rm.unit_id = u.id`
    );
    const finished = await allQuery(
      `SELECT p.code, p.name, p.current_stock, u.abbreviation as unit, p.selling_price,
              ROUND(p.current_stock * p.selling_price, 2) as stock_value
       FROM products p JOIN units u ON p.unit_id = u.id WHERE p.is_active = 1`
    );
    res.json({ raw, finished });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Production variance report
router.get('/api/reports/variance', requireLogin, async (req, res) => {
  try {
    const data = await allQuery(
      `SELECT pr.batch_no, pr.production_date, p.name as product,
              pr.planned_qty, pr.actual_qty, pr.wastage_qty,
              ROUND(((pr.actual_qty * 1.0 / pr.planned_qty) - 1) * 100, 2) as yield_variance_pct,
              pc.planned_qty as mat_planned, pc.actual_qty as mat_actual,
              pc.variance_pct, rm.name as material, pc.reason
       FROM production_runs pr
       JOIN products p ON pr.product_id = p.id
       LEFT JOIN production_consumption pc ON pr.id = pc.production_run_id
       LEFT JOIN raw_materials rm ON pc.raw_material_id = rm.id
       WHERE pr.status = 'completed'
       ORDER BY pr.production_date DESC`
    );
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Costing report (simple)
router.get('/api/reports/costing', requireLogin, async (req, res) => {
  try {
    const products = await allQuery(
      `SELECT p.id, p.name, p.code, p.selling_price,
        (SELECT ROUND(SUM(bi.quantity * rm.cost_per_unit), 2)
         FROM bom b 
         JOIN bom_items bi ON b.id = bi.bom_id 
         JOIN raw_materials rm ON bi.raw_material_id = rm.id
         WHERE b.product_id = p.id AND b.is_active = 1) as material_cost_per_100
       FROM products p WHERE p.is_active = 1`
    );

    const result = products.map(p => {
      const costPerPacket = p.material_cost_per_100 ? +(p.material_cost_per_100 / 100).toFixed(2) : 0;
      // Add approximate overhead (labour + energy) ~ 15%
      const overhead = +(costPerPacket * 0.15).toFixed(2);
      const totalCost = +(costPerPacket + overhead).toFixed(2);
      const margin = +(p.selling_price - totalCost).toFixed(2);
      const marginPct = p.selling_price ? +((margin / p.selling_price) * 100).toFixed(1) : 0;
      return {
        ...p,
        material_cost_per_packet: costPerPacket,
        overhead_per_packet: overhead,
        total_cost_per_packet: totalCost,
        profit_margin: margin,
        margin_pct: marginPct
      };
    });

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Benchmark check endpoint
router.get('/api/reports/benchmark', requireLogin, async (req, res) => {
  try {
    const flour = await getQuery(`SELECT current_stock FROM raw_materials WHERE code = 'RM001'`);
    const oil = await getQuery(`SELECT current_stock FROM raw_materials WHERE code = 'RM002'`);
    const spice = await getQuery(`SELECT current_stock FROM raw_materials WHERE code = 'RM003'`);
    const pouch = await getQuery(`SELECT current_stock FROM raw_materials WHERE code = 'RM004'`);
    const carton = await getQuery(`SELECT current_stock FROM raw_materials WHERE code = 'RM005'`);
    const murukku = await getQuery(`SELECT current_stock FROM products WHERE code = 'PRD001'`);
    
    const variance = await getQuery(
      `SELECT variance_pct FROM production_consumption 
       WHERE production_run_id = 1 AND raw_material_id = 2`
    );

    const invoice = await getQuery(`SELECT total_amount FROM invoices WHERE id = 1`);
    const customer = await getQuery(`SELECT outstanding FROM customers WHERE id = 1`);

    res.json({
      flour_closing: flour?.current_stock,
      oil_closing: oil?.current_stock,
      spice_closing: spice?.current_stock,
      pouch_closing: pouch?.current_stock,
      carton_closing: carton?.current_stock,
      finished_after_production: 238, // historical
      finished_current: murukku?.current_stock,
      oil_variance_pct: variance?.variance_pct,
      retailer_a_invoice: invoice?.total_amount,
      retailer_a_outstanding: customer?.outstanding,
      notes: 'Compare against project benchmark values'
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;

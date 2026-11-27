const express = require('express');
const { allQuery, getQuery } = require('../database/db');
const { requireLogin } = require('../middleware/auth');
const router = express.Router();

router.get('/api/dashboard/stats', requireLogin, async (req, res) => {
  try {
    const role = req.session.role;

    // Common stats
    const todayOrders = await getQuery(
      `SELECT COUNT(*) as count, COALESCE(SUM(total_amount),0) as total 
       FROM orders WHERE order_date = date('now')`
    );

    const totalSales = await getQuery(
      `SELECT COALESCE(SUM(total_amount),0) as total FROM invoices WHERE status != 'cancelled'`
    );

    const pendingOrders = await getQuery(
      `SELECT COUNT(*) as count FROM orders WHERE status = 'pending'`
    );

    const lowStockRaw = await allQuery(
      `SELECT name, current_stock, min_stock, (SELECT abbreviation FROM units WHERE id = unit_id) as unit
       FROM raw_materials WHERE current_stock <= min_stock`
    );

    const lowStockFinished = await allQuery(
      `SELECT name, current_stock, min_stock FROM products WHERE current_stock <= min_stock AND is_active = 1`
    );

    const outstanding = await getQuery(
      `SELECT COALESCE(SUM(outstanding),0) as total FROM customers`
    );

    // Production variance alerts
    const recentVariance = await allQuery(
      `SELECT pr.batch_no, p.name as product, pc.variance_pct, rm.name as material, pc.reason
       FROM production_consumption pc
       JOIN production_runs pr ON pc.production_run_id = pr.id
       JOIN products p ON pr.product_id = p.id
       JOIN raw_materials rm ON pc.raw_material_id = rm.id
       WHERE ABS(pc.variance_pct) >= 3
       ORDER BY pr.production_date DESC LIMIT 5`
    );

    // Finished goods stock
    const finishedStock = await allQuery(
      `SELECT name, current_stock, code FROM products WHERE is_active = 1`
    );

    // Raw material stock
    const rawStock = await allQuery(
      `SELECT rm.name, rm.current_stock, u.abbreviation as unit, rm.min_stock
       FROM raw_materials rm JOIN units u ON rm.unit_id = u.id`
    );

    // Recent orders
    const recentOrders = await allQuery(
      `SELECT o.order_no, c.name as customer, o.order_date, o.total_amount, o.status
       FROM orders o JOIN customers c ON o.customer_id = c.id
       ORDER BY o.created_at DESC LIMIT 8`
    );

    // Product profitability rough (selling price vs simple cost)
    const products = await allQuery(
      `SELECT p.id, p.name, p.selling_price, p.current_stock,
        (SELECT SUM(bi.quantity * rm.cost_per_unit) 
         FROM bom b JOIN bom_items bi ON b.id = bi.bom_id 
         JOIN raw_materials rm ON bi.raw_material_id = rm.id
         WHERE b.product_id = p.id AND b.is_active = 1) as material_cost
       FROM products p WHERE p.is_active = 1`
    );

    res.json({
      role,
      todayOrders: todayOrders || { count: 0, total: 0 },
      totalSales: totalSales?.total || 0,
      pendingOrders: pendingOrders?.count || 0,
      outstanding: outstanding?.total || 0,
      lowStockRaw,
      lowStockFinished,
      recentVariance,
      finishedStock,
      rawStock,
      recentOrders,
      products
    });
  } catch (err) {
    console.error('Dashboard stats error:', err);
    res.status(500).json({ error: 'Failed to load dashboard data' });
  }
});

module.exports = router;

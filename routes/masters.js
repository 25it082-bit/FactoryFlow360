const express = require('express');
const { allQuery, getQuery, runQuery } = require('../database/db');
const { requireLogin, requireRole } = require('../middleware/auth');
const router = express.Router();

// Products
router.get('/api/products', requireLogin, async (req, res) => {
  try {
    const products = await allQuery(
      `SELECT p.*, u.abbreviation as unit FROM products p 
       JOIN units u ON p.unit_id = u.id WHERE p.is_active = 1 ORDER BY p.name`
    );
    res.json(products);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/api/products', requireRole('admin', 'owner'), async (req, res) => {
  try {
    const { code, name, description, unit_id, selling_price, hsn_code, gst_rate, min_stock } = req.body;
    const result = await runQuery(
      `INSERT INTO products (code, name, description, unit_id, selling_price, hsn_code, gst_rate, min_stock) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [code, name, description, unit_id, selling_price, hsn_code, gst_rate || 5, min_stock || 0]
    );
    res.json({ success: true, id: result.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Customers
router.get('/api/customers', requireLogin, async (req, res) => {
  try {
    const customers = await allQuery(`SELECT * FROM customers WHERE is_active = 1 ORDER BY name`);
    res.json(customers);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/api/customers', requireRole('admin', 'owner'), async (req, res) => {
  try {
    const { code, name, contact_person, phone, email, address, gstin, customer_type } = req.body;
    const result = await runQuery(
      `INSERT INTO customers (code, name, contact_person, phone, email, address, gstin, customer_type) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [code, name, contact_person, phone, email, address, gstin, customer_type || 'retailer']
    );
    res.json({ success: true, id: result.id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Raw materials
router.get('/api/raw-materials', requireLogin, async (req, res) => {
  try {
    const materials = await allQuery(
      `SELECT rm.*, u.abbreviation as unit FROM raw_materials rm 
       JOIN units u ON rm.unit_id = u.id ORDER BY rm.name`
    );
    res.json(materials);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Units
router.get('/api/units', requireLogin, async (req, res) => {
  try {
    const units = await allQuery(`SELECT * FROM units ORDER BY name`);
    res.json(units);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// BOM
router.get('/api/bom/:productId', requireLogin, async (req, res) => {
  try {
    const bom = await getQuery(
      `SELECT * FROM bom WHERE product_id = ? AND is_active = 1`,
      [req.params.productId]
    );
    if (!bom) return res.json({ bom: null, items: [] });

    const items = await allQuery(
      `SELECT bi.*, rm.name as material_name, rm.code as material_code, u.abbreviation as unit
       FROM bom_items bi 
       JOIN raw_materials rm ON bi.raw_material_id = rm.id
       JOIN units u ON bi.unit_id = u.id
       WHERE bi.bom_id = ?`,
      [bom.id]
    );
    res.json({ bom, items });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/api/bom', requireLogin, async (req, res) => {
  try {
    const boms = await allQuery(
      `SELECT b.*, p.name as product_name, p.code as product_code
       FROM bom b JOIN products p ON b.product_id = p.id WHERE b.is_active = 1`
    );
    res.json(boms);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Suppliers
router.get('/api/suppliers', requireLogin, async (req, res) => {
  try {
    const suppliers = await allQuery(`SELECT * FROM suppliers WHERE is_active = 1 ORDER BY name`);
    res.json(suppliers);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;

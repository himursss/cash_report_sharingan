'use strict';
const express = require('express');
const pool    = require('../db');
const router  = express.Router();

// GET каталог (активные)
router.get('/catalog', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM products WHERE active = 1 ORDER BY category, sort_order, name'
    );
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// GET каталог (все, для admin)
router.get('/catalog/all', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM products ORDER BY category, sort_order, name'
    );
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// POST добавить товар
router.post('/catalog', async (req, res) => {
  const { name, category, unit = '' } = req.body;
  if (!name || !category) return res.status(400).json({ error: 'name и category обязательны' });
  try {
    const { rows } = await pool.query(
      'INSERT INTO products (name, category, unit, active) VALUES ($1,$2,$3,1) RETURNING id',
      [name.trim(), category.trim(), unit.trim()]
    );
    res.json({ success: true, id: rows[0].id });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// PATCH обновить / скрыть товар
router.patch('/catalog/:id', async (req, res) => {
  const { name, category, unit, active } = req.body;
  const id = parseInt(req.params.id);
  const fields = [], vals = [];
  let i = 1;
  if (name     !== undefined) { fields.push(`name = $${i++}`);     vals.push(name.trim()); }
  if (category !== undefined) { fields.push(`category = $${i++}`); vals.push(category.trim()); }
  if (unit     !== undefined) { fields.push(`unit = $${i++}`);     vals.push(unit.trim()); }
  if (active   !== undefined) { fields.push(`active = $${i++}`);   vals.push(active ? 1 : 0); }
  if (!fields.length) return res.status(400).json({ error: 'нечего обновлять' });
  vals.push(id);
  try {
    await pool.query(`UPDATE products SET ${fields.join(', ')} WHERE id = $${i}`, vals);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// GET последний снимок остатков
router.get('/last-snapshot', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT ri.report_id, r.shift_date, r.operator_name
       FROM report_items ri
       JOIN reports r ON r.id = ri.report_id
       ORDER BY r.created_at DESC LIMIT 1`
    );
    if (!rows.length) return res.json({ snapshot: null });
    const { report_id, shift_date, operator_name } = rows[0];
    const { rows: items } = await pool.query(
      `SELECT ri.product_id, p.name, p.category, p.unit, ri.quantity
       FROM report_items ri JOIN products p ON p.id = ri.product_id
       WHERE ri.report_id = $1`, [report_id]
    );
    res.json({ snapshot: { reportId: report_id, shiftDate: shift_date, operatorName: operator_name, items } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// GET снимок конкретного отчёта
router.get('/snapshot/:reportId', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT ri.product_id, p.name, p.category, p.unit, ri.quantity
       FROM report_items ri JOIN products p ON p.id = ri.product_id
       WHERE ri.report_id = $1`, [parseInt(req.params.reportId)]
    );
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// POST сохранить снимок остатков
router.post('/save-snapshot', async (req, res) => {
  const { reportId, items = [] } = req.body;
  if (!reportId) return res.status(400).json({ error: 'reportId required' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM report_items WHERE report_id = $1', [reportId]);
    for (const it of items) {
      await client.query(
        'INSERT INTO report_items (report_id, product_id, quantity) VALUES ($1,$2,$3)',
        [reportId, parseInt(it.productId), parseInt(it.quantity) || 0]
      );
    }
    await client.query('COMMIT');
    res.json({ success: true });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: e.message });
  } finally {
    client.release();
  }
});

module.exports = router;

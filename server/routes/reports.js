'use strict';
const express = require('express');
const pool    = require('../db');
const router  = express.Router();

// ── GET all reports ──────────────────────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const { rows: reports } = await pool.query(
      `SELECT * FROM reports ORDER BY created_at DESC`
    );

    // Подтягиваем долги, возвраты, товары для каждого отчёта
    for (const r of reports) {
      const [debts, returns, items] = await Promise.all([
        pool.query('SELECT debtor_name, amount FROM debts WHERE report_id = $1', [r.id]),
        pool.query('SELECT description, amount FROM returns WHERE report_id = $1', [r.id]),
        pool.query(
          `SELECT ri.product_id, p.name, p.category, p.unit, ri.quantity
           FROM report_items ri JOIN products p ON p.id = ri.product_id
           WHERE ri.report_id = $1`, [r.id]
        )
      ]);
      r.debts   = debts.rows;
      r.returns = returns.rows;
      r.items   = items.rows;
    }

    res.json(reports);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── POST create report ───────────────────────────────────────────────────────
router.post('/', async (req, res) => {
  const {
    operatorId, operatorName,
    shiftType, shiftDate, shiftStart, shiftEnd,
    totalCash, qrPayment, cashPayment,
    debts = [], returns = [], items = []
  } = req.body;

  // ── ГЛАВНАЯ ФОРМУЛА ──────────────────────────────────────────────────────
  const sumDebts   = debts.reduce((s, d) => s + (parseInt(d.amount) || 0), 0);
  const sumReturns = returns.reduce((s, r) => s + (parseInt(r.amount) || 0), 0);
  const result     = totalCash - qrPayment - cashPayment - sumDebts - sumReturns;
  // ─────────────────────────────────────────────────────────────────────────

  const resultText = result === 0
    ? 'Ровно'
    : result < 0
      ? `Излишек ${Math.abs(result)} ₸`
      : `Недостача ${result} ₸`;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      `INSERT INTO reports
         (operator_id, operator_name, shift_type, shift_date, shift_start, shift_end,
          total_cash, qr_payment, cash_payment, result, result_text)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING id`,
      [operatorId, operatorName, shiftType, shiftDate,
       shiftStart || '08:00', shiftEnd || '20:00',
       totalCash, qrPayment, cashPayment, result, resultText]
    );
    const reportId = rows[0].id;

    for (const d of debts) {
      await client.query(
        'INSERT INTO debts (report_id, debtor_name, amount) VALUES ($1,$2,$3)',
        [reportId, d.debtorName, parseInt(d.amount) || 0]
      );
    }
    for (const r of returns) {
      await client.query(
        'INSERT INTO returns (report_id, description, amount) VALUES ($1,$2,$3)',
        [reportId, r.description, parseInt(r.amount) || 0]
      );
    }
    for (const it of items) {
      await client.query(
        'INSERT INTO report_items (report_id, product_id, quantity) VALUES ($1,$2,$3)',
        [reportId, parseInt(it.productId), parseInt(it.quantity) || 0]
      );
    }

    await client.query('COMMIT');
    res.json({ success: true, reportId, result, resultText });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: e.message });
  } finally {
    client.release();
  }
});

// ── DELETE report ────────────────────────────────────────────────────────────
router.delete('/:id', async (req, res) => {
  const id = parseInt(req.params.id);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM report_items WHERE report_id = $1', [id]);
    await client.query('DELETE FROM debts        WHERE report_id = $1', [id]);
    await client.query('DELETE FROM returns      WHERE report_id = $1', [id]);
    await client.query('DELETE FROM reports      WHERE id = $1',        [id]);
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

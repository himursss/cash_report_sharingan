'use strict';
const express = require('express');
const pool    = require('../db');
const router  = express.Router();

// GET all users
router.get('/', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, username, role, created_at FROM users ORDER BY role DESC, username'
    );
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// POST add user
router.post('/', async (req, res) => {
  const { username, role = 'operator' } = req.body;
  if (!username) return res.status(400).json({ error: 'Username required' });
  try {
    const { rows } = await pool.query(
      `INSERT INTO users (username, role, is_first_login)
       VALUES ($1, $2, 1) RETURNING id, username, role`,
      [username.toLowerCase(), role]
    );
    res.json({ success: true, user: rows[0] });
  } catch (e) {
    if (e.code === '23505') return res.status(400).json({ error: 'Пользователь уже существует' });
    res.status(500).json({ error: e.message });
  }
});

// DELETE user
router.delete('/:id', async (req, res) => {
  const id = parseInt(req.params.id);
  try {
    const { rows } = await pool.query('SELECT role FROM users WHERE id = $1', [id]);
    if (rows[0]?.role === 'admin')
      return res.status(403).json({ error: 'Нельзя удалить администратора' });
    await pool.query('DELETE FROM users WHERE id = $1', [id]);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;

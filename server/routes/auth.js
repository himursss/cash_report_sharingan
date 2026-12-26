'use strict';
const express = require('express');
const bcrypt  = require('bcrypt');
const { v4: uuidv4 } = require('uuid');
const pool    = require('../db');
const router  = express.Router();

// ── GET /api/auth/check ──────────────────────────────────────────────────────
router.get('/check', async (req, res) => {
  const token = req.cookies.remember_token;
  if (!token) return res.json({ authenticated: false });

  try {
    const { rows } = await pool.query(
      'SELECT id, username, role FROM users WHERE remember_token = $1',
      [token]
    );
    if (!rows.length) return res.json({ authenticated: false });
    res.json({ authenticated: true, user: rows[0] });
  } catch {
    res.json({ authenticated: false });
  }
});

// ── POST /api/auth/login ─────────────────────────────────────────────────────
router.post('/login', async (req, res) => {
  const { username, password, remember } = req.body;
  try {
    const { rows } = await pool.query(
      'SELECT * FROM users WHERE username = $1', [username]
    );
    if (!rows.length) return res.status(401).json({ error: 'Пользователь не найден' });

    const user = rows[0];

    // Первый вход — пароль ещё не установлен
    if (user.is_first_login === 1 && !user.password) {
      return res.json({
        firstLogin: true,
        userId:   user.id,
        username: user.username,
        role:     user.role
      });
    }

    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(401).json({ error: 'Неверный пароль' });

    let token = null;
    if (remember) {
      token = uuidv4();
      await pool.query('UPDATE users SET remember_token = $1 WHERE id = $2', [token, user.id]);
      res.cookie('remember_token', token, { maxAge: 30 * 24 * 60 * 60 * 1000, httpOnly: true });
    }

    res.json({ success: true, user: { id: user.id, username: user.username, role: user.role } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── POST /api/auth/set-password ──────────────────────────────────────────────
router.post('/set-password', async (req, res) => {
  const { userId, password, remember } = req.body;
  if (!password || password.length < 4)
    return res.status(400).json({ error: 'Минимум 4 символа' });

  try {
    const hash  = await bcrypt.hash(password, 10);
    const token = remember ? uuidv4() : null;

    await pool.query(
      'UPDATE users SET password = $1, is_first_login = 0, remember_token = $2 WHERE id = $3',
      [hash, token, userId]
    );

    if (token) {
      res.cookie('remember_token', token, { maxAge: 30 * 24 * 60 * 60 * 1000, httpOnly: true });
    }

    const { rows } = await pool.query(
      'SELECT id, username, role FROM users WHERE id = $1', [userId]
    );
    res.json({ success: true, user: rows[0] });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── POST /api/auth/logout ────────────────────────────────────────────────────
router.post('/logout', async (req, res) => {
  const token = req.cookies.remember_token;
  if (token) {
    await pool.query('UPDATE users SET remember_token = NULL WHERE remember_token = $1', [token]);
  }
  res.clearCookie('remember_token');
  res.json({ success: true });
});

module.exports = router;

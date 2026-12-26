'use strict';
require('dotenv').config();
const { Pool } = require('pg');

// ── Supabase / любой PostgreSQL ──────────────────────────────────────────────
// Локально: DATABASE_URL в .env файле
// На Render: переменная окружения DATABASE_URL ставится автоматически
// ─────────────────────────────────────────────────────────────────────────────

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production'
    ? { rejectUnauthorized: false }
    : false
});

pool.on('connect', () => {
  if (process.env.NODE_ENV !== 'production') {
    console.log('📦 Connected to PostgreSQL');
  }
});

pool.on('error', (err) => {
  console.error('PostgreSQL pool error:', err.message);
});

module.exports = pool;

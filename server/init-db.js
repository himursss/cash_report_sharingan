'use strict';
require('dotenv').config();
const { Pool } = require('pg');
const bcrypt   = require('bcrypt');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production'
    ? { rejectUnauthorized: false }
    : false
});

async function run() {
  const client = await pool.connect();
  try {
    console.log('Connected. Creating tables...');

    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id              SERIAL PRIMARY KEY,
        username        TEXT   UNIQUE NOT NULL,
        password        TEXT,
        role            TEXT   NOT NULL DEFAULT 'operator',
        is_first_login  INTEGER DEFAULT 1,
        remember_token  TEXT,
        created_at      TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS reports (
        id            SERIAL PRIMARY KEY,
        operator_id   INTEGER NOT NULL,
        operator_name TEXT    NOT NULL,
        shift_type    TEXT    NOT NULL,
        shift_date    TEXT    NOT NULL,
        shift_start   TEXT    NOT NULL DEFAULT '08:00',
        shift_end     TEXT    NOT NULL DEFAULT '20:00',
        total_cash    INTEGER NOT NULL DEFAULT 0,
        qr_payment    INTEGER NOT NULL DEFAULT 0,
        cash_payment  INTEGER NOT NULL DEFAULT 0,
        result        INTEGER NOT NULL DEFAULT 0,
        result_text   TEXT    NOT NULL DEFAULT '',
        created_at    TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS debts (
        id          SERIAL PRIMARY KEY,
        report_id   INTEGER NOT NULL REFERENCES reports(id),
        debtor_name TEXT    NOT NULL,
        amount      INTEGER NOT NULL
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS returns (
        id          SERIAL PRIMARY KEY,
        report_id   INTEGER NOT NULL REFERENCES reports(id),
        description TEXT    NOT NULL,
        amount      INTEGER NOT NULL
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS products (
        id         SERIAL PRIMARY KEY,
        name       TEXT    NOT NULL,
        category   TEXT    NOT NULL,
        unit       TEXT    NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        active     INTEGER NOT NULL DEFAULT 1
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS report_items (
        id         SERIAL PRIMARY KEY,
        report_id  INTEGER NOT NULL REFERENCES reports(id),
        product_id INTEGER NOT NULL REFERENCES products(id),
        quantity   INTEGER NOT NULL DEFAULT 0
      )
    `);

    console.log('Tables OK.');

    // ── Users ──────────────────────────────────────────────────────────────
    const users = [
      { username: 'sharingan', password: 'admin123', role: 'admin',    first: 0 },
      { username: 'gulnaz',    password: null,        role: 'operator', first: 1 },
      { username: 'anel',      password: null,        role: 'operator', first: 1 },
      { username: 'beka',      password: null,        role: 'operator', first: 1 },
    ];
    for (const u of users) {
      const hash = u.password ? await bcrypt.hash(u.password, 10) : null;
      await client.query(
        `INSERT INTO users (username, password, role, is_first_login)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (username) DO NOTHING`,
        [u.username, hash, u.role, u.first]
      );
    }
    console.log('Users OK.');

    // ── Products ───────────────────────────────────────────────────────────
    const { rows } = await client.query('SELECT COUNT(*) FROM products');
    if (parseInt(rows[0].count) > 0) {
      console.log(`Products already seeded (${rows[0].count}). Skipping.`);
    } else {
      const products = [
        { name: 'Gorilla Energy',    category: 'БАР',      unit: '0.25L',  sort: 1  },
        { name: 'Cola 1L',           category: 'БАР',      unit: '1L',     sort: 2  },
        { name: 'Сок Piko Апельсин', category: 'БАР',      unit: '',       sort: 3  },
        { name: 'fuse-tea Steko',    category: 'БАР',      unit: '0.5L',   sort: 4  },
        { name: 'Dizzi Steko',       category: 'БАР',      unit: '',       sort: 5  },
        { name: 'Maxito',            category: 'БАР',      unit: '',       sort: 6  },
        { name: 'Dizzi жб',          category: 'БАР',      unit: '',       sort: 7  },
        { name: 'Кока-кола жб',      category: 'БАР',      unit: '450мл',  sort: 8  },
        { name: 'Monsterr',          category: 'БАР',      unit: '',       sort: 9  },
        { name: 'cola 0.5L',         category: 'БАР',      unit: '0.5L',   sort: 10 },
        { name: 'fuse-tea газ',      category: 'БАР',      unit: '',       sort: 11 },
        { name: 'Fanta жб',          category: 'БАР',      unit: '',       sort: 12 },
        { name: 'Sprite газ',        category: 'БАР',      unit: '',       sort: 13 },
        { name: 'redbull',           category: 'БАР',      unit: '0.25ML', sort: 14 },
        { name: 'redbull',           category: 'БАР',      unit: '0.35ML', sort: 15 },
        { name: 'redbull',           category: 'БАР',      unit: '0.5ml',  sort: 16 },
        { name: 'Adrenalin',         category: 'БАР',      unit: '0.25ml', sort: 17 },
        { name: 'Adrenalin',         category: 'БАР',      unit: '0.5ml',  sort: 18 },
        { name: 'Barjomi',           category: 'БАР',      unit: '',       sort: 19 },
        { name: 'cola steklo',       category: 'БАР',      unit: '',       sort: 20 },
        { name: 'MAXI ЧАЙ',         category: 'БАР',      unit: '1.2L',   sort: 21 },
        { name: 'MAXI ЧАЙ',         category: 'БАР',      unit: '2L',     sort: 22 },
        { name: 'PAPA kurt',         category: 'БАР',      unit: '30г',    sort: 23 },
        { name: 'PAPA kurt',         category: 'БАР',      unit: '50г',    sort: 24 },
        { name: 'Snickers',          category: 'Шоколад',  unit: '',       sort: 1  },
        { name: 'Snickers Super',    category: 'Шоколад',  unit: '',       sort: 2  },
        { name: "M&M's",             category: 'Шоколад',  unit: '',       sort: 3  },
        { name: 'Mars',              category: 'Шоколад',  unit: '',       sort: 4  },
        { name: 'Хот-Дог',           category: 'Сэндвичи', unit: '',       sort: 1  },
        { name: 'Бургер',            category: 'Сэндвичи', unit: '',       sort: 2  },
        { name: 'Клаб',              category: 'Сэндвичи', unit: '',       sort: 3  },
        { name: 'Сэндвич',           category: 'Сэндвичи', unit: '',       sort: 4  },
      ];
      for (const p of products) {
        await client.query(
          `INSERT INTO products (name, category, unit, sort_order, active) VALUES ($1,$2,$3,$4,1)`,
          [p.name, p.category, p.unit, p.sort]
        );
      }
      console.log(`Products OK. ${products.length} items seeded.`);
    }

    console.log('\n✅ Database ready!');
    console.log('   sharingan → admin123 (admin)');
    console.log('   gulnaz / anel / beka → first login\n');

  } finally {
    client.release();
    await pool.end();
  }
}

run().catch(err => {
  console.error('Init failed:', err.message);
  process.exit(1);
});

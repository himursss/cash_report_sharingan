'use strict';
require('dotenv').config();

const express       = require('express');
const cors          = require('cors');
const cookieParser  = require('cookie-parser');
const path          = require('path');
const migrate       = require('./migrate');

const authRoutes    = require('./routes/auth');
const reportRoutes  = require('./routes/reports');
const userRoutes    = require('./routes/users');
const productRoutes = require('./routes/products');

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, '../client')));

app.use('/api/auth',     authRoutes);
app.use('/api/reports',  reportRoutes);
app.use('/api/users',    userRoutes);
app.use('/api/products', productRoutes);

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../client/index.html'));
});

// Запускаем миграции, потом стартуем сервер
migrate()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`🔥 Cash Report | Sharingan → http://localhost:${PORT}`);
    });
  })
  .catch(err => {
    console.error('Failed to start:', err.message);
    process.exit(1);
  });

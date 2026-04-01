require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const apiRoutes = require('./routes/api');
const authRoutes = require('./routes/auth');
const botRoutes = require('./routes/bot');

const PORT = Number(process.env.PORT) || 5000;
const CLIENT_ORIGIN_RAW = process.env.CLIENT_ORIGIN || 'http://localhost:5173,http://localhost:5174';
const corsOrigins = CLIENT_ORIGIN_RAW.split(',').map((s) => s.trim()).filter(Boolean);
const MONGODB_URI = process.env.MONGODB_URI;

const app = express();
app.use(
  cors({
    origin: corsOrigins.length === 1 ? corsOrigins[0] : corsOrigins,
    credentials: true,
  })
);
app.use(express.json());
app.use('/api', apiRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/bot', botRoutes);

async function start() {
  if (MONGODB_URI) {
    try {
      await mongoose.connect(MONGODB_URI);
      console.log('MongoDB connected');
    } catch (e) {
      console.warn('MongoDB connection failed — continuing without DB:', e.message);
    }
  } else {
    console.warn('MONGODB_URI not set — TradeLog routes will return 503');
  }

  app.listen(PORT, () => {
    console.log(`API http://localhost:${PORT}`);
  });
}

start();

const express = require('express');
const mongoose = require('mongoose');
const {
  fetchTicker,
  fetchBalance,
  createOrder,
  fetchOpenOrders,
  isBinanceTestnet,
} = require('../services/ccxtService');
const { runBreakoutBacktest } = require('../services/backtestService');
const TradeLog = require('../models/TradeLog');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.get('/health', (req, res) => {
  res.json({
    ok: true,
    service: 'algocrypto-api',
    binanceMode: isBinanceTestnet() ? 'testnet' : 'mainnet',
  });
});

/** Public market data — no API keys required */
router.get('/ticker', async (req, res) => {
  try {
    const exchangeId = req.query.exchange || 'binance';
    const symbol = req.query.symbol || 'BTC/USDT';
    const ticker = await fetchTicker(exchangeId, symbol);
    res.json({
      exchange: exchangeId,
      symbol: ticker.symbol,
      last: ticker.last,
      bid: ticker.bid,
      ask: ticker.ask,
      timestamp: ticker.timestamp,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/** Private — requires auth + BINANCE_API_KEY / BINANCE_SECRET in server .env */
router.get('/balance', requireAuth, async (req, res) => {
  try {
    const exchangeId = req.query.exchange || 'binance';
    const balance = await fetchBalance(exchangeId);
    res.json(balance);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/** Example: log a row to MongoDB when connected */
router.post('/trade-log', requireAuth, async (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: 'MongoDB not connected' });
  }
  try {
    const doc = await TradeLog.create(req.body);
    res.status(201).json(doc);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/trade-logs', requireAuth, async (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: 'MongoDB not connected' });
  }
  try {
    const logs = await TradeLog.find().sort({ createdAt: -1 }).limit(50).lean();
    res.json(logs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/** Testnet-only: place spot order (see ccxtService.createOrder) */
router.post('/order', requireAuth, async (req, res) => {
  try {
    const exchangeId = req.body.exchange || 'binance';
    const symbol = req.body.symbol || 'BTC/USDT';
    const order = await createOrder(
      exchangeId,
      symbol,
      req.body.type,
      req.body.side,
      req.body.amount,
      req.body.price,
      req.body.params || {}
    );
    res.json(order);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/** Testnet-only: list open orders (optional symbol) */
router.get('/open-orders', requireAuth, async (req, res) => {
  try {
    const exchangeId = req.query.exchange || 'binance';
    const symbol = req.query.symbol || undefined;
    const orders = await fetchOpenOrders(exchangeId, symbol);
    res.json(orders);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * Historical backtest — public mainnet OHLCV + simulated PnL (no keys, not live).
 */
router.post('/backtest', requireAuth, async (req, res) => {
  try {
    const out = await runBreakoutBacktest(req.body || {});
    res.json(out);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;

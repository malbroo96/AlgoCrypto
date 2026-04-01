const express = require('express');
const { requireAuth } = require('../middleware/auth');
const strategyRunner = require('../services/strategyRunner');

const router = express.Router();

router.post('/start', requireAuth, (req, res) => {
  try {
    const raw = Number(req.body.intervalMs);
    const intervalMs = Math.min(Math.max(Number.isFinite(raw) ? raw : 30_000, 5000), 3_600_000);
    strategyRunner.start({
      intervalMs,
      exchangeId: req.body.exchange || 'binance',
      symbol: req.body.symbol || 'BTC/USDT',
      strategyId: req.body.strategy || 'observe',
      strategyParams:
        req.body.strategyParams && typeof req.body.strategyParams === 'object'
          ? req.body.strategyParams
          : {},
    });
    res.json({ ok: true, status: strategyRunner.getStatus() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/stop', requireAuth, (req, res) => {
  strategyRunner.stop();
  res.json({ ok: true, status: strategyRunner.getStatus() });
});

router.get('/status', requireAuth, (req, res) => {
  res.json(strategyRunner.getStatus());
});

module.exports = router;

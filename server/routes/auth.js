const express = require('express');
const jwt = require('jsonwebtoken');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

router.post('/login', (req, res) => {
  const password = req.body?.password;
  const adminPassword = process.env.ADMIN_PASSWORD;
  const jwtSecret = process.env.JWT_SECRET;

  if (!adminPassword || !jwtSecret) {
    return res.status(503).json({
      error: 'Login disabled: set ADMIN_PASSWORD and JWT_SECRET in server .env',
    });
  }

  if (typeof password !== 'string' || password !== adminPassword) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  const token = jwt.sign({ sub: 'admin' }, jwtSecret, { expiresIn: '8h' });
  res.json({ token, expiresInSec: 8 * 60 * 60 });
});

router.get('/verify', requireAuth, (req, res) => {
  res.json({ ok: true, auth: req.auth });
});

module.exports = router;

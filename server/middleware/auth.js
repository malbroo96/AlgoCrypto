const jwt = require('jsonwebtoken');

/**
 * Accepts either:
 * - Bearer JWT from POST /api/auth/login
 * - Bearer API_TOKEN (same value as server env) for scripts / dev
 */
function requireAuth(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing Authorization: Bearer <token>' });
  }
  const token = auth.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: 'Empty token' });
  }

  const apiToken = process.env.API_TOKEN;
  if (apiToken && token === apiToken) {
    req.auth = { type: 'api_token' };
    return next();
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    return res.status(503).json({ error: 'JWT_SECRET not configured on server' });
  }

  try {
    const payload = jwt.verify(token, secret);
    req.auth = { type: 'jwt', payload };
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

module.exports = { requireAuth };

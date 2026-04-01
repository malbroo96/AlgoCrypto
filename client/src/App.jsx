import { useCallback, useEffect, useState } from 'react';
import './App.css';

const TOKEN_KEY = 'algocrypto_token';

function getStoredToken() {
  return sessionStorage.getItem(TOKEN_KEY) || '';
}

function authHeaders(token) {
  if (!token) return {};
  return { Authorization: `Bearer ${token}` };
}

export default function App() {
  const [health, setHealth] = useState(null);
  const [ticker, setTicker] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const [token, setToken] = useState(getStoredToken);
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [botStatus, setBotStatus] = useState(null);
  const [botError, setBotError] = useState(null);
  const [intervalMs, setIntervalMs] = useState(30000);
  const [strategy, setStrategy] = useState('observe');
  const [breakoutTimeframe, setBreakoutTimeframe] = useState('5m');
  const [breakoutLookback, setBreakoutLookback] = useState(20);

  const loadPublic = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const h = await fetch('/api/health').then((r) => r.json());
      setHealth(h);
      const tr = await fetch('/api/ticker?symbol=BTC/USDT&exchange=binance');
      if (!tr.ok) {
        const err = await tr.json().catch(() => ({}));
        throw new Error(err.error || tr.statusText);
      }
      const t = await tr.json();
      setTicker(t);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPublic();
  }, [loadPublic]);

  const login = async (e) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    try {
      const r = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || r.statusText);
      sessionStorage.setItem(TOKEN_KEY, data.token);
      setToken(data.token);
      setPassword('');
    } catch (e) {
      setLoginError(e.message);
    } finally {
      setLoggingIn(false);
    }
  };

  const logout = () => {
    sessionStorage.removeItem(TOKEN_KEY);
    setToken('');
    setBotStatus(null);
  };

  const fetchBotStatus = useCallback(async () => {
    if (!token) return;
    setBotError(null);
    try {
      const r = await fetch('/api/bot/status', { headers: authHeaders(token) });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || r.statusText);
      setBotStatus(data);
    } catch (e) {
      setBotError(e.message);
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    fetchBotStatus();
    const id = setInterval(fetchBotStatus, 5000);
    return () => clearInterval(id);
  }, [token, fetchBotStatus]);

  const startBot = async () => {
    if (!token) return;
    setBotError(null);
    try {
      const r = await fetch('/api/bot/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
        body: JSON.stringify({
          intervalMs,
          exchange: 'binance',
          symbol: 'BTC/USDT',
          strategy,
          strategyParams:
            strategy === 'breakout'
              ? { timeframe: breakoutTimeframe, lookback: breakoutLookback }
              : {},
        }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || r.statusText);
      setBotStatus(data.status);
    } catch (e) {
      setBotError(e.message);
    }
  };

  const stopBot = async () => {
    if (!token) return;
    setBotError(null);
    try {
      const r = await fetch('/api/bot/stop', {
        method: 'POST',
        headers: authHeaders(token),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || r.statusText);
      setBotStatus(data.status);
    } catch (e) {
      setBotError(e.message);
    }
  };

  return (
    <div className="app">
      <header className="header">
        <h1>AlgoCrypto</h1>
        <p className="tagline">MERN + CCXT — keys and JWT stay on the server</p>
      </header>

      <main className="main">
        {loading && <p className="muted">Loading…</p>}
        {error && <p className="error">{error}</p>}

        {health && (
          <section className="card">
            <h2>API</h2>
            <pre>{JSON.stringify(health, null, 2)}</pre>
          </section>
        )}

        {ticker && (
          <section className="card">
            <h2>BTC/USDT (Binance, public)</h2>
            <dl className="ticker">
              <dt>Last</dt>
              <dd>{ticker.last != null ? String(ticker.last) : '—'}</dd>
              <dt>Bid / Ask</dt>
              <dd>
                {ticker.bid} / {ticker.ask}
              </dd>
            </dl>
          </section>
        )}

        <section className="card">
          <h2>Auth</h2>
          <p className="hint">
            Protected routes need a JWT from <code>POST /api/auth/login</code> or a static{' '}
            <code>API_TOKEN</code> in server <code>.env</code> (Bearer).
          </p>
          {!token ? (
            <form className="form" onSubmit={login}>
              <label className="label">
                Admin password
                <input
                  type="password"
                  className="input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder="Set ADMIN_PASSWORD in server .env"
                />
              </label>
              <button type="submit" className="btn" disabled={loggingIn}>
                {loggingIn ? 'Signing in…' : 'Sign in'}
              </button>
              {loginError && <p className="error">{loginError}</p>}
            </form>
          ) : (
            <div className="row">
              <span className="ok">Signed in</span>
              <button type="button" className="btn secondary" onClick={logout}>
                Sign out
              </button>
            </div>
          )}
        </section>

        {token && (
          <section className="card">
            <h2>Strategy runner</h2>
            <p className="hint">
              <strong>observe</strong> — live ticker only. <strong>breakout</strong> — live OHLCV range +
              live last price each tick (no orders). Poll every {intervalMs / 1000}s.
            </p>
            <div className="row">
              <label className="label inline">
                Strategy
                <select
                  className="input select"
                  value={strategy}
                  onChange={(e) => setStrategy(e.target.value)}
                >
                  <option value="observe">observe</option>
                  <option value="breakout">breakout</option>
                </select>
              </label>
              <label className="label inline">
                Interval (ms)
                <input
                  type="number"
                  className="input narrow"
                  min={5000}
                  max={3600000}
                  step={1000}
                  value={intervalMs}
                  onChange={(e) => setIntervalMs(Number(e.target.value))}
                />
              </label>
              {strategy === 'breakout' && (
                <>
                  <label className="label inline">
                    Timeframe
                    <select
                      className="input select"
                      value={breakoutTimeframe}
                      onChange={(e) => setBreakoutTimeframe(e.target.value)}
                    >
                      <option value="1m">1m</option>
                      <option value="5m">5m</option>
                      <option value="15m">15m</option>
                      <option value="1h">1h</option>
                      <option value="4h">4h</option>
                    </select>
                  </label>
                  <label className="label inline">
                    Lookback bars
                    <input
                      type="number"
                      className="input narrow"
                      min={5}
                      max={500}
                      value={breakoutLookback}
                      onChange={(e) => setBreakoutLookback(Number(e.target.value))}
                    />
                  </label>
                </>
              )}
              <button type="button" className="btn" onClick={startBot}>
                Start
              </button>
              <button type="button" className="btn secondary" onClick={stopBot}>
                Stop
              </button>
              <button type="button" className="btn secondary" onClick={fetchBotStatus}>
                Refresh status
              </button>
            </div>
            {botError && <p className="error">{botError}</p>}
            {botStatus && (
              <pre className="status-pre">{JSON.stringify(botStatus, null, 2)}</pre>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

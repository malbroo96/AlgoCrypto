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
  /** 0 = off; e.g. 50 = only long breakouts when price > SMA(50) */
  const [breakoutTrendSma, setBreakoutTrendSma] = useState(0);
  /** 0 = off; e.g. 1.2 = bar volume ≥ 1.2× average volume in lookback window */
  const [breakoutMinVol, setBreakoutMinVol] = useState(0);

  const [balanceJson, setBalanceJson] = useState(null);
  const [balanceError, setBalanceError] = useState(null);
  const [orderSymbol, setOrderSymbol] = useState('BTC/USDT');
  const [orderType, setOrderType] = useState('market');
  const [orderSide, setOrderSide] = useState('buy');
  const [orderAmount, setOrderAmount] = useState('0.0001');
  const [orderPrice, setOrderPrice] = useState('');
  const [orderResult, setOrderResult] = useState(null);
  const [orderError, setOrderError] = useState(null);
  const [orderSubmitting, setOrderSubmitting] = useState(false);
  const [openOrders, setOpenOrders] = useState(null);
  const [openOrdersError, setOpenOrdersError] = useState(null);

  const [btSymbol, setBtSymbol] = useState('BTC/USDT');
  const [btTimeframe, setBtTimeframe] = useState('1h');
  const [btLimit, setBtLimit] = useState(500);
  const [btLookback, setBtLookback] = useState(20);
  const [btInitial, setBtInitial] = useState(10000);
  const [btFee, setBtFee] = useState(0.001);
  const [btRiskReward, setBtRiskReward] = useState(3);
  const [btTrendSma, setBtTrendSma] = useState(0);
  const [btMinVol, setBtMinVol] = useState(0);
  const [btResult, setBtResult] = useState(null);
  const [btError, setBtError] = useState(null);
  const [btLoading, setBtLoading] = useState(false);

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
              ? {
                  timeframe: breakoutTimeframe,
                  lookback: breakoutLookback,
                  trendSmaPeriod: Number(breakoutTrendSma),
                  minVolumeRatio: Number(breakoutMinVol),
                }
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

  const loadBalance = async () => {
    if (!token) return;
    setBalanceError(null);
    try {
      const r = await fetch('/api/balance?exchange=binance', { headers: authHeaders(token) });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || r.statusText);
      setBalanceJson(data);
    } catch (e) {
      setBalanceError(e.message);
      setBalanceJson(null);
    }
  };

  const loadOpenOrders = async () => {
    if (!token) return;
    setOpenOrdersError(null);
    try {
      const q = orderSymbol ? `?exchange=binance&symbol=${encodeURIComponent(orderSymbol)}` : '?exchange=binance';
      const r = await fetch(`/api/open-orders${q}`, { headers: authHeaders(token) });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || r.statusText);
      setOpenOrders(data);
    } catch (e) {
      setOpenOrdersError(e.message);
      setOpenOrders(null);
    }
  };

  const submitOrder = async (e) => {
    e.preventDefault();
    if (!token) return;
    setOrderError(null);
    setOrderResult(null);
    setOrderSubmitting(true);
    try {
      const body = {
        exchange: 'binance',
        symbol: orderSymbol,
        type: orderType,
        side: orderSide,
        amount: Number(orderAmount),
      };
      if (orderType === 'limit') {
        body.price = Number(orderPrice);
      }
      const r = await fetch('/api/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
        body: JSON.stringify(body),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || r.statusText);
      setOrderResult(data);
      loadOpenOrders();
      loadBalance();
    } catch (err) {
      setOrderError(err.message);
    } finally {
      setOrderSubmitting(false);
    }
  };

  const testnet = health?.binanceMode === 'testnet';

  const runBacktest = async (e) => {
    e.preventDefault();
    if (!token) return;
    setBtError(null);
    setBtResult(null);
    setBtLoading(true);
    try {
      const r = await fetch('/api/backtest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders(token) },
        body: JSON.stringify({
          exchange: 'binance',
          symbol: btSymbol,
          timeframe: btTimeframe,
          limit: Number(btLimit),
          lookback: Number(btLookback),
          initialQuote: Number(btInitial),
          fee: Number(btFee),
          riskRewardRatio: Number(btRiskReward),
          trendSmaPeriod: Number(btTrendSma),
          minVolumeRatio: Number(btMinVol),
        }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || r.statusText);
      setBtResult(data);
    } catch (err) {
      setBtError(err.message);
    } finally {
      setBtLoading(false);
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
              <strong>observe</strong> — live ticker only. <strong>breakout</strong> — Donchian range vs last;
              optional <strong>SMA trend</strong> and <strong>volume vs range avg</strong> filter long entries
              only. On Spot Testnet you can enable auto-orders on edges (below). Poll every {intervalMs / 1000}s.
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
                  <label className="label inline">
                    Trend SMA (0=off)
                    <input
                      type="number"
                      className="input narrow"
                      min={0}
                      max={500}
                      value={breakoutTrendSma}
                      onChange={(e) => setBreakoutTrendSma(Number(e.target.value))}
                    />
                  </label>
                  <label className="label inline">
                    Min vol ratio (0=off)
                    <input
                      type="number"
                      className="input narrow"
                      min={0}
                      max={10}
                      step={0.1}
                      value={breakoutMinVol}
                      onChange={(e) => setBreakoutMinVol(Number(e.target.value))}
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
            {strategy === 'breakout' && testnet && (
              <p className="hint">
                Auto-trade on edges: <code>BREAKOUT_AUTO_TRADE=true</code>,{' '}
                <code>AUTO_TRADE_QUOTE_USDT</code>, optional <code>BREAKOUT_RISK_REWARD=3</code> in{' '}
                <code>server/.env</code>, restart. Bullish → buy then OCO (stop at range low, TP = 1∶R risk∶reward);
                bearish → cancel opens, sell base.
              </p>
            )}
            {botError && <p className="error">{botError}</p>}
            {botStatus && (
              <pre className="status-pre">{JSON.stringify(botStatus, null, 2)}</pre>
            )}
          </section>
        )}

        {token && (
          <section className="card">
            <h2>Testnet paper trading (Spot)</h2>
            {!testnet && (
              <p className="hint">
                Order placement is <strong>disabled</strong> on mainnet. Set{' '}
                <code>BINANCE_USE_TESTNET=true</code> and testnet keys in <code>server/.env</code>, then
                restart the API.
              </p>
            )}
            {testnet && (
              <>
                <p className="hint">
                  Uses your <strong>Binance Spot Testnet</strong> balance only — fake funds. Mainnet orders are
                  blocked in this app.
                </p>
                <div className="row">
                  <button type="button" className="btn secondary" onClick={loadBalance}>
                    Refresh balance
                  </button>
                  <button type="button" className="btn secondary" onClick={loadOpenOrders}>
                    Refresh open orders
                  </button>
                </div>
                {balanceError && <p className="error">{balanceError}</p>}
                {balanceJson && (
                  <pre className="status-pre">{JSON.stringify(balanceJson, null, 2)}</pre>
                )}
                {openOrdersError && <p className="error">{openOrdersError}</p>}
                {openOrders && (
                  <pre className="status-pre">{JSON.stringify(openOrders, null, 2)}</pre>
                )}
                <form className="form order-form" onSubmit={submitOrder}>
                  <div className="row wrap">
                    <label className="label inline">
                      Symbol
                      <input
                        className="input"
                        value={orderSymbol}
                        onChange={(e) => setOrderSymbol(e.target.value)}
                        placeholder="BTC/USDT"
                      />
                    </label>
                    <label className="label inline">
                      Side
                      <select
                        className="input select"
                        value={orderSide}
                        onChange={(e) => setOrderSide(e.target.value)}
                      >
                        <option value="buy">buy</option>
                        <option value="sell">sell</option>
                      </select>
                    </label>
                    <label className="label inline">
                      Type
                      <select
                        className="input select"
                        value={orderType}
                        onChange={(e) => setOrderType(e.target.value)}
                      >
                        <option value="market">market</option>
                        <option value="limit">limit</option>
                      </select>
                    </label>
                    <label className="label inline">
                      Amount (base)
                      <input
                        className="input narrow"
                        value={orderAmount}
                        onChange={(e) => setOrderAmount(e.target.value)}
                      />
                    </label>
                    {orderType === 'limit' && (
                      <label className="label inline">
                        Price
                        <input
                          className="input narrow"
                          value={orderPrice}
                          onChange={(e) => setOrderPrice(e.target.value)}
                          placeholder="quote"
                        />
                      </label>
                    )}
                  </div>
                  <button type="submit" className="btn" disabled={orderSubmitting}>
                    {orderSubmitting ? 'Placing…' : 'Place order'}
                  </button>
                </form>
                {orderError && <p className="error">{orderError}</p>}
                {orderResult && (
                  <pre className="status-pre">{JSON.stringify(orderResult, null, 2)}</pre>
                )}
              </>
            )}
          </section>
        )}

        {token && (
          <section className="card">
            <h2>Backtest (breakout, historical)</h2>
            <p className="hint">
              Downloads public <strong>mainnet</strong> OHLCV (no exchange account), same breakout rules as live.
              Long entries use stop at the range low and take-profit at <strong>R:R × risk</strong> (default{' '}
              <strong>1:3</strong>). Optional <strong>SMA</strong> and <strong>volume ratio</strong> match the
              runner. Fees included. Not live trading.
            </p>
            <form className="form order-form" onSubmit={runBacktest}>
              <div className="row wrap">
                <label className="label inline">
                  Symbol
                  <input
                    className="input"
                    value={btSymbol}
                    onChange={(e) => setBtSymbol(e.target.value)}
                  />
                </label>
                <label className="label inline">
                  Timeframe
                  <select
                    className="input select"
                    value={btTimeframe}
                    onChange={(e) => setBtTimeframe(e.target.value)}
                  >
                    <option value="15m">15m</option>
                    <option value="1h">1h</option>
                    <option value="4h">4h</option>
                    <option value="1d">1d</option>
                  </select>
                </label>
                <label className="label inline">
                  Bars (max 2000)
                  <input
                    type="number"
                    className="input narrow"
                    min={50}
                    max={2000}
                    value={btLimit}
                    onChange={(e) => setBtLimit(Number(e.target.value))}
                  />
                </label>
                <label className="label inline">
                  Lookback
                  <input
                    type="number"
                    className="input narrow"
                    min={5}
                    max={200}
                    value={btLookback}
                    onChange={(e) => setBtLookback(Number(e.target.value))}
                  />
                </label>
                <label className="label inline">
                  Start (USDT)
                  <input
                    type="number"
                    className="input narrow"
                    value={btInitial}
                    onChange={(e) => setBtInitial(Number(e.target.value))}
                  />
                </label>
                <label className="label inline">
                  Fee (e.g. 0.001 = 0.1%)
                  <input
                    type="number"
                    step="0.0001"
                    className="input narrow"
                    value={btFee}
                    onChange={(e) => setBtFee(Number(e.target.value))}
                  />
                </label>
                <label className="label inline">
                  Risk:reward (TP multiple)
                  <input
                    type="number"
                    step="0.5"
                    min={0.5}
                    className="input narrow"
                    value={btRiskReward}
                    onChange={(e) => setBtRiskReward(Number(e.target.value))}
                  />
                </label>
                <label className="label inline">
                  Trend SMA (0=off)
                  <input
                    type="number"
                    className="input narrow"
                    min={0}
                    max={500}
                    value={btTrendSma}
                    onChange={(e) => setBtTrendSma(Number(e.target.value))}
                  />
                </label>
                <label className="label inline">
                  Min vol ratio (0=off)
                  <input
                    type="number"
                    className="input narrow"
                    min={0}
                    max={10}
                    step={0.1}
                    value={btMinVol}
                    onChange={(e) => setBtMinVol(Number(e.target.value))}
                  />
                </label>
              </div>
              <button type="submit" className="btn" disabled={btLoading}>
                {btLoading ? 'Running…' : 'Run backtest'}
              </button>
            </form>
            {btError && <p className="error">{btError}</p>}
            {btResult && (
              <>
                <p className="hint">
                  Return: <strong>{btResult.returnPct?.toFixed?.(2) ?? '—'}%</strong> · Final equity:{' '}
                  <strong>{btResult.finalEquity?.toFixed?.(2) ?? '—'}</strong> USDT · Trades:{' '}
                  <strong>{btResult.tradeCount ?? 0}</strong> · Max DD:{' '}
                  <strong>{btResult.maxDrawdownPct?.toFixed?.(2) ?? '—'}%</strong>
                </p>
                <pre className="status-pre">{JSON.stringify(btResult, null, 2)}</pre>
              </>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

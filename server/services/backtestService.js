const ccxt = require('ccxt');
const {
  closeSma,
  avgVolume,
  rawSignalFromClose,
  applyLongFilters,
} = require('../strategies/breakoutHelpers');

/**
 * Public mainnet OHLCV only — no API keys. Used for realistic historical candles.
 */
async function fetchCandlesPublic(exchangeId, symbol, timeframe, limit) {
  const ExchangeClass = ccxt[exchangeId];
  if (!ExchangeClass) {
    throw new Error(`Unknown exchange: ${exchangeId}`);
  }
  const exchange = new ExchangeClass({ enableRateLimit: true });
  await exchange.loadMarkets();
  const capped = Math.min(Math.max(Number(limit) || 500, 50), 2000);
  return exchange.fetchOHLCV(symbol, timeframe, undefined, capped);
}

/**
 * Same breakout definition as strategies/breakout.js: range from prior `lookback` completed bars, compare close.
 * Long-only: enter on bullish breakout at close. Stop = range low (1R). Take profit = entry + R:R × (entry − rangeLow).
 * Exits: stop-loss and take-profit using bar high/low (stop checked before target on each bar), optional signal exit
 * on bearish breakout at close, and end-of-series mark-to-market if still long.
 * Optional long-only filters: trendSmaPeriod (>0 → close > SMA), minVolumeRatio (>0 → vol >= ratio × avg vol in range).
 */
function simulateBreakout(ohlcv, lookback, initialQuote, feeRate, riskRewardRatio = 3, filterOpts = {}) {
  const lb = Math.min(Math.max(Number(lookback) || 20, 5), 200);
  const fee = Math.min(Math.max(Number(feeRate) || 0.001, 0), 0.05);
  const rr = Math.max(Number(riskRewardRatio) || 3, 0.01);
  const trendSmaPeriod = Math.min(500, Math.max(0, Math.floor(Number(filterOpts.trendSmaPeriod) || 0)));
  const minVolumeRatio = Math.min(10, Math.max(0, Number(filterOpts.minVolumeRatio) || 0));
  let quote = Number(initialQuote) || 10000;
  if (!Number.isFinite(quote) || quote <= 0) {
    throw new Error('initialQuote must be positive');
  }
  const initialEquity = quote;
  let btc = 0;
  /** @type {{ entry: number, sl: number, tp: number } | null} */
  let position = null;

  const trades = [];
  const equityCurve = [];

  function closeLong(ts, exitPrice, exitReason, signalLabel) {
    const gross = btc * exitPrice;
    const feeCost = gross * fee;
    const received = gross - feeCost;
    trades.push({
      time: ts,
      signal: signalLabel,
      action: 'sell',
      price: exitPrice,
      btcSold: btc,
      fee: feeCost,
      quoteReceived: received,
      exitReason,
      entry: position?.entry,
      sl: position?.sl,
      tp: position?.tp,
      riskReward: rr,
    });
    quote += received;
    btc = 0;
    position = null;
  }

  for (let i = lb; i < ohlcv.length; i += 1) {
    const window = ohlcv.slice(i - lb, i);
    const rangeHigh = Math.max(...window.map((c) => c[2]));
    const rangeLow = Math.min(...window.map((c) => c[3]));
    const high = ohlcv[i][2];
    const low = ohlcv[i][3];
    const close = ohlcv[i][4];
    const ts = ohlcv[i][0];

    let signal = rawSignalFromClose(close, rangeHigh, rangeLow);
    const sma = trendSmaPeriod > 0 ? closeSma(ohlcv, i, trendSmaPeriod) : null;
    const avgVol = avgVolume(window);
    const barVol = ohlcv[i][5] ?? 0;
    signal = applyLongFilters(signal, {
      close,
      sma,
      volume: barVol,
      avgVol,
      trendSmaPeriod,
      minVolumeRatio,
    }).signal;

    if (btc > 0 && position) {
      if (low <= position.sl) {
        closeLong(ts, position.sl, 'stop_loss', signal);
      } else if (high >= position.tp) {
        closeLong(ts, position.tp, 'take_profit', signal);
      } else if (signal === 'bearish_breakout') {
        closeLong(ts, close, 'bearish_signal', signal);
      }
    }

    if (btc === 0 && quote > 0 && signal === 'bullish_breakout') {
      const risk = close - rangeLow;
      if (risk > 0) {
        const sl = rangeLow;
        const tp = close + rr * risk;
        const feeCost = quote * fee;
        const spend = quote - feeCost;
        const btcBuy = spend / close;
        trades.push({
          time: ts,
          signal,
          action: 'buy',
          price: close,
          quoteSpent: spend,
          fee: feeCost,
          btc: btcBuy,
          sl,
          tp,
          riskPerUnit: risk,
          riskReward: rr,
        });
        btc += btcBuy;
        quote = 0;
        position = { entry: close, sl, tp };
      }
    }

    const mark = close;
    const equity = quote + btc * mark;
    equityCurve.push({ time: ts, equity, signal });
  }

  const last = ohlcv[ohlcv.length - 1];
  const lastClose = last[4];
  const lastTs = last[0];
  if (btc > 0 && position) {
    closeLong(lastTs, lastClose, 'eod', 'inside_range');
  }

  const finalEquity = quote + btc * lastClose;
  const returnPct = ((finalEquity - initialEquity) / initialEquity) * 100;

  let peak = initialEquity;
  let maxDrawdownPct = 0;
  for (const pt of equityCurve) {
    if (pt.equity > peak) peak = pt.equity;
    const dd = peak > 0 ? ((peak - pt.equity) / peak) * 100 : 0;
    if (dd > maxDrawdownPct) maxDrawdownPct = dd;
  }

  return {
    strategy: 'breakout',
    bars: ohlcv.length,
    lookback: lb,
    fee,
    riskRewardRatio: rr,
    initialEquity,
    finalEquity,
    returnPct,
    maxDrawdownPct,
    trades,
    tradeCount: trades.length,
    equityCurve,
    note:
      'OHLCV from public mainnet API; simulation only. Stops at range low; targets use R:R vs that risk (default 1:3). Optional SMA + volume filters apply to long entries only.',
    filters: {
      trendSmaPeriod: trendSmaPeriod || undefined,
      minVolumeRatio: minVolumeRatio || undefined,
    },
  };
}

async function runBreakoutBacktest(options) {
  const {
    exchange = 'binance',
    symbol = 'BTC/USDT',
    timeframe = '1h',
    limit = 500,
    lookback = 20,
    initialQuote = 10000,
    fee = 0.001,
    riskRewardRatio = 3,
    trendSmaPeriod = 0,
    minVolumeRatio = 0,
  } = options || {};

  const ohlcv = await fetchCandlesPublic(exchange, symbol, timeframe, limit);
  const minBars = Math.max(lookback + 2, (Number(trendSmaPeriod) || 0) + 2);
  if (!ohlcv || ohlcv.length < minBars) {
    throw new Error('Not enough candles for this lookback/limit/filters');
  }

  const result = simulateBreakout(ohlcv, lookback, initialQuote, fee, riskRewardRatio, {
    trendSmaPeriod,
    minVolumeRatio,
  });
  return {
    exchange,
    symbol,
    timeframe,
    limitRequested: limit,
    candlesUsed: ohlcv.length,
    ...result,
  };
}

module.exports = {
  fetchCandlesPublic,
  runBreakoutBacktest,
  simulateBreakout,
};

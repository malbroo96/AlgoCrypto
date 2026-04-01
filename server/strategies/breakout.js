const { createExchange } = require('../services/ccxtService');

/**
 * Range breakout vs rolling high/low of completed candles (Donchian-style).
 * Each tick: live REST calls — OHLCV for the range window + ticker for current price.
 * Does not place orders (signals only).
 */
async function run(ctx) {
  const { exchangeId, symbol, log, strategyParams = {} } = ctx;
  const timeframe = typeof strategyParams.timeframe === 'string' ? strategyParams.timeframe : '5m';
  const lookback = Math.min(Math.max(Number(strategyParams.lookback) || 20, 5), 500);

  const exchange = createExchange(exchangeId);
  await exchange.loadMarkets();

  const ohlcv = await exchange.fetchOHLCV(symbol, timeframe, undefined, lookback + 1);
  if (!ohlcv || ohlcv.length < lookback + 1) {
    throw new Error(`Need at least ${lookback + 1} candles; got ${ohlcv ? ohlcv.length : 0}`);
  }

  const window = ohlcv.slice(-(lookback + 1), -1);
  const rangeHigh = Math.max(...window.map((c) => c[2]));
  const rangeLow = Math.min(...window.map((c) => c[3]));

  const ticker = await exchange.fetchTicker(symbol);
  const last = ticker.last;

  let signal = 'inside_range';
  if (last > rangeHigh) signal = 'bullish_breakout';
  else if (last < rangeLow) signal = 'bearish_breakout';

  log(
    `[breakout] ${symbol} ${timeframe} range ${rangeLow.toFixed(2)}–${rangeHigh.toFixed(2)} live=${last} → ${signal}`
  );

  return {
    signal,
    last,
    rangeHigh,
    rangeLow,
    timeframe,
    lookback,
    barsInRange: window.length,
    note: 'Live price from fetchTicker; range from fetchOHLCV (same tick)',
  };
}

module.exports = { run };

const { createExchange } = require('../services/ccxtService');
const {
  closeSma,
  avgVolume,
  rawSignalFromClose,
  applyLongFilters,
  parseBreakoutFilters,
} = require('./breakoutHelpers');

/**
 * Range breakout vs rolling high/low of completed candles (Donchian-style).
 * Optional: long entries only above SMA(trendSmaPeriod); optional min volume vs range avg.
 * Each tick: OHLCV for range + SMA + ticker last.
 */
async function run(ctx) {
  const { exchangeId, symbol, log, strategyParams = {} } = ctx;
  const timeframe = typeof strategyParams.timeframe === 'string' ? strategyParams.timeframe : '5m';
  const lookback = Math.min(Math.max(Number(strategyParams.lookback) || 20, 5), 500);
  const { trendSmaPeriod, minVolumeRatio } = parseBreakoutFilters(strategyParams);

  const needBars = Math.max(lookback + 1, trendSmaPeriod > 0 ? trendSmaPeriod : 0, 2) + 2;

  const exchange = createExchange(exchangeId);
  await exchange.loadMarkets();

  const ohlcv = await exchange.fetchOHLCV(symbol, timeframe, undefined, needBars);
  if (!ohlcv || ohlcv.length < lookback + 1) {
    throw new Error(`Need at least ${lookback + 1} candles; got ${ohlcv ? ohlcv.length : 0}`);
  }

  const window = ohlcv.slice(-(lookback + 1), -1);
  const rangeHigh = Math.max(...window.map((c) => c[2]));
  const rangeLow = Math.min(...window.map((c) => c[3]));
  const avgVol = avgVolume(window);

  const idx = ohlcv.length - 1;
  const barVol = ohlcv[idx][5] ?? 0;
  const sma = trendSmaPeriod > 0 ? closeSma(ohlcv, idx, trendSmaPeriod) : null;

  const ticker = await exchange.fetchTicker(symbol);
  const last = ticker.last;

  let signal = rawSignalFromClose(last, rangeHigh, rangeLow);
  const before = signal;
  const applied = applyLongFilters(signal, {
    close: last,
    sma,
    volume: barVol,
    avgVol,
    trendSmaPeriod,
    minVolumeRatio,
  });
  signal = applied.signal;

  if (before === 'bullish_breakout' && applied.filtered) {
    log(
      `[breakout] long filtered (${applied.reasons.join(', ')}) — raw breakout, SMA=${sma != null ? sma.toFixed(4) : 'off'} vol=${barVol.toFixed(0)} avgVol=${avgVol.toFixed(0)}`
    );
  }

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
    trendSmaPeriod: trendSmaPeriod || undefined,
    minVolumeRatio: minVolumeRatio || undefined,
    sma: sma ?? undefined,
    avgVolumeWindow: avgVol,
    barVolume: barVol,
    note: 'Live last vs range; optional SMA + volume filters on long entries only.',
  };
}

module.exports = { run };

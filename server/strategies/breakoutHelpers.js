/**
 * Pure helpers for Donchian breakout + optional SMA trend and volume filters.
 * Used by strategies/breakout.js and services/backtestService.js.
 */

/** SMA of close over `period` bars ending at endIdx (inclusive). */
function closeSma(ohlcv, endIdx, period) {
  const p = Math.floor(Number(period) || 0);
  if (p <= 0 || endIdx < p - 1 || !ohlcv || endIdx >= ohlcv.length) {
    return null;
  }
  let sum = 0;
  for (let j = endIdx - p + 1; j <= endIdx; j += 1) {
    sum += ohlcv[j][4];
  }
  return sum / p;
}

function avgVolume(bars) {
  if (!bars || !bars.length) return 0;
  let sum = 0;
  for (let i = 0; i < bars.length; i += 1) {
    sum += bars[i][5] ?? 0;
  }
  return sum / bars.length;
}

/**
 * Raw Donchian signal from one close vs prior completed window (highs/lows).
 */
function rawSignalFromClose(close, rangeHigh, rangeLow) {
  if (close > rangeHigh) return 'bullish_breakout';
  if (close < rangeLow) return 'bearish_breakout';
  return 'inside_range';
}

/**
 * Apply long-side filters: does not remove bearish_breakout (for exits).
 * @param {string} signal - raw signal
 * @param {object} opts
 * @param {number} opts.close - bar close (backtest) or last price (live)
 * @param {number|null} opts.sma - SMA value or null if disabled
 * @param {number} opts.volume - bar volume
 * @param {number} opts.avgVol - average volume of lookback window
 */
function applyLongFilters(signal, opts) {
  const { close, sma, volume, avgVol, trendSmaPeriod, minVolumeRatio } = opts;
  if (signal !== 'bullish_breakout') {
    return { signal, filtered: false, reasons: [] };
  }
  const reasons = [];
  let s = signal;
  let filtered = false;

  const tp = Math.floor(Number(trendSmaPeriod) || 0);
  if (tp > 0 && (sma == null || close <= sma)) {
    s = 'inside_range';
    filtered = true;
    reasons.push(sma == null ? 'sma_unavailable' : 'below_sma');
  }

  const vr = Number(minVolumeRatio);
  if (vr > 0 && avgVol > 0) {
    const vol = Number(volume) || 0;
    if (vol < vr * avgVol) {
      s = 'inside_range';
      filtered = true;
      reasons.push('volume');
    }
  }

  return { signal: s, filtered, reasons };
}

function parseBreakoutFilters(strategyParams = {}) {
  const trendSmaPeriod = Math.min(
    500,
    Math.max(0, Math.floor(Number(strategyParams.trendSmaPeriod) || 0))
  );
  const minVolumeRatio = Math.min(
    10,
    Math.max(0, Number(strategyParams.minVolumeRatio) || 0)
  );
  return { trendSmaPeriod, minVolumeRatio };
}

module.exports = {
  closeSma,
  avgVolume,
  rawSignalFromClose,
  applyLongFilters,
  parseBreakoutFilters,
};

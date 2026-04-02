const {
  isBinanceTestnet,
  createMarketBuyWithQuote,
  createMarketSellAllBase,
  createLongBracketOcoSell,
  cancelAllOrders,
} = require('./ccxtService');

function getRiskReward() {
  const v = Number(process.env.BREAKOUT_RISK_REWARD || 3);
  return Number.isFinite(v) && v > 0 ? v : 3;
}

/**
 * When BREAKOUT_AUTO_TRADE=true and BINANCE_USE_TESTNET=true:
 * - On transition into bullish_breakout → market buy with AUTO_TRADE_QUOTE_USDT, then Spot OCO:
 *   stop at range low (1R), take-profit at entry + R:R×(entry − rangeLow) (default 1:3).
 * - On transition into bearish_breakout → cancel open orders, market sell all base.
 */
async function maybeAutoTradeBreakout({ exchangeId, symbol, result, prevSignal, log }) {
  const enabled = process.env.BREAKOUT_AUTO_TRADE === 'true' || process.env.BREAKOUT_AUTO_TRADE === '1';
  if (!enabled) {
    return;
  }
  if (!isBinanceTestnet()) {
    log('[auto-trade] skipped: set BINANCE_USE_TESTNET=true');
    return;
  }

  const signal = result?.signal;
  if (!signal) {
    return;
  }

  const quote = Number(process.env.AUTO_TRADE_QUOTE_USDT || 20);
  if (!Number.isFinite(quote) || quote <= 0) {
    log('[auto-trade] invalid AUTO_TRADE_QUOTE_USDT');
    return;
  }

  const rr = getRiskReward();
  const rangeLow = Number(result?.rangeLow);

  try {
    const hasPrev = prevSignal !== undefined && prevSignal !== null;
    if (
      hasPrev &&
      signal === 'bullish_breakout' &&
      prevSignal !== 'bullish_breakout'
    ) {
      const buy = await createMarketBuyWithQuote(exchangeId, symbol, quote);
      const entry =
        Number(buy.average) ||
        Number(buy.price) ||
        Number(result?.last) ||
        NaN;
      let filled = Number(buy.filled) || 0;
      if (!filled || filled <= 0) {
        const cost = Number(buy.cost);
        const avg = Number(buy.average) || entry;
        if (cost > 0 && avg > 0) {
          filled = cost / avg;
        }
      }
      if (!filled || filled <= 0) {
        filled = Number(buy.amount) || 0;
      }
      log(`[auto-trade] BUY ~${quote} USDT quote → id=${buy.id ?? 'ok'} avg=${entry} filled=${filled}`);

      if (!Number.isFinite(rangeLow) || !Number.isFinite(entry) || filled <= 0) {
        log('[auto-trade] skip bracket: missing rangeLow, entry, or fill');
        return;
      }
      const risk = entry - rangeLow;
      if (risk <= 0) {
        log('[auto-trade] skip bracket: risk <= 0 (entry must be above range low)');
        return;
      }
      const takeProfit = entry + rr * risk;
      try {
        const oco = await createLongBracketOcoSell(exchangeId, symbol, filled, rangeLow, takeProfit);
        const id = oco.orderListId ?? oco?.info?.orderListId;
        log(`[auto-trade] OCO SELL bracket 1:${rr} SL≈${rangeLow} TP≈${takeProfit} → orderListId=${id ?? 'ok'}`);
      } catch (e) {
        log(`[auto-trade] OCO failed: ${e.message}`);
      }
    } else if (
      hasPrev &&
      signal === 'bearish_breakout' &&
      prevSignal !== 'bearish_breakout'
    ) {
      try {
        await cancelAllOrders(exchangeId, symbol);
      } catch (e) {
        log(`[auto-trade] cancel open orders: ${e.message}`);
      }
      const order = await createMarketSellAllBase(exchangeId, symbol);
      log(`[auto-trade] SELL all base → id=${order.id ?? 'ok'}`);
    }
  } catch (e) {
    log(`[auto-trade] ${e.message}`);
  }
}

module.exports = { maybeAutoTradeBreakout, getRiskReward };

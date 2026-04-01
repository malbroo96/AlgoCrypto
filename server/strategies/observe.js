const { fetchTicker } = require('../services/ccxtService');

/**
 * Read-only strategy: fetches ticker on each tick. No orders.
 * @param {{ exchangeId: string, symbol: string, log: function }} ctx
 */
async function run(ctx) {
  const { exchangeId, symbol, log } = ctx;
  const ticker = await fetchTicker(exchangeId, symbol);
  const line = `[observe] ${exchangeId} ${symbol} last=${ticker.last}`;
  log(line);
  return { last: ticker.last, bid: ticker.bid, ask: ticker.ask };
}

module.exports = { run };

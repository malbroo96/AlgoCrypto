const ccxt = require('ccxt');

function isBinanceTestnet() {
  const v = process.env.BINANCE_USE_TESTNET;
  return v === 'true' || v === '1';
}

function getBinanceCredentials() {
  if (isBinanceTestnet()) {
    return {
      apiKey: process.env.BINANCE_TESTNET_API_KEY || '',
      secret: process.env.BINANCE_TESTNET_SECRET || '',
    };
  }
  return {
    apiKey: process.env.BINANCE_API_KEY || '',
    secret: process.env.BINANCE_SECRET || '',
  };
}

function createExchange(id = 'binance', options = {}) {
  const ExchangeClass = ccxt[id];
  if (!ExchangeClass) {
    throw new Error(`Unknown exchange: ${id}`);
  }
  const config = { enableRateLimit: true, ...options };

  if (id === 'binance') {
    const { apiKey, secret } = getBinanceCredentials();
    if (apiKey && secret) {
      config.apiKey = apiKey;
      config.secret = secret;
    }
    const exchange = new ExchangeClass(config);
    if (isBinanceTestnet()) {
      exchange.setSandboxMode(true);
    }
    return exchange;
  }

  return new ExchangeClass(config);
}

async function fetchTicker(exchangeId, symbol) {
  const exchange = createExchange(exchangeId);
  await exchange.loadMarkets();
  return exchange.fetchTicker(symbol);
}

async function fetchBalance(exchangeId) {
  const exchange = createExchange(exchangeId);
  if (!exchange.apiKey) {
    const msg = isBinanceTestnet()
      ? 'Set BINANCE_TESTNET_API_KEY and BINANCE_TESTNET_SECRET for balance (testnet)'
      : 'BINANCE_API_KEY and BINANCE_SECRET must be set for balance';
    throw new Error(msg);
  }
  await exchange.loadMarkets();
  return exchange.fetchBalance();
}

/**
 * Spot orders on Binance — only when BINANCE_USE_TESTNET=true (paper / testnet).
 * Mainnet order placement is disabled in this app for safety.
 */
async function createOrder(exchangeId, symbol, type, side, amount, price, params = {}) {
  if (!isBinanceTestnet()) {
    throw new Error(
      'Order placement is disabled on mainnet. Set BINANCE_USE_TESTNET=true in server .env to use Spot Testnet.'
    );
  }
  const exchange = createExchange(exchangeId);
  if (!exchange.apiKey) {
    throw new Error('Testnet API keys required (BINANCE_TESTNET_API_KEY / BINANCE_TESTNET_SECRET)');
  }
  await exchange.loadMarkets();

  const t = String(type || '').toLowerCase();
  const s = String(side || '').toLowerCase();
  const amt = Number(amount);

  if (!['market', 'limit'].includes(t)) {
    throw new Error('type must be market or limit');
  }
  if (!['buy', 'sell'].includes(s)) {
    throw new Error('side must be buy or sell');
  }
  if (!Number.isFinite(amt) || amt <= 0) {
    throw new Error('amount must be a positive number');
  }

  if (t === 'market') {
    return exchange.createOrder(symbol, 'market', s, amt, undefined, params);
  }
  const p = Number(price);
  if (!Number.isFinite(p) || p <= 0) {
    throw new Error('limit orders require a positive price');
  }
  return exchange.createOrder(symbol, 'limit', s, amt, p, params);
}

async function fetchOpenOrders(exchangeId, symbol) {
  if (!isBinanceTestnet()) {
    throw new Error('Open orders list is only available in testnet mode');
  }
  const exchange = createExchange(exchangeId);
  if (!exchange.apiKey) {
    throw new Error('Testnet API keys required');
  }
  await exchange.loadMarkets();
  return exchange.fetchOpenOrders(symbol);
}

/** Spot market buy using quote amount (USDT) — testnet only */
async function createMarketBuyWithQuote(exchangeId, symbol, quoteUsdt) {
  if (!isBinanceTestnet()) {
    throw new Error('Testnet only');
  }
  const exchange = createExchange(exchangeId);
  if (!exchange.apiKey) {
    throw new Error('Testnet API keys required');
  }
  await exchange.loadMarkets();
  const cost = Number(quoteUsdt);
  if (!Number.isFinite(cost) || cost <= 0) {
    throw new Error('quoteUsdt must be positive');
  }
  return exchange.createMarketBuyOrderWithCost(symbol, cost);
}

/** Sell full free base balance — testnet only */
async function createMarketSellAllBase(exchangeId, symbol) {
  if (!isBinanceTestnet()) {
    throw new Error('Testnet only');
  }
  const exchange = createExchange(exchangeId);
  if (!exchange.apiKey) {
    throw new Error('Testnet API keys required');
  }
  await exchange.loadMarkets();
  const market = exchange.market(symbol);
  const base = market.base;
  const bal = await exchange.fetchBalance();
  const free = bal.free[base];
  if (free === undefined || free <= 0) {
    throw new Error(`No ${base} balance to sell`);
  }
  const amount = exchange.amountToPrecision(symbol, free);
  return exchange.createOrder(symbol, 'market', 'sell', amount);
}

/**
 * Cancel all open spot orders for a symbol (including OCO legs). Testnet only.
 */
async function cancelAllOrders(exchangeId, symbol) {
  if (!isBinanceTestnet()) {
    throw new Error('Testnet only');
  }
  const exchange = createExchange(exchangeId);
  if (!exchange.apiKey) {
    throw new Error('Testnet API keys required');
  }
  await exchange.loadMarkets();
  return exchange.cancelAllOrders(symbol);
}

/**
 * Spot OCO after a long: LIMIT_MAKER take-profit above market, STOP_LOSS_LIMIT below — testnet only.
 * Binance requires: TP limit price > last > stop trigger (SELL OCO).
 */
async function createLongBracketOcoSell(exchangeId, symbol, baseAmount, stopLossPrice, takeProfitPrice) {
  if (!isBinanceTestnet()) {
    throw new Error('Testnet only');
  }
  const exchange = createExchange(exchangeId);
  if (!exchange.apiKey) {
    throw new Error('Testnet API keys required');
  }
  await exchange.loadMarkets();
  const market = exchange.market(symbol);
  const ticker = await exchange.fetchTicker(symbol);
  const last = ticker.last;
  if (last === undefined) {
    throw new Error('No last price for bracket');
  }
  const tp = Number(takeProfitPrice);
  const sl = Number(stopLossPrice);
  if (!Number.isFinite(tp) || !Number.isFinite(sl) || tp <= last || last <= sl) {
    throw new Error(
      `Bracket prices invalid for SELL OCO (need TP > last > SL): tp=${tp} last=${last} sl=${sl}`
    );
  }
  const qty = exchange.amountToPrecision(symbol, baseAmount);
  const abovePrice = exchange.priceToPrecision(symbol, tp);
  const belowStop = exchange.priceToPrecision(symbol, sl);
  const belowLimit = exchange.priceToPrecision(symbol, sl);

  const request = {
    symbol: market.id,
    side: 'SELL',
    quantity: qty,
    aboveType: 'LIMIT_MAKER',
    abovePrice,
    belowType: 'STOP_LOSS_LIMIT',
    belowStopPrice: belowStop,
    belowPrice: belowLimit,
    belowTimeInForce: 'GTC',
  };
  return exchange.privatePostOrderListOco(request);
}

module.exports = {
  createExchange,
  fetchTicker,
  fetchBalance,
  createOrder,
  fetchOpenOrders,
  createMarketBuyWithQuote,
  createMarketSellAllBase,
  cancelAllOrders,
  createLongBracketOcoSell,
  isBinanceTestnet,
};

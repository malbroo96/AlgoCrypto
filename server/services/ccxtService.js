const ccxt = require('ccxt');

function createExchange(id = 'binance', options = {}) {
  const ExchangeClass = ccxt[id];
  if (!ExchangeClass) {
    throw new Error(`Unknown exchange: ${id}`);
  }
  const apiKey = process.env.BINANCE_API_KEY;
  const secret = process.env.BINANCE_SECRET;
  const config = { ...options };
  if (id === 'binance' && apiKey && secret) {
    config.apiKey = apiKey;
    config.secret = secret;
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
    throw new Error('BINANCE_API_KEY and BINANCE_SECRET must be set for balance');
  }
  await exchange.loadMarkets();
  return exchange.fetchBalance();
}

module.exports = {
  createExchange,
  fetchTicker,
  fetchBalance,
};

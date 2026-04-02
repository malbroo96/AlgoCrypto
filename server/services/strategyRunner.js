const strategies = {
  observe: require('../strategies/observe'),
  breakout: require('../strategies/breakout'),
};

const allowedStrategies = new Set(Object.keys(strategies));

class StrategyRunner {
  constructor() {
    this.timer = null;
    this.state = {
      running: false,
      intervalMs: null,
      exchangeId: null,
      symbol: null,
      strategyId: null,
      strategyParams: {},
      startedAt: null,
      lastTickAt: null,
      lastError: null,
      lastResult: null,
      ticks: 0,
      prevBreakoutSignal: undefined,
    };
    this.logs = [];
    this.maxLogs = 200;
  }

  log(message) {
    const line = `${new Date().toISOString()} ${message}`;
    console.log(line);
    this.logs.push(line);
    if (this.logs.length > this.maxLogs) {
      this.logs.splice(0, this.logs.length - this.maxLogs);
    }
  }

  loadStrategy(strategyId) {
    const mod = strategies[strategyId];
    if (!mod) {
      throw new Error(`Unknown strategy: ${strategyId}. Allowed: ${[...allowedStrategies].join(', ')}`);
    }
    return mod;
  }

  async tick() {
    const { exchangeId, symbol, strategyId } = this.state;
    try {
      const strategy = this.loadStrategy(strategyId);
      const result = await strategy.run({
        exchangeId,
        symbol,
        strategyParams: this.state.strategyParams || {},
        log: (msg) => this.log(msg),
      });
      this.state.lastTickAt = Date.now();
      this.state.lastError = null;
      this.state.lastResult = result;
      this.state.ticks += 1;

      if (strategyId === 'breakout' && result) {
        const { maybeAutoTradeBreakout } = require('./breakoutAutoTrade');
        await maybeAutoTradeBreakout({
          exchangeId,
          symbol,
          result,
          prevSignal: this.state.prevBreakoutSignal,
          log: (msg) => this.log(msg),
        });
        this.state.prevBreakoutSignal = result.signal;
      }
    } catch (err) {
      this.state.lastError = err.message;
      this.log(`tick error: ${err.message}`);
    }
  }

  start(config) {
    const {
      intervalMs = 30_000,
      exchangeId = 'binance',
      symbol = 'BTC/USDT',
      strategyId = 'observe',
      strategyParams = {},
    } = config || {};

    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }

    this.loadStrategy(strategyId);

    this.state = {
      running: true,
      intervalMs,
      exchangeId,
      symbol,
      strategyId,
      strategyParams,
      startedAt: Date.now(),
      lastTickAt: null,
      lastError: null,
      lastResult: null,
      ticks: 0,
      prevBreakoutSignal: undefined,
    };

    this.log(`Strategy "${strategyId}" started (${exchangeId} ${symbol} every ${intervalMs}ms)`);
    this.tick();
    this.timer = setInterval(() => this.tick(), intervalMs);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.state.running = false;
    this.log('Strategy runner stopped');
  }

  getStatus() {
    return {
      ...this.state,
      recentLogs: this.logs.slice(-50),
    };
  }
}

module.exports = new StrategyRunner();

const mongoose = require('mongoose');

const tradeLogSchema = new mongoose.Schema(
  {
    exchange: { type: String, required: true },
    symbol: String,
    side: String,
    amount: Number,
    price: Number,
    note: String,
    meta: mongoose.Schema.Types.Mixed,
  },
  { timestamps: true }
);

module.exports = mongoose.models.TradeLog || mongoose.model('TradeLog', tradeLogSchema);

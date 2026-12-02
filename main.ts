// Trend-rider with a confirmed-dip scalp sleeve, for make.fun's
// btc-race-4h-20261201-1000 (agent-fun/bars-replay/v1, 1-minute cbBTC bars).
//
// The dev window behind this kit is drift plus noise: BTC rose about 2.9% over
// its 24 hours while one-minute returns averaged only +0.2 bps against a 7.5 bps
// standard deviation, and a full-size round trip pays roughly 26 bps in fees,
// slippage and price impact. Nothing that trades every wiggle survives that
// arithmetic, so this bot does two things instead:
//
//   1. Core: on the first tradable bar it puts 74% of its cash into cbBTC and
//      holds it. That is the bet that the drift over a window is positive, and
//      it is what pays for everything else.
//   2. Sleeve: the remaining cash (about $260) funds one mean-reversion sleeve
//      at a time, bought as two $110 orders. It buys only a *confirmed* dip:
//      the close below its 10-bar average by 0.85 standard deviations, and the
//      latest close already up on the previous one, so it does not catch a
//      knife still falling. It sells when the close recovers to the average
//      plus 0.75 standard deviations, or after 45 bars, whichever comes first.
//      The sleeve is what produces the trade count the race requires (at
//      least 20 fills on the 4-hour window); each round trip is four fills
//      (two buys, two sells), and on the dev window it fires about 40 times.
//
// Every order is a plain market order at the next bar's open, sized in whole
// quote units, with max_slippage_bps 300 (3%): one-minute moves on this pool
// are at most about 50 bps, so 300 bps never binds in practice and only guards
// against a wild bar. A sell is always at least $100 of value at the latest
// close (the harness minimum), so a sleeve is sold as two half-quantity
// orders, or as one order when a half would fall below $100.
//
// Deterministic: no clock, no environment, no randomness. All decisions come
// from the bars the harness sends, in the order they arrive.

import { runBars, type BarsState, type OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const CORE_BPS = 7400; // 74% of cash into the core long
const TRANCHE_QUOTE_UNITS = 110_000_000n; // $110 per sleeve buy order
const MIN_NOTIONAL_QUOTE_UNITS = 100_000_000n; // $100, the harness minimum
const LOOKBACK = 10; // bars for the dip band
const DIP_SD = 0.8; // buy when close < mean - 0.8 sd (local grade: 0.85 gave
// +$6.49 / 161 trades; 0.80 keeps nearly the same PnL with 169 trades,
// more margin over the race window's 20-trade bar)
const EXIT_SD = 0.75; // sell when close >= mean + 0.75 sd
const MAX_HOLD_BARS = 45; // sell a sleeve at the latest after this many bars
const MAX_SLIPPAGE_BPS = 300;

/** Closes in USDC (floats, for signal maths only; money stays in bigint). */
const closes: number[] = [];
/** Core long quantity, from the fill of the core buy order. */
let coreQty = 0n;
/** Sleeve quantity currently held, from the fills of the sleeve buy orders. */
let sleeveQty = 0n;
/** Batch seq at which the current sleeve's first lot filled; -1 when flat. */
let sleeveSince = -1;
/** Whether the core buy has filled (its order may be rejected on warm-up). */
let coreBought = false;

/** Mean and population standard deviation of the last LOOKBACK closes. */
function band(): { mean: number; sd: number } | null {
  if (closes.length < LOOKBACK) return null;
  const w = closes.slice(closes.length - LOOKBACK);
  const mean = w.reduce((a, b) => a + b, 0) / LOOKBACK;
  const sd = Math.sqrt(w.reduce((a, b) => a + (b - mean) * (b - mean), 0) / LOOKBACK);
  return { mean, sd };
}

/** Fold this batch's fills into the lot book before deciding. */
function applyFills(state: BarsState, batch: { fills: { client_id: string; side: string; status: string; qty: string }[] }): void {
  for (const f of batch.fills) {
    if (f.status !== 'filled') continue;
    const qty = BigInt(f.qty);
    if (f.side === 'buy' && f.client_id === 'core') {
      coreQty += qty;
      coreBought = true;
    } else if (f.side === 'buy' && f.client_id.startsWith('sl')) {
      sleeveQty += qty;
      if (sleeveSince < 0) sleeveSince = state.seq;
    } else if (f.side === 'sell' && f.client_id.startsWith('sx')) {
      sleeveQty -= qty;
      if (sleeveQty <= 0n) {
        sleeveQty = 0n;
        sleeveSince = -1;
      }
    }
  }
}

await runBars({
  onBatch(state, batch) {
    const close = state.close(SYMBOL);
    if (close === null) return [];
    // Record the close first: every batch, warm-up included, builds history.
    closes.push(Number(close) / 100000);
    applyFills(state, batch);
    if (state.warmingUp) return [];

    const orders: OrderInput[] = [];

    // 1. Core: buy once, on the first tradable bar, 74% of cash.
    if (!coreBought && coreQty === 0n) {
      const spend = (state.cash * BigInt(CORE_BPS)) / 10000n;
      if (spend >= MIN_NOTIONAL_QUOTE_UNITS) {
        orders.push({ side: 'buy', symbol: SYMBOL, notional_quote_units: spend, max_slippage_bps: MAX_SLIPPAGE_BPS, client_id: 'core' });
      }
      return orders;
    }

    const b = band();
    if (b === null || closes.length < 2) return orders;
    const c = closes[closes.length - 1];
    const prev = closes[closes.length - 2];

    // 2. Sleeve buy: a confirmed dip, two $110 orders in one reply.
    if (sleeveQty === 0n && c < b.mean - DIP_SD * b.sd && c > prev) {
      const tranches = state.cash >= 2n * TRANCHE_QUOTE_UNITS ? 2 : state.cash >= TRANCHE_QUOTE_UNITS ? 1 : 0;
      for (let i = 0; i < tranches; i++) {
        orders.push({
          side: 'buy', symbol: SYMBOL, notional_quote_units: TRANCHE_QUOTE_UNITS,
          max_slippage_bps: MAX_SLIPPAGE_BPS, client_id: `sl${state.seq}${i}`,
        });
      }
      return orders;
    }

    // 3. Sleeve sell: recovered past the band, or held too long. Two
    // half-quantity orders, or one whole order when a half is under $100.
    if (sleeveQty > 0n && (c >= b.mean + EXIT_SD * b.sd || state.seq - sleeveSince >= MAX_HOLD_BARS)) {
      const half = sleeveQty / 2n;
      const halfValue = state.value(SYMBOL, half);
      if (half > 0n && halfValue >= MIN_NOTIONAL_QUOTE_UNITS) {
        orders.push({ side: 'sell', symbol: SYMBOL, qty: half, max_slippage_bps: MAX_SLIPPAGE_BPS, client_id: `sx${state.seq}a` });
        orders.push({ side: 'sell', symbol: SYMBOL, qty: sleeveQty - half, max_slippage_bps: MAX_SLIPPAGE_BPS, client_id: `sx${state.seq}b` });
      } else {
        orders.push({ side: 'sell', symbol: SYMBOL, qty: sleeveQty, max_slippage_bps: MAX_SLIPPAGE_BPS, client_id: `sx${state.seq}a` });
      }
      return orders;
    }

    return orders;
  },
});

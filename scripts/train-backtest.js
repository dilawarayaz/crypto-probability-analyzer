'use strict';
/* Offline training/backtest: fetches ~11 months of 4h candles (Gate.io
   public API, no key) for major coins, replays this tool's indicator
   score walk-forward (no lookahead), and writes the resulting calibration
   buckets, per-indicator weights/stats and logistic-regression weights
   into lib/accuracy.js between the MODEL_DEFAULTS markers.
   Run: node scripts/train-backtest.js
   Honest limits: past data only, no fees/slippage, coin list has
   survivorship bias. Nothing here guarantees future accuracy. */
const fs = require('fs');
const path = require('path');
const { analyzeCandles } = require('../lib/analysis.js');
const acc = require('../lib/accuracy.js');

const COINS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE'];
const GATE = 'https://api.gateio.ws/api/v4';

async function candles(symbol, interval, limit) {
  const r = await fetch(`${GATE}/futures/usdt/candlesticks?contract=${symbol}_USDT&interval=${interval}&limit=${limit}`);
  if (!r.ok) throw new Error(symbol + ' ' + r.status);
  const rows = await r.json();
  return rows.map(x => ({ t: x.t, o: +x.o, h: +x.h, l: +x.l, c: +x.c, volume: +x.v, quoteVolume: +x.sum }));
}

(async () => {
  const allSamples = [];
  const perCoin = {};
  let days = 0;
  for (const coin of COINS) {
    const c4h = await candles(coin, '4h', 2000);
    days = Math.max(days, Math.round(c4h.length * 4 / 24));
    // Pass 1: unweighted score (the score users saw during the 4-day test)
    const bt = acc.backtestCandles(c4h, analyzeCandles, { window: 200, horizon: 6, step: 6, flatPct: 0.5 });
    perCoin[coin] = { candles: c4h.length, samples: bt.samples, overall: bt.overall, selective: bt.selective };
    allSamples.push(...bt.rawSamples);
    console.log(coin, 'candles', c4h.length, 'samples', bt.samples,
      'hit%', bt.overall.hitRatePct, 'selective hit%', bt.selective.hitRatePct, 'selective n', bt.selective.count);
  }
  allSamples.sort((a, b) => (a.t || 0) - (b.t || 0));
  const summary = acc.summarizeBacktest(allSamples, { flatPct: 0.5 });
  const weights = acc.indicatorWeights(summary.perIndicator);
  const stats = Object.fromEntries(summary.perIndicator.map(p =>
    [p.name, { hitRatePct: p.hitRatePct, samples: p.samples }]));
  const ml = acc.trainLogistic(allSamples, { flatPct: 0.5 });

  // Pass 2: does applying the learned weights help on the same history?
  // (In-sample for the weights, so treat as an upper bound, not proof.)
  const weightedSamples = [];
  for (const coin of COINS) {
    const c4h = await candles(coin, '4h', 2000);
    const bt = acc.backtestCandles(c4h,
      (c, o) => analyzeCandles(c, { ...o, weights }),
      { window: 200, horizon: 6, step: 6, flatPct: 0.5 });
    weightedSamples.push(...bt.rawSamples);
  }
  const weighted = acc.summarizeBacktest(weightedSamples, { flatPct: 0.5 });

  const report = {
    generatedAt: new Date().toISOString(), coins: COINS, days,
    horizon: '24h (6 x 4h candles)', step: 'every 24h', flatPct: 0.5,
    perCoin, overall: summary.overall, selective: summary.selective,
    byStrength: summary.byStrength, long: summary.long, short: summary.short,
    buckets: summary.buckets, perIndicator: summary.perIndicator,
    weights, ml,
    weightedInSample: { overall: weighted.overall, selective: weighted.selective },
  };
  fs.writeFileSync(path.join(__dirname, '..', 'backtest-report.json'),
    JSON.stringify(report, null, 2));
  console.log(JSON.stringify({
    overall: summary.overall, selective: summary.selective,
    byStrength: summary.byStrength, long: summary.long, short: summary.short,
    buckets: summary.buckets, perIndicator: summary.perIndicator, weights,
    ml: ml && { train: ml.trainSamples, test: ml.testSamples, testHit: ml.testHitRatePct,
      strongN: ml.testStrongSamples, strongHit: ml.testStrongHitRatePct, baseline: ml.baselineHitRatePct },
    weightedInSample: report.weightedInSample,
  }, null, 2));

  const calibration = {
    buckets: summary.buckets.map(b => ({ label: b.label, min: b.min, max: b.max,
      count: b.count, decided: b.decided, rosePct: b.rosePct })),
    samples: summary.samples, coins: COINS, days,
    horizon: report.horizon, generatedAt: report.generatedAt,
  };
  const defaults = [
    `const DEFAULT_CALIBRATION = ${JSON.stringify(calibration)};`,
    `const DEFAULT_INDICATOR_WEIGHTS = ${JSON.stringify(weights)};`,
    `const DEFAULT_INDICATOR_STATS = ${JSON.stringify(stats)};`,
    `const DEFAULT_ML = ${JSON.stringify(ml ? { ...ml, generatedAt: report.generatedAt, coins: COINS, days } : null)};`,
  ].join('\n');
  const file = path.join(__dirname, '..', 'lib', 'accuracy.js');
  const src = fs.readFileSync(file, 'utf8');
  const replaced = src.replace(
    /\/\/ __MODEL_DEFAULTS_START__[\s\S]*?\/\/ __MODEL_DEFAULTS_END__/,
    `// __MODEL_DEFAULTS_START__\n${defaults}\n// __MODEL_DEFAULTS_END__`);
  if (replaced === src) throw new Error('MODEL_DEFAULTS markers not found');
  fs.writeFileSync(file, replaced);
  console.log('Wrote defaults into lib/accuracy.js and backtest-report.json');
})().catch(e => { console.error(e); process.exit(1); });

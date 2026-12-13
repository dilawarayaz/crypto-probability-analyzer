'use strict';
/* Unit tests for the accuracy layer. Run: node --test tests/ */
const test = require('node:test');
const assert = require('node:assert');
const acc = require('../lib/accuracy.js');
const fs = require('fs');
const path = require('path');

test('weak evidence => NO TRADE', () => {
  const v = acc.signalVerdict({ bullish: 52, signals: [{ vote: 0.5 }, { vote: -0.4 }] });
  assert.equal(v.action, 'NO TRADE');
  assert.equal(v.grade, 'Weak');
});
test('strong aligned evidence => LONG LEAN, grade Strong', () => {
  const v = acc.signalVerdict({ bullish: 72,
    signals: [{ vote: 0.8 }, { vote: 0.6 }, { vote: 0.5 }, { vote: -0.2 }],
    trend: { direction: 1, score: 2, label: 'Uptrend' },
    regime: { direction: 1, score: 2, label: 'BTC uptrend (risk-on)' },
    mtf: { aligned: 4, total: 4, score: 100, detail: '1h 70% · 4h 72%' } });
  assert.equal(v.action, 'LONG LEAN');
  assert.equal(v.grade, 'Strong');
  assert.ok(v.adjustedBullish > 72);
});
test('against strong daily trend with weak strength => blocked NO TRADE', () => {
  const v = acc.signalVerdict({ bullish: 58,
    signals: [{ vote: 0.5 }, { vote: 0.4 }],
    trend: { direction: -1, score: -2, label: 'Downtrend' } });
  assert.equal(v.action, 'NO TRADE');
});
test('conflicting indicators => NO TRADE', () => {
  const v = acc.signalVerdict({ bullish: 60,
    signals: [{ vote: 0.9 }, { vote: -0.8 }, { vote: -0.7 }, { vote: 0.2 }] });
  assert.equal(v.action, 'NO TRADE');
  assert.ok(v.agreePct < 55);
});
test('trendFromDaily detects uptrend/downtrend', () => {
  const up = Array.from({ length: 260 }, (_, i) => ({ c: 100 + i }));
  const down = Array.from({ length: 260 }, (_, i) => ({ c: 400 - i }));
  assert.equal(acc.trendFromDaily(up).direction, 1);
  assert.equal(acc.trendFromDaily(down).direction, -1);
  assert.equal(acc.trendFromDaily(up.slice(0, 30)), null);
});
test('mtfAlignment counts agreement', () => {
  const m = acc.mtfAlignment({ '1h': { bullish: 70 }, '4h': { bullish: 65 }, '1d': { bullish: 40 } }, 65);
  assert.equal(m.aligned, 2); assert.equal(m.total, 3);
});
test('derivatives: extreme funding + crowded longs = negative adjustment', () => {
  const a = acc.derivativesAdjustment({ funding: 0.0015, longShortRatio: 3, bullish: 70 });
  assert.ok(a.points <= -8); assert.ok(a.warnings.length >= 2);
  const b = acc.derivativesAdjustment({ funding: -0.0008, longShortRatio: 0.5, bullish: 60 });
  assert.ok(b.points > 0);
});
test('backtest: no lookahead, buckets and per-indicator stats', () => {
  // Rising series; fake analyzer always bullish with one good, one bad vote.
  const candles = Array.from({ length: 400 }, (_, i) =>
    ({ t: i, o: 100 + i, h: 101 + i, l: 99 + i, c: 100 + i, volume: 10, quoteVolume: 1000 }));
  const seenLengths = [];
  const bt = acc.backtestCandles(candles, slice => {
    seenLengths.push(slice.length);
    return { bullish: 70, signals: [{ name: 'Good', vote: 0.8 }, { name: 'Bad', vote: -0.8 }] };
  }, { window: 200, horizon: 6, step: 6, flatPct: 0.5 });
  assert.ok(seenLengths.every(n => n === 200));
  assert.equal(bt.overall.hitRatePct, 100);
  assert.equal(bt.perIndicator.find(p => p.name === 'Good').hitRatePct, 100);
  assert.equal(bt.perIndicator.find(p => p.name === 'Bad').hitRatePct, 0);
  const b70 = bt.buckets.find(b => b.min === 70);
  assert.equal(b70.rosePct, 100);
});
test('indicatorWeights cuts useless, boosts good, shrinks small samples', () => {
  const w = acc.indicatorWeights([
    { name: 'Good', hitRatePct: 60, samples: 1000 },
    { name: 'Bad', hitRatePct: 40, samples: 1000 },
    { name: 'Tiny', hitRatePct: 90, samples: 10 },
  ]);
  assert.ok(w.Good > 1.2); assert.ok(w.Bad < 0.8); assert.equal(w.Tiny, 1);
});
test('calibratedProbability uses bucket history', () => {
  const cal = { buckets: [{ label: '60–69% bullish', min: 60, max: 70, decided: 286, rosePct: 40.6 }] };
  const r = acc.calibratedProbability(65, cal);
  assert.equal(r.calibrated, 41); assert.equal(r.samples, 286);
  assert.equal(acc.calibratedProbability(65, { buckets: [] }).samples, 0);
});
test('logistic regression learns a real signal, walk-forward split', () => {
  const samples = [];
  for (let i = 0; i < 600; i++) {
    const good = i % 2 === 0 ? 0.9 : -0.9;
    samples.push({ movePct: good > 0 ? 2 : -2,
      votes: { Good: good, Noise: ((i * 37) % 10 - 5) / 10 } });
  }
  const ml = acc.trainLogistic(samples, {});
  assert.ok(ml.testHitRatePct > 90);
  assert.equal(ml.trainSamples + ml.testSamples, 600);
  const p = acc.mlPredict(ml, { Good: 0.9, Noise: 0 });
  assert.ok(p.bullishPct > 50);
});
test('revivalQuality punishes late/thin/tokenized, rewards early liquid', () => {
  const late = acc.revivalQuality({ change24h: 25, usdtVolume: 50000, earlyLate: 'LATE' });
  const early = acc.revivalQuality({ change24h: 3, usdtVolume: 20000000, spikeMultiple: 6, acceleration: 2 });
  assert.ok(late.score < 50); assert.equal(late.late, true);
  assert.ok(early.score >= 70);
  assert.ok(acc.revivalQuality({ change24h: 2, usdtVolume: 5000000, tokenized: true }).score < 40);
});
test('positionSize math + R:R warning', () => {
  const r = acc.positionSize({ account: 1000, riskPct: 1, entry: 100, stop: 95, target: 115 });
  assert.equal(r.riskUsdt, 10); assert.equal(r.units, 2); assert.equal(r.rr, 3);
  assert.equal(r.warning, null);
  const bad = acc.positionSize({ account: 1000, riskPct: 1, entry: 100, stop: 90, target: 105 });
  assert.ok(bad.warning.includes('below 1.5'));
  assert.equal(acc.positionSize({ account: 1000, riskPct: 1, entry: 100, stop: 100 }), null);
});
test('suggestedStopTarget uses support/resistance', () => {
  const s = acc.suggestedStopTarget({ price: 100, atr: 2, support: 95, resistance: 112, direction: 1 });
  assert.equal(s.stop, 94.5); assert.equal(s.target, 112);
});
test('offline-trained defaults exist and are honest', () => {
  assert.ok(acc.DEFAULT_CALIBRATION && acc.DEFAULT_CALIBRATION.samples > 1000);
  assert.ok(acc.DEFAULT_ML && acc.DEFAULT_ML.testSamples > 100);
  assert.ok(Object.keys(acc.DEFAULT_INDICATOR_WEIGHTS).length >= 10);
  // No fabricated 60-70% claim in defaults
  assert.ok(acc.DEFAULT_ML.testHitRatePct < 60);
});
test('static site contains accuracy layer + backtest tab + late toggle', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'docs', 'app.js'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '..', 'docs', 'index.html'), 'utf8');
  for (const needle of ['signalVerdict', 'NO TRADE', 'calibratedProbability',
    'trainLogistic', 'revivalQuality', 'positionSize', 'runBacktest', 'showLate'])
    assert.ok(app.includes(needle), needle);
  for (const needle of ['tab-backtest', 'show-late', 'data-ur'])
    assert.ok(html.includes(needle), needle);
  const pub = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.equal(pub, app);
});

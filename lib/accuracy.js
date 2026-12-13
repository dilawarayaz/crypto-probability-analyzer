'use strict';
/* Accuracy improvements (fork additions by Dilawar Ayaz, MIT — original tool
   © Qunbar Ayyaz). Pure logic: NO-TRADE verdict + signal grade, daily-trend /
   BTC-regime filter, multi-timeframe alignment, derivatives confirmation,
   walk-forward backtest of the indicator score, calibration from backtest
   buckets, per-indicator hit rates -> weights, revival pick quality,
   position-size / R:R calculator, and a small logistic-regression model
   trained in-browser on historical indicator votes with chronological
   (walk-forward) validation. The same code is inlined in docs/app.js for
   the static site; this copy exists so it can be unit-tested in Node.
   Honest limits: no model here guarantees 60-70% accuracy. Backtest =
   past data, no fees/slippage, survivorship bias in the coin list. */

const _clampA = (x, a, b) => Math.max(a, Math.min(b, x));
const _avgA = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
function _emaLast(values, p) {
  if (!values.length) return null;
  const k = 2 / (p + 1); let e = values[0];
  for (const x of values) e = x * k + e * (1 - k);
  return e;
}

/* Defaults below are replaced by scripts/train-backtest.js output:
   a real walk-forward backtest over ~11 months of 4h candles for
   BTC/ETH/SOL/BNB/XRP/DOGE (Gate.io public data), replaying this tool's
   own indicator score with no lookahead. They are a starting calibration,
   not a promise: the Backtest tab re-runs it live in the browser. */
// __MODEL_DEFAULTS_START__
const DEFAULT_CALIBRATION = {"buckets":[{"label":"70%+ bullish","min":70,"max":101,"count":95,"decided":78,"rosePct":46.2},{"label":"60–69% bullish","min":60,"max":70,"count":359,"decided":286,"rosePct":40.6},{"label":"55–59% bullish","min":55,"max":60,"count":173,"decided":153,"rosePct":39.2},{"label":"50–54% bullish","min":50,"max":55,"count":193,"decided":154,"rosePct":41.6},{"label":"45–49% bullish","min":45,"max":50,"count":183,"decided":141,"rosePct":53.9},{"label":"40–44% bullish","min":40,"max":45,"count":160,"decided":127,"rosePct":50.4},{"label":"30–39% bullish","min":30,"max":40,"count":543,"decided":439,"rosePct":56},{"label":"Under 30% bullish","min":0,"max":30,"count":88,"decided":76,"rosePct":51.3}],"samples":1794,"coins":["BTC","ETH","SOL","BNB","XRP","DOGE"],"days":333,"horizon":"24h (6 x 4h candles)","generatedAt":"2026-12-13T08:47:44.660Z"};
const DEFAULT_INDICATOR_WEIGHTS = {"Candlestick pattern":1.12,"Stochastic":1.13,"Support/resistance proximity":1.03,"RSI divergence":1,"Volume trend":0.98,"RSI":0.94,"OBV money flow":0.87,"VWAP position":0.87,"EMA trend":0.87,"Bollinger Bands":0.86,"MACD":0.84,"Momentum":0.83,"ADX trend strength":0.82,"Ichimoku":0.79};
const DEFAULT_INDICATOR_STATS = {"Candlestick pattern":{"hitRatePct":54.4,"samples":351},"Stochastic":{"hitRatePct":54.1,"samples":1454},"Support/resistance proximity":{"hitRatePct":50.8,"samples":959},"RSI divergence":{"hitRatePct":50.2,"samples":235},"Volume trend":{"hitRatePct":49.5,"samples":1179},"RSI":{"hitRatePct":48.1,"samples":1150},"OBV money flow":{"hitRatePct":46,"samples":1454},"VWAP position":{"hitRatePct":45.9,"samples":1454},"EMA trend":{"hitRatePct":45.8,"samples":1454},"Bollinger Bands":{"hitRatePct":45.6,"samples":1188},"MACD":{"hitRatePct":45,"samples":1454},"Momentum":{"hitRatePct":44.8,"samples":1017},"ADX trend strength":{"hitRatePct":44.4,"samples":1386},"Ichimoku":{"hitRatePct":43.5,"samples":1454}};
const DEFAULT_ML = {"features":["ADX trend strength","Bollinger Bands","Candlestick pattern","EMA trend","Ichimoku","MACD","Momentum","OBV money flow","RSI","RSI divergence","Stochastic","Support/resistance proximity","VWAP position","Volume trend"],"weights":[-0.1131,0.1729,0.0292,0.0485,-0.3366,-0.0841,0.0888,-0.1068,0.0192,0.0055,0.0939,0.0313,-0.0576,-0.0722],"bias":0.0313,"trainSamples":1017,"testSamples":437,"testHitRatePct":53.8,"testStrongSamples":81,"testStrongHitRatePct":50.6,"baselineHitRatePct":42.1,"generatedAt":"2026-12-13T08:47:44.660Z","coins":["BTC","ETH","SOL","BNB","XRP","DOGE"],"days":333};
// __MODEL_DEFAULTS_END__

// ---- 3. Daily trend + BTC regime ----
function trendFromDaily(daily) {
  if (!daily || daily.length < 60) return null;
  const closes = daily.map(c => c.c);
  const price = closes[closes.length - 1];
  const ema50 = _emaLast(closes, 50);
  const ema200 = closes.length >= 120 ? _emaLast(closes, 200) : null;
  const ema50Prev = _emaLast(closes.slice(0, -10), 50);
  const slopePct = ema50Prev ? (ema50 / ema50Prev - 1) * 100 : 0;
  let score = 0; // -2..+2
  score += price > ema50 ? 1 : -1;
  if (ema200 != null) score += ema50 > ema200 ? 1 : -1;
  else score += slopePct > 0 ? 0.5 : -0.5;
  const label = score >= 1.5 ? 'Uptrend' : score <= -1.5 ? 'Downtrend' : 'Sideways / mixed';
  return { price, ema50, ema200, slopePct: +slopePct.toFixed(2), score, label,
    direction: score >= 1 ? 1 : score <= -1 ? -1 : 0 };
}
function regimeFromBtc(btcDaily) {
  const t = trendFromDaily(btcDaily);
  if (!t) return null;
  const closes = btcDaily.map(c => c.c);
  const change7dPct = closes.length > 7
    ? +((closes[closes.length - 1] / closes[closes.length - 8] - 1) * 100).toFixed(2) : null;
  return { ...t, change7dPct,
    label: t.direction > 0 ? 'BTC uptrend (risk-on)' : t.direction < 0 ? 'BTC downtrend (risk-off)' : 'BTC sideways' };
}
// Multi-timeframe alignment: timeframes = { '1h':{bullish}, '4h':..., '1d':... }
function mtfAlignment(timeframes, mainBullish) {
  const entries = Object.entries(timeframes || {}).filter(([, v]) => v && v.bullish != null);
  if (!entries.length) return null;
  const dir = mainBullish >= 50 ? 1 : -1;
  const aligned = entries.filter(([, v]) => (v.bullish >= 50 ? 1 : -1) === dir).length;
  return { total: entries.length, aligned,
    score: Math.round(aligned / entries.length * 100),
    detail: entries.map(([t, v]) => `${t} ${v.bullish}%`).join(' · ') };
}

// ---- 4. Derivatives confirmation / contradiction ----
// Returns adjustment points to bullish % (negative = bearish pressure)
// plus human warnings. Extreme funding / crowded L/S against the signal
// direction is a contradiction; OI rising with price confirms, OI rising
// against price warns of a squeeze build-up.
function derivativesAdjustment(input) {
  const { funding, oiChange24hPct, longShortRatio, bullish } = input || {};
  let points = 0; const warnings = [], confirmations = [];
  const dir = bullish >= 50 ? 1 : -1;
  if (funding != null && isFinite(funding)) {
    const fPct = funding * 100;
    if (fPct >= 0.1) { points -= 6; warnings.push(`Funding extreme (+${fPct.toFixed(3)}%): longs very crowded — long squeeze risk`); }
    else if (fPct >= 0.05) { points -= 3; warnings.push(`Funding high (+${fPct.toFixed(3)}%): longs crowded`); }
    else if (fPct <= -0.05) { points += 4; confirmations.push(`Funding negative (${fPct.toFixed(3)}%): shorts crowded — short squeeze fuel`); }
    else if (fPct <= -0.02) { points += 2; }
  }
  if (longShortRatio != null && isFinite(longShortRatio)) {
    if (longShortRatio >= 2.5) { points -= 4; warnings.push(`Long/short ratio ${longShortRatio}: far more long accounts — crowded long side`); }
    else if (longShortRatio >= 1.8) { points -= 2; warnings.push(`Long/short ratio ${longShortRatio}: longs crowded`); }
    else if (longShortRatio <= 0.6) { points += 3; confirmations.push(`Long/short ratio ${longShortRatio}: shorts crowded — squeeze fuel if price rises`); }
  }
  if (oiChange24hPct != null && isFinite(oiChange24hPct)) {
    if (Math.abs(oiChange24hPct) >= 15) {
      warnings.push(`Open interest moved ${oiChange24hPct >= 0 ? '+' : ''}${oiChange24hPct}% in 24h — heavy new leverage, moves can cascade`);
      points += dir > 0 ? -2 : 2; // leverage build-up against the crowd direction is fragile
    } else if (oiChange24hPct >= 5 && dir > 0) confirmations.push(`Open interest +${oiChange24hPct}% with bullish signal — new money confirming`);
    else if (oiChange24hPct >= 5 && dir < 0) confirmations.push(`Open interest +${oiChange24hPct}% with bearish signal — shorts pressing`);
  }
  return { points: Math.round(_clampA(points, -12, 12)), warnings, confirmations };
}

// ---- 2. NO-TRADE filter + signal grade ----
// Weak/conflicting evidence => NO TRADE instead of a forced direction.
// Trend/regime opposition downgrades; strong opposition blocks.
function signalVerdict(input) {
  const { bullish, signals, trend, regime, mtf, derivativesPoints } = input || {};
  const reasons = [];
  let adjusted = bullish + (derivativesPoints || 0);
  const dir = adjusted >= 50 ? 1 : -1;
  // Indicator agreement
  let agreePct = null;
  if (signals && signals.length) {
    const decided = signals.filter(s => Math.abs(s.vote) > 0.1);
    if (decided.length) {
      const agree = decided.filter(s => (s.vote > 0 ? 1 : -1) === dir).length;
      agreePct = Math.round(agree / decided.length * 100);
    }
  }
  let blocked = false;
  if (trend && trend.direction !== 0) {
    if (trend.direction === dir) { adjusted += dir * 3; reasons.push(`Daily trend agrees (${trend.label})`); }
    else {
      adjusted -= dir * 6;
      reasons.push(`Against the daily trend (${trend.label}) — downgraded`);
      if (Math.abs(trend.score) >= 2 && Math.abs(adjusted - 50) < 12) blocked = true;
    }
  }
  if (regime && regime.direction !== 0) {
    if (regime.direction === dir) { adjusted += dir * 2; reasons.push(`${regime.label} agrees`); }
    else { adjusted -= dir * 4; reasons.push(`Against BTC regime (${regime.label}) — altcoin signals fail more often here`); }
  }
  if (mtf) {
    if (mtf.score >= 75) { adjusted += dir * 2; reasons.push(`Timeframes aligned (${mtf.aligned}/${mtf.total}: ${mtf.detail})`); }
    else if (mtf.score <= 40) { adjusted -= dir * 3; reasons.push(`Timeframes disagree (${mtf.aligned}/${mtf.total} aligned: ${mtf.detail})`); }
  }
  if (derivativesPoints) reasons.push(`Derivatives adjustment ${derivativesPoints > 0 ? '+' : ''}${derivativesPoints} pts (funding / OI / long-short)`);
  adjusted = Math.round(_clampA(adjusted, 5, 95));
  const strength = Math.abs(adjusted - 50);
  const grade = strength >= 18 ? 'Strong' : strength >= 10 ? 'Moderate' : 'Weak';
  let action;
  if (blocked) { action = 'NO TRADE'; reasons.push('Blocked: signal fights a strong daily trend without enough strength'); }
  else if (strength < 8) { action = 'NO TRADE'; reasons.push('Evidence too close to 50/50 — no edge, wait for a clearer setup'); }
  else if (agreePct != null && agreePct < 55 && strength < 14) {
    action = 'NO TRADE'; reasons.push(`Indicators disagree (only ${agreePct}% agree) — conflicting signal`);
  } else action = adjusted >= 50 ? 'LONG LEAN' : 'SHORT LEAN';
  if (action !== 'NO TRADE' && grade === 'Weak') reasons.push('Weak grade — small size only, or wait for confirmation');
  return { action, grade, adjustedBullish: adjusted, rawBullish: bullish,
    agreePct, reasons, direction: action === 'NO TRADE' ? 0 : (adjusted >= 50 ? 1 : -1) };
}

// ---- 1+6+7. Walk-forward backtest of the indicator score ----
// Replays analyzeFn over history: at each step only candles up to that
// point are visible (no lookahead), then the move over the next
// `horizon` candles is scored. Flat moves (|move| <= flatPct) excluded
// from hit rates. Returns buckets, strength bands, long/short split,
// per-indicator hit rates and ML samples (signal votes -> rose?).
function backtestCandles(candles, analyzeFn, opts) {
  const o = Object.assign({ window: 200, horizon: 6, step: 6, flatPct: 0.5 }, opts || {});
  const samples = [];
  if (!candles || candles.length < o.window + o.horizon + 1) return null;
  for (let i = o.window; i + o.horizon < candles.length; i += o.step) {
    const slice = candles.slice(i - o.window, i);
    let r; try { r = analyzeFn(slice, {}); } catch (e) { continue; }
    if (!r || r.bullish == null) continue;
    const entry = candles[i - 1].c, exit = candles[i + o.horizon - 1].c;
    if (!(entry > 0) || !(exit > 0)) continue;
    const movePct = (exit / entry - 1) * 100;
    samples.push({ t: candles[i - 1].t || null, bullish: r.bullish,
      movePct: +movePct.toFixed(3),
      votes: Object.fromEntries((r.signals || []).map(s => [s.name, +s.vote.toFixed(3)])) });
  }
  return summarizeBacktest(samples, o);
}
function _hitStats(rows, flatPct) {
  let hits = 0, misses = 0, flats = 0, moveSum = 0;
  for (const s of rows) {
    if (Math.abs(s.movePct) <= flatPct) { flats++; continue; }
    const hit = (s.bullish >= 50) === (s.movePct > 0);
    if (hit) hits++; else misses++;
    moveSum += (s.bullish >= 50 ? 1 : -1) * s.movePct; // signed move in call direction
  }
  const decided = hits + misses;
  return { count: rows.length, hits, misses, flats,
    hitRatePct: decided ? +(hits / decided * 100).toFixed(1) : null,
    avgSignedMovePct: decided ? +(moveSum / decided).toFixed(2) : null };
}
function summarizeBacktest(samples, opts) {
  const flatPct = (opts && opts.flatPct) || 0.5;
  const bucketDefs = [
    { label: '70%+ bullish', min: 70, max: 101 }, { label: '60–69% bullish', min: 60, max: 70 },
    { label: '55–59% bullish', min: 55, max: 60 }, { label: '50–54% bullish', min: 50, max: 55 },
    { label: '45–49% bullish', min: 45, max: 50 }, { label: '40–44% bullish', min: 40, max: 45 },
    { label: '30–39% bullish', min: 30, max: 40 }, { label: 'Under 30% bullish', min: 0, max: 30 },
  ];
  const buckets = bucketDefs.map(b => {
    const rows = samples.filter(s => s.bullish >= b.min && s.bullish < b.max);
    const decided = rows.filter(s => Math.abs(s.movePct) > flatPct);
    const rose = decided.filter(s => s.movePct > 0).length;
    return { ...b, count: rows.length, decided: decided.length,
      rosePct: decided.length ? +(rose / decided.length * 100).toFixed(1) : null };
  });
  const byStrength = [
    { label: 'Strong (|score-50| ≥ 18)', rows: samples.filter(s => Math.abs(s.bullish - 50) >= 18) },
    { label: 'Moderate (10–17)', rows: samples.filter(s => Math.abs(s.bullish - 50) >= 10 && Math.abs(s.bullish - 50) < 18) },
    { label: 'Weak (<10, NO-TRADE zone)', rows: samples.filter(s => Math.abs(s.bullish - 50) < 10) },
  ].map(x => ({ label: x.label, ..._hitStats(x.rows, flatPct) }));
  const longRows = samples.filter(s => s.bullish >= 58);
  const shortRows = samples.filter(s => s.bullish <= 42);
  // Per-indicator: when the indicator voted, how often was its direction right?
  const names = [...new Set(samples.flatMap(s => Object.keys(s.votes || {})))];
  const perIndicator = names.map(name => {
    let hits = 0, misses = 0;
    for (const s of samples) {
      const v = s.votes ? s.votes[name] : null;
      if (v == null || Math.abs(v) <= 0.1 || Math.abs(s.movePct) <= flatPct) continue;
      if ((v > 0) === (s.movePct > 0)) hits++; else misses++;
    }
    const decided = hits + misses;
    return { name, samples: decided, hits, misses,
      hitRatePct: decided ? +(hits / decided * 100).toFixed(1) : null };
  }).sort((a, b) => (b.hitRatePct || 0) - (a.hitRatePct || 0));
  return { samples: samples.length, overall: _hitStats(samples, flatPct),
    selective: _hitStats(samples.filter(s => Math.abs(s.bullish - 50) >= 10), flatPct),
    buckets, byStrength,
    long: _hitStats(longRows, flatPct), short: _hitStats(shortRows, flatPct),
    perIndicator, rawSamples: samples };
}
// Indicator weight multipliers from historical hit rates: useless
// indicators (<48% over a real sample) are cut hard, good ones boosted.
// Shrunk toward 1 for small samples so noise does not dominate.
function indicatorWeights(perIndicator) {
  const out = {};
  for (const p of perIndicator || []) {
    if (p.hitRatePct == null || p.samples < 50) { out[p.name] = 1; continue; }
    const shrink = Math.min(1, p.samples / 400);
    const edge = (p.hitRatePct - 50) / 50; // -1..+1
    out[p.name] = +_clampA(1 + edge * 1.6 * shrink, 0.3, 1.6).toFixed(2);
  }
  return out;
}
// Calibrated probability: what actually happened historically when the
// raw score was in this bucket. Falls back to raw score with n=0.
function calibratedProbability(bullish, calibration) {
  const cal = calibration || DEFAULT_CALIBRATION;
  if (!cal || !cal.buckets) return { calibrated: bullish, samples: 0, source: 'raw score (no backtest calibration yet)' };
  const b = cal.buckets.find(x => bullish >= x.min && bullish < x.max);
  if (!b || b.rosePct == null || !b.decided) return { calibrated: bullish, samples: 0, source: 'raw score (bucket too small in backtest)' };
  return { calibrated: Math.round(b.rosePct), samples: b.decided,
    source: `backtest: score ${b.label} rose ${b.rosePct}% of the time (n=${b.decided})` };
}

// ---- 9. Lightweight ML: logistic regression on indicator votes ----
// Trained with plain gradient descent; chronological 70/30 split so the
// test set is strictly in the future of the train set (walk-forward).
// This is a real (small) trained model — and its honest test hit rate is
// reported next to it, whatever it turns out to be.
function trainLogistic(samples, opts) {
  const o = Object.assign({ flatPct: 0.5, epochs: 300, lr: 0.5, l2: 0.01 }, opts || {});
  const rows = (samples || []).filter(s => Math.abs(s.movePct) > o.flatPct && s.votes);
  if (rows.length < 120) return null;
  const features = [...new Set(rows.flatMap(s => Object.keys(s.votes)))].sort();
  const X = rows.map(s => features.map(f => s.votes[f] || 0));
  const y = rows.map(s => s.movePct > 0 ? 1 : 0);
  const split = Math.floor(rows.length * 0.7);
  const w = new Array(features.length).fill(0); let bias = 0;
  const sigmoid = z => 1 / (1 + Math.exp(-_clampA(z, -30, 30)));
  for (let epoch = 0; epoch < o.epochs; epoch++) {
    const grad = new Array(features.length).fill(0); let gBias = 0;
    for (let i = 0; i < split; i++) {
      let z = bias; for (let j = 0; j < features.length; j++) z += w[j] * X[i][j];
      const err = sigmoid(z) - y[i];
      for (let j = 0; j < features.length; j++) grad[j] += err * X[i][j];
      gBias += err;
    }
    for (let j = 0; j < features.length; j++) w[j] -= o.lr * (grad[j] / split + o.l2 * w[j]);
    bias -= o.lr * (gBias / split);
  }
  const predict = x => { let z = bias; for (let j = 0; j < features.length; j++) z += w[j] * x[j]; return sigmoid(z); };
  let hits = 0, total = 0, strongHits = 0, strongTotal = 0;
  for (let i = split; i < rows.length; i++) {
    const p = predict(X[i]);
    total++; if ((p >= 0.5) === (y[i] === 1)) hits++;
    if (Math.abs(p - 0.5) >= 0.1) { strongTotal++; if ((p >= 0.5) === (y[i] === 1)) strongHits++; }
  }
  // Baseline: always predict the majority class of the train set.
  const trainUp = y.slice(0, split).filter(v => v === 1).length / split;
  const baseHits = y.slice(split).filter(v => (trainUp >= 0.5) === (v === 1)).length;
  return { features, weights: w.map(v => +v.toFixed(4)), bias: +bias.toFixed(4),
    trainSamples: split, testSamples: total,
    testHitRatePct: total ? +(hits / total * 100).toFixed(1) : null,
    testStrongSamples: strongTotal,
    testStrongHitRatePct: strongTotal ? +(strongHits / strongTotal * 100).toFixed(1) : null,
    baselineHitRatePct: total ? +(baseHits / total * 100).toFixed(1) : null };
}
function mlPredict(model, votes) {
  const m = model || DEFAULT_ML;
  if (!m || !votes) return null;
  let z = m.bias;
  m.features.forEach((f, j) => { z += m.weights[j] * (votes[f] || 0); });
  const p = 1 / (1 + Math.exp(-_clampA(z, -30, 30)));
  return { bullishPct: Math.round(p * 100), probability: +p.toFixed(3) };
}

// ---- 5. Revival pick quality score ----
function revivalQuality(row) {
  if (!row) return null;
  const warnings = [];
  let score = 50;
  const change = row.change24h != null ? row.change24h : null;
  const late = (row.earlyLate === 'LATE') || (change != null && change > 10);
  if (late) { score -= 25; warnings.push('LATE: already up >10% in 24h — late entries lost money in the 4-day test'); }
  else if (change != null && change >= -2 && change <= 8) score += 12;
  else if (change != null && change < -10) { score -= 10; warnings.push('Falling hard (-10%+ 24h): falling-knife risk'); }
  const vol = row.usdtVolume || 0;
  if (vol >= 10000000) score += 12;
  else if (vol >= 1000000) score += 6;
  else if (vol < 100000) { score -= 15; warnings.push('Thin liquidity (<$100k/day): exits can move price, manipulation easy'); }
  const surge = row.spikeMultiple || row.volumeMultiple || null;
  if (surge != null) {
    if (surge >= 5) score += 12; else if (surge >= 2.5) score += 7;
    else if (surge < 1.5) score -= 6;
  }
  if (row.acceleration != null && row.acceleration >= 1.8) score += 6;
  if (row.tokenized) { score -= 40; warnings.push('Tokenized stock / non-crypto instrument'); }
  if (row.funding != null && Math.abs(row.funding) * 100 >= 0.1) {
    score -= 10; warnings.push('Extreme funding: crowded leverage, squeeze risk');
  }
  warnings.push('Holder concentration not in free data — check top wallets on a block explorer before trusting this pick');
  score = Math.round(_clampA(score, 0, 100));
  return { score, late, label: score >= 70 ? 'Good quality' : score >= 50 ? 'Average' : 'Poor quality', warnings };
}

// ---- 8. Risk panel: position size + R:R ----
function positionSize(input) {
  const { account, riskPct, entry, stop, target } = input || {};
  if (!(account > 0) || !(riskPct > 0) || !(entry > 0) || !(stop > 0) || entry === stop) return null;
  const riskUsdt = account * riskPct / 100;
  const perUnitRisk = Math.abs(entry - stop);
  const units = riskUsdt / perUnitRisk;
  const notional = units * entry;
  const stopDistPct = perUnitRisk / entry * 100;
  let rr = null, rewardUsdt = null, targetDistPct = null;
  if (target > 0) {
    rr = +(Math.abs(target - entry) / perUnitRisk).toFixed(2);
    rewardUsdt = +(riskUsdt * rr).toFixed(2);
    targetDistPct = +(Math.abs(target - entry) / entry * 100).toFixed(2);
  }
  return { riskUsdt: +riskUsdt.toFixed(2), units: +units.toPrecision(6),
    notionalUsdt: +notional.toFixed(2), stopDistPct: +stopDistPct.toFixed(2),
    rr, rewardUsdt, targetDistPct,
    warning: rr != null && rr < 1.5
      ? `R:R is ${rr} — below 1.5. At this reward/risk you must win more than ${Math.round(100 / (1 + rr))}% of trades just to break even (before fees).`
      : null };
}
function suggestedStopTarget(input) {
  const { price, atr, support, resistance, direction } = input || {};
  if (!(price > 0) || !(atr > 0)) return null;
  if (direction < 0) {
    const stop = resistance && resistance > price ? resistance + 0.25 * atr : price + 1.5 * atr;
    const target = support && support < price ? support : price - 3 * atr;
    return { stop, target, basis: resistance && resistance > price ? 'stop above resistance + 0.25 ATR' : 'stop = entry + 1.5 ATR' };
  }
  const stop = support && support < price ? support - 0.25 * atr : price - 1.5 * atr;
  const target = resistance && resistance > price ? resistance : price + 3 * atr;
  return { stop, target, basis: support && support < price ? 'stop below support − 0.25 ATR' : 'stop = entry − 1.5 ATR' };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    DEFAULT_CALIBRATION, DEFAULT_INDICATOR_WEIGHTS, DEFAULT_INDICATOR_STATS, DEFAULT_ML,
    trendFromDaily, regimeFromBtc, mtfAlignment, derivativesAdjustment,
    signalVerdict, backtestCandles, summarizeBacktest, indicatorWeights,
    calibratedProbability, trainLogistic, mlPredict, revivalQuality,
    positionSize, suggestedStopTarget,
  };
}

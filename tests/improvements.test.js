'use strict';
/* Unit tests for the fork improvements module + regression checks for the
   six earlier bug fixes. Run: node --test tests/  (no dependencies). */
const test = require('node:test');
const assert = require('node:assert');
const imp = require('../lib/improvements.js');
const fs = require('fs');
const path = require('path');

const DAY = 24 * 3600 * 1000;

// ---- 3. Tokenized-stock filter ----
test('tokenized stocks from live scans are flagged', () => {
  for (const s of ['SNPS', 'APP', 'MRNA', 'COHR', 'SAMSUNG', 'GOOGLB', 'TSM', 'NAS100', 'MSFT', 'UVXY'])
    assert.equal(imp.isTokenized(s), true, s);
});
test('real crypto symbols are not flagged', () => {
  for (const s of ['BTC', 'ETH', 'FIGHT', 'WOO', 'PORTAL', 'JOE', 'DOT', 'GRASS', 'AERO', 'DRIFT', 'STRAX'])
    assert.equal(imp.isTokenized(s), false, s);
});
test('leveraged tokens flagged, stables separate', () => {
  assert.equal(imp.isTokenized('BTC3L'), true);
  assert.equal(imp.isStablecoin('USDC'), true);
  assert.equal(imp.isTokenized('USDC'), false);
});

// ---- 1. Track record scoring ----
test('bullish call + rise after 24h = HIT', () => {
  const c = { symbol: 'BTC', t: 0, price: 100, bullish: 65 };
  assert.deepEqual(imp.scoreCall(c, 104, DAY + 1), { result: 'HIT', movePct: 4 });
});
test('bearish call + rise = MISS; small move = FLAT; young call = PENDING', () => {
  const c = { symbol: 'BTC', t: 0, price: 100, bullish: 35 };
  assert.equal(imp.scoreCall(c, 104, DAY + 1).result, 'MISS');
  assert.equal(imp.scoreCall(c, 100.3, DAY + 1).result, 'FLAT');
  assert.equal(imp.scoreCall(c, 104, 3600 * 1000).result, 'PENDING');
  assert.equal(imp.scoreCall(c, 96, DAY + 1).result, 'HIT');
});
test('calibration buckets and hit rate', () => {
  const calls = [
    { bullish: 72, result: 'HIT', movePct: 5 },
    { bullish: 75, result: 'MISS', movePct: -3 },
    { bullish: 62, result: 'HIT', movePct: 2 },
    { bullish: 35, result: 'HIT', movePct: -4 },
    { bullish: 55, result: 'FLAT', movePct: 0.2 },
    { bullish: 80, result: 'PENDING', movePct: null },
  ];
  const s = imp.calibrationStats(calls);
  assert.equal(s.hits, 3); assert.equal(s.misses, 1); assert.equal(s.flats, 1); assert.equal(s.pending, 1);
  assert.equal(s.hitRatePct, 75);
  const b70 = s.buckets.find(b => b.label.startsWith('70'));
  assert.equal(b70.count, 2); assert.equal(b70.rosePct, 50);
});
test('calibration with no history is honest (null hit rate)', () => {
  const s = imp.calibrationStats([]);
  assert.equal(s.hitRatePct, null); assert.equal(s.total, 0);
});

// ---- 2. Early/late tags ----
test('early/late tag boundary at +10%', () => {
  assert.equal(imp.earlyLateTag(-3), 'EARLY');
  assert.equal(imp.earlyLateTag(9.9), 'EARLY');
  assert.equal(imp.earlyLateTag(10), 'EARLY');
  assert.equal(imp.earlyLateTag(10.1), 'LATE');
  assert.equal(imp.earlyLateTag(null), 'UNKNOWN');
  assert.equal(imp.sinceFirstSeenPct(2, 2.5), 25);
});

// ---- 5. Risk score ----
test('high-risk profile scores High (FIGHT-like: low float, thin, volatile)', () => {
  const r = imp.riskScore({ fdv: 370e6, marketCap: 76e6, circulating: 2.05e9, maxSupply: 10e9,
    volume24h: 5e6, atrPct: 9.85, funding: 0.002158 });
  assert.equal(r.label, 'High');
  assert.ok(r.score >= 65);
  assert.ok(r.components.length >= 4);
  assert.match(r.note, /Holder concentration/);
});
test('low-risk profile scores Low (BTC-like)', () => {
  const r = imp.riskScore({ fdv: 1.9e12, marketCap: 1.85e12, circulating: 19.8e6, maxSupply: 21e6,
    volume24h: 40e9, atrPct: 1.2, funding: 0.0001 });
  assert.equal(r.label, 'Low');
});
test('risk score with no data is Unknown, never faked', () => {
  const r = imp.riskScore({});
  assert.equal(r.score, null); assert.equal(r.label, 'Unknown');
});

// ---- 8. Unlock info ----
test('unlock summary computes % unlocked and warns under 50%', () => {
  const u = imp.unlockInfo({ circulatingSupply: 2.05e9, totalSupply: 10e9, maxSupply: 10e9,
    fullyDilutedValuation: 370e6, marketCap: 76e6 });
  assert.equal(u.available, true);
  assert.equal(u.pctUnlocked, 20.5);
  assert.match(u.note, /no reliable unlock dates/);
});
test('unlock info unavailable is honest', () => {
  const u = imp.unlockInfo(null);
  assert.equal(u.available, false);
  assert.match(u.note, /not available in free public data/);
});

// ---- 4. Liquidation clusters (estimate) ----
test('liquidation cluster levels bracket price and are labelled estimate', () => {
  const c = imp.liquidationClusters(100, 10e6);
  assert.ok(c.longLiquidationsBelow.every(x => x.price < 100));
  assert.ok(c.shortLiquidationsAbove.every(x => x.price > 100));
  assert.match(c.note, /Estimate only/);
  assert.equal(imp.liquidationClusters(0, 1), null);
});

// ---- 7. Paper trading ----
test('paper long/short P&L with leverage and margin cap', () => {
  const long = { side: 'long', entry: 100, sizeUsdt: 100, leverage: 5 };
  assert.equal(imp.paperPnl(long, 110).pnlUsdt, 50);
  const short = { side: 'short', entry: 100, sizeUsdt: 100, leverage: 5 };
  assert.equal(imp.paperPnl(short, 110).pnlUsdt, -50);
  const wiped = imp.paperPnl(long, 70); // -30% x5 = -150% -> capped at margin
  assert.equal(wiped.pnlUsdt, -100);
  assert.equal(wiped.liquidated, true);
});
test('paper stats', () => {
  const s = imp.paperStats([
    { closed: true, pnlUsdt: 50 }, { closed: true, pnlUsdt: -20 }, { closed: false },
  ]);
  assert.equal(s.winRatePct, 50); assert.equal(s.totalPnlUsdt, 30); assert.equal(s.open, 1);
});

// ---- 6. Alerts ----
test('price alert triggers and funding extreme', () => {
  assert.equal(imp.alertTriggered({ level: 100, dir: 'above' }, 101), true);
  assert.equal(imp.alertTriggered({ level: 100, dir: 'above' }, 99), false);
  assert.equal(imp.alertTriggered({ level: 100, dir: 'below' }, 99), true);
  assert.equal(imp.alertTriggered({ level: 100, dir: 'below', triggered: true }, 90), false);
  assert.equal(imp.fundingExtreme(0.002), true);
  assert.equal(imp.fundingExtreme(0.0001), false);
});

// ---- Regression: six earlier bug fixes still present in docs/app.js ----
const appJs = fs.readFileSync(path.join(__dirname, '..', 'docs', 'app.js'), 'utf8');
test('fix 1: selling-pressure guard present', () => {
  assert.match(appJs, /r\.bearish>=58\|\|\(r\.bearish>=45&&\(r\.rsi>=72/);
});
test('fix 2: fibonacci extension clamped at 0', () => {
  assert.match(appJs, /price:Math\.max\(0,uptrend\?lo\+range\*r:hi-range\*r\)/);
});
test('fix 3: liquidation remaining derived from rounded loss', () => {
  assert.match(appJs, /remainingWalletUsdt:\+\(wallet-lossRounded\)\.toFixed\(2\)/);
});
test('fix 4: early-activity baseline floor $100', () => {
  assert.match(appJs, /Math\.max\(_median\(prior\),avg\(prior\)\*0\.5,100\)/);
});
test('fix 5: buying candidates exclude 24h < -15%', () => {
  assert.match(appJs, /r\.change24h>=-15/);
});
test('fix 6: denylist contains SAMSUNG/GOOGLB/TSM/NAS100', () => {
  for (const s of ['SAMSUNG', 'GOOGLB', 'TSM', 'NAS100']) assert.ok(appJs.includes(`'${s}'`), s);
});
test('license credit preserved in README', () => {
  const readme = fs.readFileSync(path.join(__dirname, '..', 'README.md'), 'utf8');
  assert.match(readme, /Qunbar Ayyaz/);
  assert.match(readme, /MIT/);
});

// ---- 10. Simple Urdu toggle regression (2026-12-12 bug) ----
// Bug: toggle only flipped its own label + re-rendered the hidden My Tools
// tab; no [data-en] elements existed and visible Analyzer/Deep results were
// never re-rendered, so nothing appeared to change.
test('urdu toggle re-renders visible results and static UI is translatable', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'docs', 'app.js'), 'utf8');
  const html = fs.readFileSync(path.join(__dirname, '..', 'docs', 'index.html'), 'utf8');
  const handler = app.slice(app.indexOf('langBtn.onclick'));
  assert.match(handler.slice(0, 600), /renderAnalyzeResult\(lastAnalyzeData\)/);
  assert.match(handler.slice(0, 600), /renderDeep\(lastDeepData\)/);
  assert.match(handler.slice(0, 600), /localStorage\.setItem\('lang',LANG\)/);
  assert.ok((html.match(/data-en=/g) || []).length >= 15, 'static UI has data-en/data-ur pairs');
  assert.ok((html.match(/data-ur=/g) || []).length >= 15);
  assert.match(app, /Asan khulasa/);
  assert.match(app, /URDU_HINTS/);
  for (const f of ['app.js', 'index.html', 'sw.js']) {
    assert.equal(
      fs.readFileSync(path.join(__dirname, '..', 'docs', f), 'utf8'),
      fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8'), f + ' synced');
  }
});

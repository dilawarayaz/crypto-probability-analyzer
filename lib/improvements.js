'use strict';
/* Improvements module (fork additions by Dilawar Ayaz, MIT — original tool
   © Qunbar Ayyaz). Pure logic only: track-record scoring/calibration,
   revival early/late tagging, tokenized-stock detection, per-coin risk
   score, paper-trade P&L, estimated liquidation clusters and unlock
   summary. The same code is inlined in docs/app.js for the static site;
   this copy exists so it can be unit-tested in Node. No API keys, no
   invented data: anything free public APIs cannot provide is reported
   as unavailable by the caller, never fabricated here. */

const _clampN = (x, a, b) => Math.max(a, Math.min(b, x));

// ---- 3. Tokenized stocks / non-crypto instruments ----
// Symbols of tokenized US stocks, ETFs, indices and commodities that trade
// on crypto venues. They pollute revival/gainer lists (e.g. SNPS, APP,
// MRNA, COHR seen in live scans). A toggle in the UI can show them again.
const TOKENIZED = new Set([
  'NVDA','NVDAB','TSLA','TSLAB','SPY','QQQ','COIN','MSTR','MSTRB','SOXL','SOXS',
  'SKHYNIX','OPENAI','WDC','AAPL','MSFT','AMZN','GOOGL','GOOG','GOOGLB','META',
  'AMD','INTC','NFLX','BABA','XAU','XAG','WTI','BRENT','USOIL','UKOIL','NATGAS',
  'SPX','NDX','DJI','VIX','EUR','GBP','JPY','CL','BZ','MU','EWY','SPCX','SKHY',
  'SNDK','DRAM','ITA','MRVL','HOOD','TQQQ','TQQQX','SQQQ','PLTR','AVGO','ORCL',
  'SMCI','SAMSUNG','TSM','NAS100',
  // added after live revival scans surfaced them (2026-12)
  'SNPS','APP','MRNA','COHR','GLW','VKTX','UVXY','BB','CRCL','RDDT','SHOP',
  'UBER','ABNB','PYPL','MARA','RIOT','IREN','CRWV','ARM','DELL','ANET','VRT',
  'LMT','XOM','JPM','WMT','COST','LLY','CRM','ADBE','AMAT','LRCX','KLAC',
  'ASML','QCOM','DDOG','SNOW','MDB','NET','CRWD','PANW','ZS','CDNS','CAT',
  'HON','GE','BA','DIS','VZ','EA','TTWO','RBLX','DKNG','SOFI','AFRM','PINS',
  'SNAP','SPOT','ZM','OKTA','TWLO','PATH','SOUN','IONQ','RGTI','SMR','OKLO',
  'CCJ','MP','FCX','NEM','VALE','RIO','BHP','CLF','NUE','AA','STX','NTAP',
  'FTNT','TEAM','WDAY','ADSK','CVX','GS','BAC','HD','PG','JNJ','UNH','PFE',
  'MRK','ABBV','NOW','INTU','TXN','ADI','DE','CMI','PCAR','DAL','UAL','CCL',
  'MAR','HLT','CMCSA','TMUS','CHTR','EBAY','ETSY','CHWY','CVNA','OPEN','Z',
  'AI','BBAI','QBTS','QUBT','NNE','LEU','UEC','DNN','UUUU','LAC','ALB','SQM',
  'GOLD','AEM','WPM','FNV','AG','HL','CDE','PAAS','MAG','FSM','SVM','BTG',
  'KGC','AU','HMY','GFI','X','STLD','CENX','ATI','CRS','HWM','APLD','NBIS',
  'HPE','ETN','GEV','RTX','EMR','ITW','MMM','AAL','RCL','U','DKNG','LC','UPST',
  'DOCU','RDFN','PSTG','ROP','FTV','ANSS','ANET','VRT','SMCI',
]);
const STABLECOINS = new Set(['USDC','FDUSD','DAI','TUSD','USDP','PYUSD','USDD','FRAX','LUSD','GUSD','BUSD','USD1','USDE']);
function isTokenized(sym) {
  if (!sym) return false;
  return TOKENIZED.has(sym) || /(3L|3S|5L|5S)$/.test(sym);
}
function isStablecoin(sym) { return STABLECOINS.has(sym); }

// ---- 1. Track record: score a recorded direction call after 24h ----
// call: {symbol, t (ms), price, bullish (0-100)}; direction = bullish>=50.
// Move within ±0.5% = FLAT (excluded from hit rate).
function scoreCall(call, priceNow, nowMs) {
  if (!call || !(call.price > 0) || !(priceNow > 0)) return { result: 'PENDING', movePct: null };
  const ageMs = (nowMs || Date.now()) - call.t;
  const movePct = +(((priceNow / call.price) - 1) * 100).toFixed(2);
  if (ageMs < 24 * 3600 * 1000) return { result: 'PENDING', movePct };
  if (Math.abs(movePct) <= 0.5) return { result: 'FLAT', movePct };
  const bullishCall = call.bullish >= 50;
  const rose = movePct > 0;
  return { result: bullishCall === rose ? 'HIT' : 'MISS', movePct };
}
// Calibration: group scored calls by the bullish % the tool stated and show
// how often price actually rose. Buckets with no calls report count 0.
function calibrationStats(calls) {
  const buckets = [
    { label: '70%+ bullish', min: 70, max: 101 },
    { label: '60–69% bullish', min: 60, max: 70 },
    { label: '50–59% bullish', min: 50, max: 60 },
    { label: '40–49% bullish', min: 40, max: 50 },
    { label: '30–39% bullish', min: 30, max: 40 },
    { label: 'Under 30% bullish', min: 0, max: 30 },
  ].map(b => ({ ...b, count: 0, rose: 0, fell: 0, flat: 0, rosePct: null }));
  let hits = 0, misses = 0, flats = 0, pending = 0;
  for (const c of calls || []) {
    if (!c.result || c.result === 'PENDING') { pending++; continue; }
    if (c.result === 'HIT') hits++; else if (c.result === 'MISS') misses++; else flats++;
    const b = buckets.find(x => c.bullish >= x.min && c.bullish < x.max);
    if (!b) continue;
    b.count++;
    if (c.movePct > 0.5) b.rose++; else if (c.movePct < -0.5) b.fell++; else b.flat++;
  }
  for (const b of buckets) {
    const decided = b.rose + b.fell;
    b.rosePct = decided ? Math.round((b.rose / decided) * 100) : null;
  }
  const decided = hits + misses;
  return {
    total: (calls || []).length, hits, misses, flats, pending,
    hitRatePct: decided ? Math.round((hits / decided) * 100) : null,
    buckets,
  };
}

// ---- 2. Revival early/late tag from 24h move at first appearance ----
function earlyLateTag(change24hAtFirstSeen) {
  if (change24hAtFirstSeen == null || !isFinite(change24hAtFirstSeen)) return 'UNKNOWN';
  return change24hAtFirstSeen > 10 ? 'LATE' : 'EARLY';
}
function sinceFirstSeenPct(firstPrice, priceNow) {
  if (!(firstPrice > 0) || !(priceNow > 0)) return null;
  return +(((priceNow / firstPrice) - 1) * 100).toFixed(2);
}

// ---- 5. Per-coin risk score from free public data ----
// Components (each 0-100, higher = riskier): FDV/market-cap overhang,
// locked supply share, thin liquidity (24h volume vs market cap),
// volatility (ATR % of price), funding extremity. Missing inputs are
// skipped and listed — never guessed. Holder concentration is NOT
// included: free public APIs do not provide it.
function riskScore(input) {
  const { fdv, marketCap, circulating, maxSupply, volume24h, atrPct, funding } = input || {};
  const components = [];
  const add = (name, score, detail) => components.push({ name, score: Math.round(_clampN(score, 0, 100)), detail });
  if (fdv > 0 && marketCap > 0) {
    const ratio = fdv / marketCap;
    add('FDV / market cap (unlock overhang)', (ratio - 1) * 45,
      `FDV is ${ratio.toFixed(2)}× market cap — future unlocks can dilute holders`);
  }
  if (circulating > 0 && maxSupply > 0) {
    const lockedPct = Math.max(0, (1 - circulating / maxSupply) * 100);
    add('Locked / unreleased supply', lockedPct,
      `${lockedPct.toFixed(1)}% of max supply is not yet circulating`);
  }
  if (volume24h >= 0 && marketCap > 0) {
    const liqPct = (volume24h / marketCap) * 100;
    add('Liquidity (24h volume vs market cap)', 100 - liqPct * 4,
      `24h volume is ${liqPct.toFixed(2)}% of market cap${liqPct < 2 ? ' — thin, exits can move price' : ''}`);
  }
  if (atrPct != null && isFinite(atrPct)) {
    add('Volatility (ATR % of price)', atrPct * 9,
      `Typical 4h swing is ${Number(atrPct).toFixed(2)}% of price`);
  }
  if (funding != null && isFinite(funding)) {
    const f8h = Math.abs(funding) * 100; // % per funding interval as reported
    add('Funding extremity', f8h * 350,
      `Funding ${f8h.toFixed(4)}% — ${f8h > 0.1 ? 'extremely crowded positioning' : f8h > 0.03 ? 'crowded positioning' : 'positioning looks normal'}`);
  }
  if (!components.length) return { score: null, label: 'Unknown', components,
    note: 'Not enough free public data to score risk for this coin.' };
  const score = Math.round(components.reduce((s, c) => s + c.score, 0) / components.length);
  const label = score >= 65 ? 'High' : score >= 40 ? 'Medium' : 'Low';
  return { score, label, components,
    note: 'Based only on free public data (supply, liquidity, volatility, funding). Holder concentration needs on-chain data that free APIs do not provide, so it is not included — check top wallets on a block explorer for that.' };
}

// ---- 8. Unlock summary from CoinGecko-shaped supply data ----
// No free API gives a reliable unlock *schedule* for most coins, so this
// only summarises circulating vs total/max and says so honestly.
function unlockInfo(f) {
  if (!f || !(f.circulatingSupply > 0)) {
    return { available: false,
      note: 'Unlock schedule not available in free public data for this coin — not invented. Check the project docs / token unlock calendars before trusting a pump.' };
  }
  const circ = f.circulatingSupply;
  const max = f.maxSupply > 0 ? f.maxSupply : (f.totalSupply > 0 ? f.totalSupply : null);
  const pctUnlocked = max ? +((circ / max) * 100).toFixed(1) : null;
  const fdvRatio = (f.fullyDilutedValuation > 0 && f.marketCap > 0)
    ? +(f.fullyDilutedValuation / f.marketCap).toFixed(2) : null;
  return {
    available: true, circulating: circ, total: f.totalSupply || null,
    max: f.maxSupply || null, pctUnlocked, fdvRatio,
    note: 'Free public data gives circulating vs total/max supply only — no reliable unlock dates/schedule, so none are shown. ' +
      (pctUnlocked != null && pctUnlocked < 50
        ? `Only ${pctUnlocked}% is circulating: large future unlocks are a dilution/dump risk.`
        : 'Most supply is already circulating, so unlock overhang is smaller.'),
  };
}

// ---- 4. Estimated liquidation clusters ----
// Free APIs do not publish real liquidation maps. This is a transparent
// estimate: if open interest were spread over common leverage tiers, the
// liquidation prices of those tiers sit roughly 1/leverage away from entry.
// Labelled as an estimate everywhere it is shown.
function liquidationClusters(price, openInterestUsdt) {
  if (!(price > 0)) return null;
  const tiers = [5, 10, 20, 25, 50];
  const weights = [0.15, 0.3, 0.3, 0.15, 0.1]; // assumed OI share per tier
  const mk = (dir) => tiers.map((lev, i) => ({
    leverage: lev,
    price: +(price * (dir > 0 ? 1 + 1 / lev : 1 - 1 / lev)).toPrecision(6),
    estUsdt: openInterestUsdt > 0 ? Math.round(openInterestUsdt * weights[i] / 2) : null,
  }));
  return {
    longLiquidationsBelow: mk(-1),   // longs get liquidated if price falls here
    shortLiquidationsAbove: mk(1),   // shorts get liquidated if price rises here
    note: 'Estimate only: free APIs do not publish real liquidation maps. Levels assume open interest spread over common leverage tiers (5×–50×), split evenly long/short. Real clusters differ.',
  };
}

// ---- 7. Paper trading P&L ----
function paperPnl(trade, priceNow) {
  if (!trade || !(trade.entry > 0) || !(priceNow > 0) || !(trade.sizeUsdt > 0)) return null;
  const lev = _clampN(+trade.leverage || 1, 1, 125);
  const movePct = ((priceNow / trade.entry) - 1) * 100;
  const dirMove = trade.side === 'short' ? -movePct : movePct;
  const pnlUsdt = trade.sizeUsdt * (dirMove / 100) * lev;
  // Isolated-margin style cap: cannot lose more than the margin posted.
  const capped = Math.max(pnlUsdt, -trade.sizeUsdt);
  return {
    movePct: +movePct.toFixed(2),
    pnlUsdt: +capped.toFixed(2),
    pnlPctOfMargin: +((capped / trade.sizeUsdt) * 100).toFixed(2),
    liquidated: pnlUsdt <= -trade.sizeUsdt,
  };
}
function paperStats(trades) {
  const closed = (trades || []).filter(t => t.closed && t.pnlUsdt != null);
  const wins = closed.filter(t => t.pnlUsdt > 0).length;
  return {
    open: (trades || []).filter(t => !t.closed).length,
    closed: closed.length, wins,
    winRatePct: closed.length ? Math.round((wins / closed.length) * 100) : null,
    totalPnlUsdt: +closed.reduce((s, t) => s + t.pnlUsdt, 0).toFixed(2),
  };
}

// ---- 6. Price alert trigger check ----
function alertTriggered(alert, priceNow) {
  if (!alert || alert.triggered || !(priceNow > 0) || !(alert.level > 0)) return false;
  return alert.dir === 'below' ? priceNow <= alert.level : priceNow >= alert.level;
}
function fundingExtreme(funding, thresholdPct) {
  if (funding == null || !isFinite(funding)) return false;
  return Math.abs(funding) * 100 >= (thresholdPct || 0.1);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    TOKENIZED, STABLECOINS, isTokenized, isStablecoin,
    scoreCall, calibrationStats, earlyLateTag, sinceFirstSeenPct,
    riskScore, unlockInfo, liquidationClusters, paperPnl, paperStats,
    alertTriggered, fundingExtreme,
  };
}

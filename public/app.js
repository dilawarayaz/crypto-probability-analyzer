'use strict';
/* Crypto Probability Analyzer — static GitHub Pages version.
   Runs entirely in the browser: live public data fetched with fetch(), no API
   keys, no server. Indicator/analysis logic ported from lib/indicators.js and
   lib/analysis.js in this repo. Analysis only, not financial advice. */

// ---- Indicators (ported from lib/indicators.js) ----
const avg=a=>a.reduce((s,x)=>s+x,0)/(a.length||1);
function emaSeries(v,p){const k=2/(p+1);let e=v[0];return v.map(x=>e=x*k+e*(1-k));}
const last=a=>a[a.length-1];
function rsi(c,p=14){if(c.length<p+1)return 50;let g=0,l=0;for(let i=c.length-p;i<c.length;i++){const d=c[i]-c[i-1];if(d>0)g+=d;else l-=d;}if(l===0)return 100;const rs=(g/p)/(l/p);return 100-100/(1+rs);}
function atr(candles,p=14){const trs=[];for(let i=1;i<candles.length;i++){const c=candles[i],pc=candles[i-1].c;trs.push(Math.max(c.h-c.l,Math.abs(c.h-pc),Math.abs(c.l-pc)));}return avg(trs.slice(-p));}
function macd(c){const f=emaSeries(c,12),s=emaSeries(c,26);const line=f.map((x,i)=>x-s[i]);const sig=emaSeries(line,9);return{macd:last(line),signal:last(sig),hist:last(line)-last(sig)};}
function bollinger(c,p=20){const s=c.slice(-p),m=avg(s);const sd=Math.sqrt(avg(s.map(x=>(x-m)**2)));return{mid:m,upper:m+2*sd,lower:m-2*sd,pctB:sd?(last(c)-(m-2*sd))/(4*sd):0.5};}
function stochastic(candles,p=14){const s=candles.slice(-p);const hh=Math.max(...s.map(x=>x.h)),ll=Math.min(...s.map(x=>x.l));const k=hh===ll?50:100*(last(candles).c-ll)/(hh-ll);const ks=[];for(let i=Math.max(0,candles.length-5);i<candles.length;i++){const w=candles.slice(Math.max(0,i-p+1),i+1);const h=Math.max(...w.map(x=>x.h)),l=Math.min(...w.map(x=>x.l));ks.push(h===l?50:100*(candles[i].c-l)/(h-l));}return{k,d:avg(ks.slice(-3))};}
function adx(candles,p=14){let tr=0,pdm=0,mdm=0;const s=candles.slice(-p-1);for(let i=1;i<s.length;i++){const up=s[i].h-s[i-1].h,dn=s[i-1].l-s[i].l;pdm+=up>dn&&up>0?up:0;mdm+=dn>up&&dn>0?dn:0;tr+=Math.max(s[i].h-s[i].l,Math.abs(s[i].h-s[i-1].c),Math.abs(s[i].l-s[i-1].c));}const pdi=tr?100*pdm/tr:0,mdi=tr?100*mdm/tr:0;const dx=(pdi+mdi)?100*Math.abs(pdi-mdi)/(pdi+mdi):0;return{adx:dx,plusDI:pdi,minusDI:mdi};}
function vwap(candles){let pv=0,v=0;for(const c of candles.slice(-50)){const tp=(c.h+c.l+c.c)/3;pv+=tp*(c.quoteVolume||c.volume*c.c);v+=(c.quoteVolume||c.volume*c.c);}return v?pv/v:last(candles).c;}
function obv(candles){let o=0;const series=[0];for(let i=1;i<candles.length;i++){o+=candles[i].c>candles[i-1].c?candles[i].volume:candles[i].c<candles[i-1].c?-candles[i].volume:0;series.push(o);}return{value:o,ema:last(emaSeries(series,20))};}
function ichimoku(candles){const mid=(n)=>{const s=candles.slice(-n);return (Math.max(...s.map(x=>x.h))+Math.min(...s.map(x=>x.l)))/2;};return{tenkan:mid(9),kijun:mid(26)};}
function divergence(candles){const c=candles.map(x=>x.c);const rNow=rsi(c),rPrev=rsi(c.slice(0,-10));const pNow=last(c),pPrev=c[c.length-11]||pNow;if(pNow<pPrev&&rNow>rPrev+3)return'bullish';if(pNow>pPrev&&rNow<rPrev-3)return'bearish';return'none';}
function candlePattern(candles){const c=last(candles),p=candles[candles.length-2];if(!p)return'none';const body=Math.abs(c.c-c.o),range=c.h-c.l||1e-12;const upper=c.h-Math.max(c.c,c.o),lower=Math.min(c.c,c.o)-c.l;if(body/range<0.1)return'doji';if(c.c>c.o&&p.c<p.o&&c.c>=p.o&&c.o<=p.c)return'bullish engulfing';if(c.c<c.o&&p.c>p.o&&c.c<=p.o&&c.o>=p.c)return'bearish engulfing';if(lower>2*body&&upper<body)return'hammer';if(upper>2*body&&lower<body)return'shooting star';return'none';}
// Strong S/R: swing highs/lows clustered within 0.5 ATR, touches >= 2
function strongLevels(candles){const a=atr(candles)||last(candles).c*0.01;const pts=[];for(let i=2;i<candles.length-2;i++){const c=candles[i];if(c.h>=candles[i-1].h&&c.h>=candles[i+1].h&&c.h>=candles[i-2].h&&c.h>=candles[i+2].h)pts.push({price:c.h,type:'resistance'});if(c.l<=candles[i-1].l&&c.l<=candles[i+1].l&&c.l<=candles[i-2].l&&c.l<=candles[i+2].l)pts.push({price:c.l,type:'support'});}const clusters=[];for(const pt of pts){const cl=clusters.find(x=>x.type===pt.type&&Math.abs(x.price-pt.price)<=0.5*a);if(cl){cl.touches++;cl.price=(cl.price*(cl.touches-1)+pt.price)/cl.touches;}else clusters.push({price:pt.price,type:pt.type,touches:1});}return clusters.filter(x=>x.touches>=2).sort((x,y)=>x.price-y.price);}
const I={avg,emaSeries,last,rsi,atr,macd,bollinger,stochastic,adx,vwap,obv,ichimoku,divergence,candlePattern,strongLevels};

// ---- Analysis (ported from lib/analysis.js) ----
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function analyzeCandles(candles,opts={}){
  const closes=candles.map(c=>c.c),price=I.last(closes),a=I.atr(candles)||price*0.01;
  const ema7=I.last(I.emaSeries(closes,7)),ema25=I.last(I.emaSeries(closes,25)),ema99=I.last(I.emaSeries(closes,99));
  const r=I.rsi(closes),m=I.macd(closes),bb=I.bollinger(closes),st=I.stochastic(candles),ad=I.adx(candles);
  const vw=I.vwap(candles),ob=I.obv(candles),ich=I.ichimoku(candles),div=I.divergence(candles),pat=I.candlePattern(candles);
  const vols=candles.map(c=>c.quoteVolume||c.volume*c.c);
  const volNow=I.avg(vols.slice(-5)),volPrev=I.avg(vols.slice(-25,-5))||volNow;
  const volTrend=volPrev?(volNow/volPrev-1)*100:0;
  const mom=closes.length>10?(price/closes[closes.length-11]-1)*100:0;
  const levels=I.strongLevels(candles);
  const sup=[...levels].filter(l=>l.price<price).pop(),res=levels.find(l=>l.price>price);
  const funding=opts.funding??null;
  const S=[];const W=opts.weights||{};const add=(name,vote,weight,detail)=>S.push({name,vote:clamp(vote,-1,1),weight:weight*(W[name]!=null?W[name]:1),detail});
  add('EMA trend',(price>ema7?0.4:price<ema7?-0.4:0)+(ema7>ema25?0.3:-0.3)+(price>ema99?0.3:-0.3),3,`Price vs EMA7/25/99: ${ema7.toPrecision(5)} / ${ema25.toPrecision(5)} / ${ema99.toPrecision(5)}`);
  add('RSI',r>70?-0.6:r>55?0.5:r<30?0.6:r<45?-0.5:0.1,2,`RSI ${r.toFixed(1)}${r>70?' (overbought)':r<30?' (oversold)':''}`);
  add('MACD',m.hist>0?0.7:-0.7,2,`MACD histogram ${m.hist>0?'positive':'negative'}`);
  add('Momentum',clamp(mom/10,-1,1),1.5,`10-candle momentum ${mom.toFixed(2)}%`);
  add('Volume trend',clamp(volTrend/100,-1,1)*(mom>=0?1:-1),1.5,`Recent volume ${volTrend>=0?'+':''}${volTrend.toFixed(0)}% vs earlier average`);
  add('Bollinger Bands',bb.pctB>1?-0.6:bb.pctB<0?0.6:clamp((bb.pctB-0.5)*1.2,-0.6,0.6),1,`%B ${bb.pctB.toFixed(2)}`);
  if(funding!==null)add('Funding rate',funding>0.001?-0.8:funding>0.0003?-0.4:funding<-0.0003?0.5:0.1,1.5,`Funding ${(funding*100).toFixed(4)}%${funding>0.0003?' — longs crowded, paying shorts':''}`);
  add('ADX trend strength',(ad.plusDI>ad.minusDI?1:-1)*clamp(ad.adx/40,0.1,1),2,`ADX ${ad.adx.toFixed(1)}, +DI ${ad.plusDI.toFixed(1)} / -DI ${ad.minusDI.toFixed(1)}`);
  add('Stochastic',st.k>80?-0.6:st.k<20?0.6:st.k>st.d?0.4:-0.4,1,`Stochastic %K ${st.k.toFixed(1)}, %D ${st.d.toFixed(1)}`);
  add('VWAP position',price>vw?0.6:-0.6,1.5,`Price ${(((price-vw)/vw)*100).toFixed(2)}% vs VWAP`);
  add('OBV money flow',ob.value>ob.ema?0.6:-0.6,1.5,ob.value>ob.ema?'OBV above its average — buying pressure':'OBV below its average — selling pressure');
  add('Ichimoku',ich.tenkan>ich.kijun?0.6:-0.6,1.5,`Tenkan ${ich.tenkan>ich.kijun?'above':'below'} Kijun`);
  add('RSI divergence',div==='bullish'?0.8:div==='bearish'?-0.8:0,1.5,div==='none'?'No RSI divergence':`${div} RSI divergence`);
  const patVote=/bullish|hammer/.test(pat)?0.7:/bearish|shooting/.test(pat)?-0.7:0;
  add('Candlestick pattern',patVote,1,`Latest pattern: ${pat}`);
  let srVote=0,srDetail='No strong level nearby';
  if(sup&&res){const dS=(price-sup.price)/a,dR=(res.price-price)/a;srVote=clamp((dS-dR)/4,-0.6,0.6);srDetail=`Support ${sup.price.toPrecision(5)} (${sup.touches} touches, ${dS.toFixed(2)} ATR away), resistance ${res.price.toPrecision(5)} (${res.touches} touches, ${dR.toFixed(2)} ATR away)`;}
  else if(sup){srDetail=`Nearest strong support ${sup.price.toPrecision(5)} (${sup.touches} touches)`;srVote=0.2;}
  else if(res){srDetail=`Nearest strong resistance ${res.price.toPrecision(5)} (${res.touches} touches)`;srVote=-0.2;}
  add('Support/resistance proximity',srVote,1.5,srDetail);
  const wsum=S.reduce((s,x)=>s+x.weight,0),score=S.reduce((s,x)=>s+x.vote*x.weight,0)/wsum;
  const bullish=Math.round(clamp(50+score*45,5,95));
  // Probability ladder: strong levels first, filled with ATR steps; chance decays with distance, tilted by score
  function ladder(dir){const out=[];const lv=levels.filter(l=>(dir>0?l.price>price:l.price<price)&&Math.abs(l.price-price)<=6*a).sort((x,y)=>dir>0?x.price-y.price:y.price-x.price);
    for(const l of lv.slice(0,4))out.push({price:l.price,touches:l.touches});
    let step=1;while(out.length<4){const p=price+dir*a*step*1.5;if(!out.some(o=>Math.abs(o.price-p)<0.4*a))out.push({price:p,touches:0});step++;}
    out.sort((x,y)=>dir>0?x.price-y.price:y.price-x.price);
    return out.slice(0,4).map(o=>{const dist=Math.abs(o.price-price)/a;const base=88*Math.exp(-0.45*dist);const tilt=1+dir*score*0.35;return{price:o.price,touches:o.touches,chance:Math.round(clamp(base*tilt,3,95))};});}
  return{price,bullish,bearish:100-bullish,score,atr:a,rsi:r,adx:ad.adx,stochK:st.k,vwapDistPct:((price-vw)/vw)*100,
    ema7,ema25,ema99,funding,volTrendPct:volTrend,signals:S,levels,
    nearestSupport:sup||null,nearestResistance:res||null,ladderUp:ladder(1),ladderDown:ladder(-1)};
}
// Level Watch state for one coin on closed 4h candles
function levelState(candles){
  const closed=candles.slice(0,-1); // drop still-forming candle
  if(closed.length<30)return null;
  const price=I.last(closed).c,a=I.atr(closed)||price*0.01,levels=I.strongLevels(closed);
  const vols=closed.map(c=>c.quoteVolume||c.volume*c.c);
  const avgVol=I.avg(vols.slice(-21,-1))||1,lastVol=I.last(vols),volMult=lastVol/avgVol;
  const prev=I.last(closed.slice(0,-1)).c;
  const states=[];
  for(const l of levels){
    const dist=(price-l.price)/a; // + above level, - below
    const wasAbove=prev>=l.price,isAbove=price>=l.price;
    if(l.type==='resistance'&&!wasAbove&&dist>=0.25)states.push({kind:'resistance_break',level:l,distanceAtr:dist,volMult,volumeConfirmed:volMult>=1.5});
    else if(l.type==='support'&&wasAbove&&dist<=-0.25)states.push({kind:'support_break',level:l,distanceAtr:dist,volMult,volumeConfirmed:volMult>=1.5});
    else if(Math.abs(dist)<=0.8&&((l.type==='support'&&isAbove)||(l.type==='resistance'&&!isAbove)))
      states.push({kind:l.type==='support'?'near_support':'near_resistance',level:l,distanceAtr:dist,volMult,volumeConfirmed:volMult>=1.5});
    else if(Math.abs(dist)<=0.8&&((l.type==='resistance'&&isAbove)||(l.type==='support'&&!isAbove)))
      states.push({kind:l.type==='resistance'?'resistance_retest':'support_retest',level:l,distanceAtr:dist,volMult,volumeConfirmed:volMult>=1.5});
  }
  // keep the closest state per kind
  const byKind={};for(const s of states){if(!byKind[s.kind]||Math.abs(s.distanceAtr)<Math.abs(byKind[s.kind].distanceAtr))byKind[s.kind]=s;}
  return{price,atr:a,states:Object.values(byKind)};
}


// ---- Data layer (browser fetch, no API keys) ----
// Perpetuals + funding: Gate.io public USDT perpetual API (Access-Control-Allow-Origin: *,
// verified with a github.io Origin). Mirrors the Binance perp universe; Binance futures
// API is geo-blocked in some regions (HTTP 451) and sends no CORS header there.
// Spot: Binance public data API (data-api.binance.vision, CORS *), Gate.io spot fallback.
const GATE='https://api.gateio.ws/api/v4';
const DENYLIST=new Set(['NVDA','NVDAB','TSLA','TSLAB','SPY','QQQ','COIN','MSTR','MSTRB','SOXL','SKHYNIX','OPENAI','WDC','AAPL','MSFT','AMZN','GOOGL','GOOG','META','AMD','INTC','NFLX','BABA','XAU','XAG','WTI','BRENT','USOIL','UKOIL','NATGAS','SPX','NDX','DJI','VIX','EUR','GBP','JPY','SOXS','CL','BZ','MU','EWY','SPCX','SKHY','SNDK','DRAM','ITA','MRVL','HOOD','TQQQ','TQQQX','SQQQ','PLTR','AVGO','ORCL','SMCI','SAMSUNG','GOOGLB','TSM','NAS100','SNPS','APP','MRNA','COHR','GLW','VKTX','UVXY','BB','CRCL','RDDT','SHOP','UBER','ABNB','PYPL','MARA','RIOT','IREN','CRWV','ARM','DELL','ANET','VRT','LMT','XOM','JPM','WMT','COST','LLY','CRM','ADBE','AMAT','LRCX','KLAC','ASML','QCOM','DDOG','SNOW','MDB','NET','CRWD','PANW','ZS','CDNS','CAT','HON','GE','BA','DIS','VZ','EA','TTWO','RBLX','DKNG','SOFI','AFRM','PINS','SNAP','SPOT','ZM','OKTA','TWLO','PATH','SOUN','IONQ','RGTI','SMR','OKLO','CCJ','MP','FCX','NEM','VALE','RIO','BHP','CLF','NUE','AA','STX','NTAP','FTNT','TEAM','WDAY','ADSK','CVX','GS','BAC','HD','PG','JNJ','UNH','PFE','MRK','ABBV','NOW','INTU','TXN','ADI','DE','CMI','PCAR','DAL','UAL','CCL','MAR','HLT','CMCSA','TMUS','CHTR','EBAY','ETSY','CHWY','CVNA','OPEN','AI','BBAI','QBTS','QUBT','NNE','LEU','UEC','DNN','UUUU','LAC','ALB','SQM','GOLD','AEM','WPM','FNV','AG','HL','CDE','PAAS','MAG','FSM','SVM','BTG','KGC','AU','HMY','GFI','STLD','CENX','ATI','CRS','HWM','APLD','NBIS','HPE','ETN','GEV','RTX','EMR','ITW','MMM','AAL','RCL','LC','UPST','DOCU','RDFN','PSTG','ROP','FTV','ANSS']);
const STABLES=new Set(['USDC','FDUSD','DAI','TUSD','USDP','PYUSD','USDD','FRAX','LUSD','GUSD','BUSD','USD1','USDE']);
const isDenied=sym=>DENYLIST.has(sym)||STABLES.has(sym)||/(3L|3S|5L|5S)$/.test(sym);
async function getJSON(url){const r=await fetch(url);if(!r.ok)throw new Error(r.status+' '+url);return r.json();}
const _cache=new Map();
async function cached(key,ttl,fn){const hit=_cache.get(key);if(hit&&Date.now()-hit.t<ttl)return hit.v;const v=await fn();_cache.set(key,{t:Date.now(),v});return v;}
async function perpTickers(){return cached('perp',60000,async()=>{
  const rows=await getJSON(`${GATE}/futures/usdt/tickers`);const out={};
  for(const r of rows){const sym=r.contract.replace(/_USDT$/,'');
    out[sym]={symbol:sym,price:+r.last,change24h:+r.change_percentage,usdtVolume:+r.volume_24h_quote,coinVolume:+r.volume_24h_base,funding:+r.funding_rate,perp:true,denied:isDenied(sym),tokenized:DENYLIST.has(sym)};}
  return out;});}
async function spotTickers(){return cached('spot',60000,async()=>{
  try{const rows=await getJSON('https://data-api.binance.vision/api/v3/ticker/24hr');const out={};
    for(const r of rows){if(!r.symbol.endsWith('USDT'))continue;const sym=r.symbol.slice(0,-4);
      out[sym]={symbol:sym,price:+r.lastPrice,change24h:+r.priceChangePercent,usdtVolume:+r.quoteVolume,coinVolume:+r.volume,spot:true,spotSource:'Binance',denied:isDenied(sym),tokenized:DENYLIST.has(sym)};}
    if(Object.keys(out).length>50)return out;throw new Error('empty');
  }catch(e){const rows=await getJSON(`${GATE}/spot/tickers`);const out={};
    for(const r of rows){if(!r.currency_pair.endsWith('_USDT'))continue;const sym=r.currency_pair.slice(0,-5);
      out[sym]={symbol:sym,price:+r.last,change24h:+r.change_percentage,usdtVolume:+r.quote_volume,coinVolume:+r.base_volume,spot:true,spotSource:'Gate.io (Binance unreachable from this region)',denied:isDenied(sym),tokenized:DENYLIST.has(sym)};}
    return out;}});}
async function allCoins(includeDenied){const [perp,spot]=await Promise.all([perpTickers(),spotTickers()]);const map={};
  for(const s of Object.values(spot))map[s.symbol]={...s,spotVolume:s.usdtVolume,spotChange24h:s.change24h,spotCoinVolume:s.coinVolume};
  for(const p of Object.values(perp)){const prev=map[p.symbol]||{};
    map[p.symbol]={...prev,...p,spot:!!prev.spot,perp:true,perpVolume:p.usdtVolume,perpChange24h:p.change24h,
      spotVolume:prev.spotVolume??null,spotChange24h:prev.spotChange24h??null,spotCoinVolume:prev.spotCoinVolume??null,
      spotSource:prev.spotSource||null,denied:!!(p.denied||prev.denied),tokenized:!!(p.tokenized||prev.tokenized)};}
  // Tokenized stocks / stables / leveraged tokens are excluded everywhere by
  // default; the Revival tab can opt in with its toggle (includeDenied=true).
  return Object.values(map).filter(c=>c.price>0&&(includeDenied||!c.denied)).sort((a,b)=>(b.usdtVolume||0)-(a.usdtVolume||0));}
async function coinsData(){return{coins:await allCoins(),note:'Binance spot USDT pairs via Binance public data API (Gate.io spot fallback where Binance is unreachable) plus USDT perpetuals mirrored via Gate.io, fetched live in your browser. Stock/index/commodity contracts filtered by denylist — a few can still slip through.'};}
async function candles(symbol,interval,limit=200){
  try{const rows=await getJSON(`${GATE}/futures/usdt/candlesticks?contract=${symbol}_USDT&interval=${interval}&limit=${limit}`);
    if(Array.isArray(rows)&&rows.length>=30)return{source:'Gate.io USDT perpetual',candles:rows.map(r=>({t:r.t,o:+r.o,h:+r.h,l:+r.l,c:+r.c,volume:+r.v,quoteVolume:+r.sum}))};}
  catch(e){/* fall through to spot */}
  const rows=await getJSON(`${GATE}/spot/candlesticks?currency_pair=${symbol}_USDT&interval=${interval}&limit=${limit}`);
  return{source:'Gate.io spot',candles:rows.map(r=>({t:+r[0],quoteVolume:+r[1],c:+r[2],h:+r[3],l:+r[4],o:+r[5],volume:+r[6]}))};
}
async function analyzeSymbol(symbol,tf='4h'){
  const resolved=await resolveSymbol(symbol);symbol=resolved.symbol;
  const coins=resolved.coins;const meta=coins.find(c=>c.symbol===symbol)||null;
  const main=await candles(symbol,tf);
  const result=analyzeCandles(main.candles,{funding:meta?meta.funding:null,weights:DEFAULT_INDICATOR_WEIGHTS});
  const timeframes={};
  await Promise.all(['15m','1h','4h','1d'].map(async t=>{try{const d=t===tf?main:await candles(symbol,t,150);
    const r=analyzeCandles(d.candles,{funding:meta?meta.funding:null,weights:DEFAULT_INDICATOR_WEIGHTS});timeframes[t]={bullish:r.bullish,bearish:r.bearish,rsi:r.rsi};}catch(e){}}));
  const tfVals=Object.values(timeframes).map(x=>x.bullish);
  if(tfVals.length){const agree=tfVals.filter(v=>(v>=50)===(result.bullish>=50)).length;
    result.signals.push({name:'Multi-timeframe agreement',vote:(agree/tfVals.length-0.5)*2*(result.bullish>=50?1:-1),weight:2,
      detail:Object.entries(timeframes).map(([t,v])=>`${t} ${v.bullish}% bullish`).join(' · ')});}
  // Accuracy layer: daily trend, BTC regime, calibration, ML, NO-TRADE verdict.
  // The verdict is based on the CALIBRATED probability (what historically
  // happened at this raw score), not the raw score itself — the 11-month
  // backtest showed the raw score ran contrarian at a 24h horizon.
  let trend=null,regime=null;
  try{const d=await candles(symbol,'1d',365);trend=trendFromDaily(d.candles);}catch(e){}
  try{const b=symbol==='BTC'?null:await candles('BTC','1d',365);
    regime=regimeFromBtc(b?b.candles:(await candles('BTC','1d',365)).candles);}catch(e){}
  const calibration=calibratedProbability(result.bullish,loadBacktestCalibration());
  const mtf=mtfAlignment(timeframes,calibration.calibrated);
  let derivativesAdj=null;
  try{const dv=await derivativesData(symbol);
    derivativesAdj=derivativesAdjustment({funding:meta?meta.funding:null,
      oiChange24hPct:dv.oiChange24hPct,longShortRatio:dv.longShortRatio,
      bullish:calibration.calibrated});}catch(e){}
  const verdict=signalVerdict({bullish:calibration.calibrated,signals:result.signals,trend,regime,mtf,
    derivativesPoints:derivativesAdj?derivativesAdj.points:0});
  const votes=Object.fromEntries(result.signals.map(x=>[x.name,x.vote]));
  const ml=mlPredict(loadBacktestMl(),votes);
  return{symbol,timeframe:tf,source:main.source,meta,...result,timeframes,
    trend,regime,mtf,calibration,verdict,ml,derivativesAdj,
    disclaimer:'Indicator-based estimate only. Analysis only, demo trading only, not financial advice.'};
}
async function scanPool(n=36){const coins=await allCoins();const top=coins.slice(0,n);
  const movers=[...coins].sort((a,b)=>Math.abs(b.change24h)-Math.abs(a.change24h)).slice(0,12);
  const seen=new Set(),pool=[];for(const c of[...top,...movers])if(!seen.has(c.symbol)){seen.add(c.symbol);pool.push(c);}return pool;}
async function mapLimit(items,limit,fn){const out=[];let i=0;await Promise.all(Array.from({length:limit},async()=>{while(i<items.length){const idx=i++;try{out[idx]=await fn(items[idx]);}catch(e){out[idx]=null;}}}));return out.filter(Boolean);}
async function marketScan(){const pool=await scanPool(36);
  const rows=await mapLimit(pool,6,async c=>{const d=await candles(c.symbol,'4h',150);
    const r=analyzeCandles(d.candles,{funding:c.funding});
    const reasons=r.signals.filter(s=>Math.abs(s.vote)>=0.5).slice(0,4).map(s=>s.detail);
    return{symbol:c.symbol,price:c.price,change24h:c.change24h,usdtVolume:c.usdtVolume,coinVolume:c.coinVolume,
      funding:c.funding,bullish:r.bullish,bearish:r.bearish,rsi:r.rsi,reasons};});
  // Buying guard: a coin deep in the red over 24h is not a buying candidate,
  // however strong its indicator score (avoids falling-knife entries).
  const buying=rows.filter(r=>r.bullish>=58&&(r.change24h==null||r.change24h>=-15)).sort((a,b)=>b.bullish-a.bullish).slice(0,15);
  // Selling pressure = bearish readings. Overbought RSI / crowded-long funding
  // only count when the overall reading is at least mildly bearish — on their
  // own they admitted the strongest bullish leaders into this list.
  const selling=rows.filter(r=>r.bearish>=58||(r.bearish>=45&&(r.rsi>=72||(r.funding!==null&&r.funding>0.0005)))).sort((a,b)=>b.bearish-a.bearish).slice(0,15);
  return{buying,selling,scanned:rows.length,note:'Live 4h scan of most-traded coins and biggest movers, computed in your browser. Estimates only, not financial advice.'};}
const marketScanCached=()=>cached('scan',120000,marketScan);
async function levelWatchRaw(){const pool=await scanPool(36);
  // include watchlist coins in the scan pool
  try{const watch=JSON.parse(localStorage.getItem('watchlist')||'[]');
    const coins=await allCoins();
    for(const s of watch)if(!pool.some(c=>c.symbol===s)){const c=coins.find(x=>x.symbol===s);if(c)pool.push(c);}}catch(e){}
  const rows=await mapLimit(pool,6,async c=>{const d=await candles(c.symbol,'4h',200);
    const st=levelState(d.candles);if(!st||!st.states.length)return null;
    const r=analyzeCandles(d.candles,{funding:c.funding});
    return{symbol:c.symbol,price:st.price,change24h:c.change24h,bullish:r.bullish,bearish:r.bearish,rsi:r.rsi,funding:c.funding,
      states:st.states.map(s=>({kind:s.kind,levelPrice:s.level.price,levelType:s.level.type,touches:s.level.touches,
        distanceAtr:+s.distanceAtr.toFixed(2),volumeMultiple:+s.volMult.toFixed(2),volumeConfirmed:s.volumeConfirmed}))};});
  const groups={justBroke:[],retesting:[],nearLevel:[]};
  for(const row of rows)for(const s of row.states){const item={...row,state:s};delete item.states;
    if(s.kind.endsWith('_break'))groups.justBroke.push(item);
    else if(s.kind.endsWith('_retest'))groups.retesting.push(item);
    else groups.nearLevel.push(item);}
  return{...groups,scanned:pool.length,
    rules:'Strong level = tested at least twice. Break = closed 4h candle at least 0.25 ATR beyond the level. Volume confirmed = at least 1.5x the 20-candle average. Near = within 0.8 ATR.'};}
const levelWatch=()=>cached('levels',120000,levelWatchRaw);

// ---- Dead Coin Revival / Top Gainers (same logic as lib/revival.js) ----
const _clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const _median=a=>{if(!a.length)return 0;const s=[...a].sort((x,y)=>x-y);return s[Math.floor(s.length/2)];};
function revivalCandidates(coins,n=48){
  const liquid=coins.filter(c=>c.price>0&&(c.usdtVolume||0)>=50000&&c.change24h!=null);
  const byGain=[...liquid].sort((a,b)=>b.change24h-a.change24h);
  const gainRank=new Map(byGain.map((c,i)=>[c.symbol,i+1]));
  return{pool:byGain.filter(c=>c.change24h>=3).slice(0,n),gainRank};
}
function scoreRevival(coin,candles,gainRank){
  if(!candles||candles.length<35)return null;
  const qv=candles.map(c=>c.quoteVolume||c.volume*c.c);
  const prior=qv.slice(-32,-2);
  const priorAvgDailyVolume=avg(prior),priorMedianDailyVolume=_median(prior);
  const base=Math.max(priorMedianDailyVolume,priorAvgDailyVolume*0.5,1);
  const volumeMultiple=(coin.usdtVolume||0)/base;
  const closes=candles.map(c=>c.c);
  const flatBase=closes[closes.length-32]||closes[0];
  const prior30dChangePct=flatBase?(closes[closes.length-3]/flatBase-1)*100:0;
  const priorRange=candles.slice(-32,-2);
  const priorHigh=Math.max(...priorRange.map(c=>c.h)),priorLow=Math.min(...priorRange.map(c=>c.l));
  const priorRangePct=priorLow?(priorHigh/priorLow-1)*100:0;
  const recentHigh=Math.max(...candles.map(c=>c.h));
  const highBeforeToday=Math.max(...candles.slice(0,-1).map(c=>c.h));
  const price=coin.price;
  const distanceToRecentHighPct=recentHigh?(price/recentHigh-1)*100:0;
  const isNewRecentHigh=price>=highBeforeToday*0.999;
  const nearRecentHigh=distanceToRecentHighPct>=-5;
  const wasQuiet=priorAvgDailyVolume<1000000;
  const wasFlat=Math.abs(prior30dChangePct)<25&&priorRangePct<60;
  const volScore=_clamp(Math.log2(Math.max(volumeMultiple,1))/4,0,1)*35;
  const gainScore=_clamp((coin.change24h||0)/40,0,1)*25;
  const quietScore=(wasQuiet?_clamp(1-Math.log10(Math.max(priorAvgDailyVolume,1000)/1000)/3,0.25,1):0.1)*15;
  const flatScore=(wasFlat?_clamp(1-Math.abs(prior30dChangePct)/50,0.3,1):0.15)*10;
  const highScore=(isNewRecentHigh?1:nearRecentHigh?0.75:_clamp(1+distanceToRecentHighPct/50,0,0.6))*15;
  const revivalScore=Math.round(volScore+gainScore+quietScore+flatScore+highScore);
  const reasons=[];
  if(volumeMultiple>=2)reasons.push(`Volume ${volumeMultiple.toFixed(1)}x its prior ~30-day daily average`);
  if(coin.change24h>=5)reasons.push(`Up ${coin.change24h.toFixed(1)}% in 24h (gainer rank #${gainRank||'—'})`);
  if(wasQuiet)reasons.push(`Was quiet before: ~$${Math.round(priorAvgDailyVolume).toLocaleString()} average daily volume`);
  if(wasFlat)reasons.push(`Was flat before: ${prior30dChangePct>=0?'+':''}${prior30dChangePct.toFixed(1)}% in the prior ~30 days`);
  if(isNewRecentHigh)reasons.push(`At/above its recent high (${candles.length}-day candle history — not a verified all-time high)`);
  else if(nearRecentHigh)reasons.push(`Near its recent high (${Math.abs(distanceToRecentHighPct).toFixed(1)}% below, ${candles.length}-day history)`);
  return{symbol:coin.symbol,price,change24h:coin.change24h,gainRank:gainRank||null,
    usdtVolume:coin.usdtVolume,coinVolume:coin.coinVolume,funding:coin.funding??null,perp:!!coin.perp,spot:!!coin.spot,
    volumeMultiple:+volumeMultiple.toFixed(2),priorAvgDailyVolume:Math.round(priorAvgDailyVolume),
    prior30dChangePct:+prior30dChangePct.toFixed(2),recentHigh,
    distanceToRecentHighPct:+distanceToRecentHighPct.toFixed(2),isNewRecentHigh,nearRecentHigh,wasQuiet,wasFlat,
    revivalScore,reasons,alertWorthy:revivalScore>=60||((coin.change24h||0)>=15&&volumeMultiple>=3)};
}

/* Early activity: dead/quiet coins waking up BEFORE the gainers page.
   Same logic as lib/revival.js. Whale-size = volume proxy only, public APIs
   do not identify wallets. */
function earlyCandidates(coins,nowMs=Date.now()){
  const liquid=coins.filter(c=>c.price>0&&(c.usdtVolume||0)>=20000&&c.change24h!=null);
  const byGain=[...coins.filter(c=>c.price>0&&(c.usdtVolume||0)>=50000&&c.change24h!=null)]
    .sort((a,b)=>b.change24h-a.change24h);
  const gainRank=new Map(byGain.map((c,i)=>[c.symbol,i+1]));
  const modest=liquid.filter(c=>c.change24h>=0.5&&c.change24h<=12&&(c.usdtVolume||0)>=50000)
    .sort((a,b)=>b.change24h-a.change24h).slice(0,40);
  const quietBand=liquid.filter(c=>(c.usdtVolume||0)<=5000000&&c.change24h>=-5&&c.change24h<=10)
    .sort((a,b)=>(b.usdtVolume||0)-(a.usdtVolume||0)).slice(0,40);
  const dead=liquid.filter(c=>(c.usdtVolume||0)<=1000000&&Math.abs(c.change24h)<5)
    .sort((a,b)=>a.symbol.localeCompare(b.symbol));
  const offset=dead.length?(Math.floor(nowMs/600000)*32)%dead.length:0; // rotate every 10-min check
  const rotating=dead.slice(offset,offset+32);
  const seen=new Set(),pool=[];
  for(const c of[...modest,...quietBand,...rotating])
    if(!seen.has(c.symbol)){seen.add(c.symbol);pool.push(c);}
  return{pool,gainRank,deadListed:dead.length};
}
function scoreEarly(coin,candles,gainRank){
  if(!candles||candles.length<40)return null;
  const qv=candles.map(c=>c.quoteVolume||c.volume*c.c);
  const closed=candles.slice(0,-1),cqv=qv.slice(0,-1);
  const prior=cqv.slice(-84,-4);
  if(prior.length<24)return null;
  // Minimum credible baseline: below ~$100 per 15m candle the "multiple" is
  // dust noise (a $96 candle on a $1 baseline printed as an 86,421x spike).
  const base=Math.max(_median(prior),avg(prior)*0.5,100);
  const lastClosed=cqv[cqv.length-1],forming=qv[qv.length-1];
  const peakCandle=Math.max(lastClosed,forming);
  const spike=peakCandle/base,spikeClosed=lastClosed/base,spikeForming=forming/base;
  const recent3=cqv.slice(-3).reduce((s,x)=>s+x,0),prior3=cqv.slice(-6,-3).reduce((s,x)=>s+x,0);
  const acceleration=prior3>0?recent3/prior3:0;
  const priorDailyEst=base*96;
  const maxCandle4=Math.max(...qv.slice(-4));
  const whaleMultiple=maxCandle4/base;
  const whaleSize=maxCandle4>=Math.max(25000,8*base)||maxCandle4>=250000;
  const move1h=closed.length>4&&closed[closed.length-5].c?(closed[closed.length-1].c/closed[closed.length-5].c-1)*100:0;
  const move15m=closed.length>1&&closed[closed.length-2].c?(closed[closed.length-1].c/closed[closed.length-2].c-1)*100:0;
  const change24h=coin.change24h||0;
  const stage=(change24h>=15||(gainRank&&gainRank<=15))?'Gainer (late)':change24h>=10?'Waking':'Early';
  const spikeScore=_clamp(Math.log2(Math.max(spike,1))/5,0,1)*40;
  const accelScore=_clamp((acceleration-1)/3,0,1)*15;
  const quietScore=_clamp(1-Math.log10(Math.max(priorDailyEst,10000)/10000)/2.7,0,1)*15;
  const priceScore=(change24h>=-2&&change24h<=8?1:change24h>8&&change24h<=15?0.55:change24h>15?0.2:0.35)*15;
  const whaleScore=(whaleSize?1:_clamp(whaleMultiple/8,0,0.8))*15;
  const earlyScore=Math.round(spikeScore+accelScore+quietScore+priceScore+whaleScore);
  const reasons=[];
  reasons.push(`15m volume ${spike.toFixed(1)}x its quiet 15m average (${forming>=lastClosed?'still-forming':'just-closed'} candle $${Math.round(peakCandle).toLocaleString()})`);
  if(acceleration>=1.8)reasons.push(`Volume accelerating: last 3 closed 15m candles ${acceleration.toFixed(1)}x the 3 before`);
  if(whaleSize)reasons.push(`Whale-size volume: $${Math.round(maxCandle4).toLocaleString()} in one 15m candle (${whaleMultiple.toFixed(1)}x its quiet average) — volume proxy only, not verified whale-wallet tracking`);
  reasons.push(`Was quiet: ~$${Math.round(priorDailyEst).toLocaleString()}/day baseline volume; price move so far ${change24h>=0?'+':''}${change24h.toFixed(2)}% in 24h, ${move1h>=0?'+':''}${move1h.toFixed(2)}% in the last hour`);
  return{symbol:coin.symbol,price:coin.price,change24h:coin.change24h,gainRank:gainRank||null,
    usdtVolume:coin.usdtVolume,coinVolume:coin.coinVolume,funding:coin.funding??null,perp:!!coin.perp,spot:!!coin.spot,
    stage,earlyScore,spikeMultiple:+spike.toFixed(2),spikeClosed:+spikeClosed.toFixed(2),spikeForming:+spikeForming.toFixed(2),
    acceleration:+acceleration.toFixed(2),peakCandleUsdt:Math.round(peakCandle),
    quietBaseline15mUsdt:Math.round(base),priorDailyEstUsdt:Math.round(priorDailyEst),
    whaleSize,whaleMultiple:+whaleMultiple.toFixed(2),maxCandleUsdt:Math.round(maxCandle4),
    move1hPct:+move1h.toFixed(2),move15mPct:+move15m.toFixed(2),reasons,
    alertWorthy:stage!=='Gainer (late)'&&spike>=3&&peakCandle>=15000&&(earlyScore>=55||whaleSize)};
}
function earlyList(rows){
  return rows.filter(Boolean)
    .filter(r=>r.priorDailyEstUsdt<=5000000&&r.spikeMultiple>=2.5&&r.peakCandleUsdt>=5000
      &&(r.change24h||0)>=-5&&r.move1hPct>=-2&&r.earlyScore>=35)
    .sort((a,b)=>b.earlyScore-a.earlyScore).slice(0,25);
}
const EARLY_RULES='Early activity: dead/quiet listed coins (quiet baseline up to ~$5M/day) watched on 15m candles for first activity before they reach the top gainers — latest forming/just-closed 15m volume vs the coin\'s own quiet 15m average (median of ~20h of prior candles), volume acceleration across consecutive candles, and whale-size single-candle notional. Whale-size is a volume proxy only; public APIs do not identify wallets, so it is not verified whale-wallet tracking. Stage: Early = 24h move under +10%, Waking = +10% to +15%, Gainer (late) = +15% or top-15 gainer. Early score 0-100 blends spike size, acceleration, prior quietness, small price move so far, and whale-size volume. Detection runs automatically every 10 minutes while the app/page is open (first check on page load).';

async function revivalScanRaw(){const showTok=(()=>{try{return localStorage.getItem('showTokenized')==='1';}catch(e){return false;}})();
  const coins=await allCoins(showTok);
  const earlySel=earlyCandidates(coins);
  const earlyRows=await mapLimit(earlySel.pool,8,async c=>{const d=await candles(c.symbol,'15m',120);
    const r=scoreEarly(c,d.candles,earlySel.gainRank.get(c.symbol));
    return r?{...r,source:d.source}:null;});
  const early=earlyList(earlyRows);
  const {pool,gainRank}=revivalCandidates(coins,40);
  const rows=await mapLimit(pool,6,async c=>{const d=await candles(c.symbol,'1d',200);
    const r=scoreRevival(c,d.candles,gainRank.get(c.symbol));
    return r?{...r,source:d.source}:null;});
  const scored=rows.filter(Boolean).sort((a,b)=>b.revivalScore-a.revivalScore);
  const revival=scored.filter(r=>r.volumeMultiple>=1.8&&(r.change24h||0)>=5&&r.revivalScore>=35).slice(0,25);
  const liquid=coins.filter(c=>c.price>0&&(c.usdtVolume||0)>=50000&&c.change24h!=null).sort((a,b)=>b.change24h-a.change24h);
  const bySymbol=new Map(scored.map(r=>[r.symbol,r]));
  const topGainers=liquid.slice(0,15).map((c,i)=>{const r=bySymbol.get(c.symbol);
    return{symbol:c.symbol,price:c.price,change24h:c.change24h,gainRank:i+1,usdtVolume:c.usdtVolume,
      coinVolume:c.coinVolume,perp:!!c.perp,spot:!!c.spot,volumeMultiple:r?r.volumeMultiple:null,
      revivalScore:r?r.revivalScore:null,distanceToRecentHighPct:r?r.distanceToRecentHighPct:null,
      isNewRecentHigh:r?r.isNewRecentHigh:null};});
  return{early,revival,topGainers,scanned:rows.length,earlyScanned:earlyRows.length,
    candidates:pool.length,earlyCandidates:earlySel.pool.length,listed:coins.length,
    rules:EARLY_RULES+' Dead Coin Revival: coins that were quiet/flat before (low prior ~30-day average daily volume, small prior price move) and suddenly get volume + price hype. Volume multiple = 24h USDT volume vs prior ~30-day daily average (median-based). Recent high = highest daily candle in the fetched history (up to 200 days) — public candle APIs do not give a verified all-time high, so it is not labelled ATH. Revival score 0-100 blends volume surge, 24h gain, prior quietness, prior flatness and closeness to the recent high.',
    note:'Live scan in your browser: Binance spot via public data API (Gate.io spot fallback) plus Gate.io USDT perpetuals. Early detection runs automatically every 10 minutes while the app/page is open (first check on page load). Estimates only, not financial advice.'};}
const revivalScan=()=>cached('revival',90000,revivalScanRaw);


// ---- Astrological calculations (same code as lib/astro.js) ----
/* Astronomical positions computed in code (no API key).
   Sun/Moon: low-precision Meeus-style formulas. Planets: JPL Keplerian
   elements (J2000 + rates/century), heliocentric -> geocentric ecliptic
   longitude. Accuracy is approximate (arcminutes to a fraction of a degree
   for the outer planets) — good enough for sign/aspect display, NOT for
   navigation or scientific work.
   IMPORTANT: astrology has no scientific evidence for predicting markets.
   The astro score here is an experimental/entertainment lean, kept separate
   from the evidence-based probability. */
const RAD=Math.PI/180, DEG=180/Math.PI;
const norm360=x=>((x%360)+360)%360;
const angDiff=(a,b)=>{let d=norm360(a-b);return d>180?d-360:d;};
const SIGNS=['Aries','Taurus','Gemini','Cancer','Leo','Virgo','Libra','Scorpio','Sagittarius','Capricorn','Aquarius','Pisces'];
const ELEMENTS=['Fire','Earth','Air','Water'];
const signOf=lon=>{const s=Math.floor(norm360(lon)/30);return{sign:SIGNS[s],element:ELEMENTS[s%4],degreeInSign:+(norm360(lon)%30).toFixed(2)};};
function julianDate(date){return date.getTime()/86400000+2440587.5;}
function sunLongitude(date){
  const T=(julianDate(date)-2451545)/36525;
  const L0=norm360(280.46646+T*(36000.76983+0.0003032*T));
  const M=357.52911+T*(35999.05029-0.0001537*T);
  const C=(1.914602-T*(0.004817+0.000014*T))*Math.sin(M*RAD)
    +(0.019993-0.000101*T)*Math.sin(2*M*RAD)+0.000289*Math.sin(3*M*RAD);
  return norm360(L0+C);
}
function moonPosition(date){
  const T=(julianDate(date)-2451545)/36525;
  const Lp=norm360(218.3164477+481267.88123421*T);
  const D=norm360(297.8501921+445267.1114034*T);
  const M=norm360(357.5291092+35900.0502909*T);
  const Mp=norm360(134.9633964+477198.8675055*T);
  const F=norm360(93.2720950+483202.0175233*T);
  const lon=norm360(Lp+6.289*Math.sin(Mp*RAD)+1.274*Math.sin((2*D-Mp)*RAD)
    +0.658*Math.sin(2*D*RAD)+0.214*Math.sin(2*Mp*RAD)-0.186*Math.sin(M*RAD)
    -0.114*Math.sin(2*F*RAD));
  const lat=5.128*Math.sin(F*RAD)+0.281*Math.sin((Mp+F)*RAD)+0.278*Math.sin((Mp-F)*RAD)
    +0.173*Math.sin((2*D-F)*RAD);
  const distKm=385000.56-20905*Math.cos(Mp*RAD)-3699*Math.cos((2*D-Mp)*RAD)-2956*Math.cos(2*D*RAD);
  return{longitude:lon,latitude:lat,distanceKm:Math.round(distKm)};
}
// JPL Keplerian elements: [a(AU), e, I(deg), L(deg), longPeri(deg), longNode(deg)] + rates/century
const ELEMENTS_TABLE={
  Mercury:{el:[0.38709927,0.20563593,7.00497902,252.25032350,77.45779628,48.33076593],
           rate:[0.00000037,0.00001906,-0.00594749,149472.67411175,0.16047689,-0.12534081]},
  Venus:{el:[0.72333566,0.00677672,3.39467605,181.97909950,131.60246718,76.67984255],
         rate:[0.00000390,-0.00004107,-0.00078890,58517.81538729,0.00268329,-0.27769418]},
  Earth:{el:[1.00000261,0.01671123,-0.00001531,100.46457166,102.93768193,0],
         rate:[0.00000562,-0.00004392,-0.01294668,35999.37244981,0.32327364,0]},
  Mars:{el:[1.52371034,0.09339410,1.84969142,-4.55343205,-23.94362959,49.55953891],
        rate:[0.00001847,0.00007882,-0.00813131,19140.30268499,0.44441088,-0.29257343]},
  Jupiter:{el:[5.20288700,0.04838624,1.30439695,34.39644051,14.72847983,100.47390909],
           rate:[-0.00011607,-0.00013253,-0.00183714,3034.74612775,0.21252668,0.20469106]},
  Saturn:{el:[9.53667594,0.05386179,2.48599187,49.95424423,92.59887831,113.66242448],
          rate:[-0.00125060,-0.00050991,0.00193609,1222.49362201,-0.41897216,-0.28867794]},
  Uranus:{el:[19.18916464,0.04725744,0.77263783,313.23810451,170.95427630,74.01692503],
          rate:[-0.00196176,-0.00004397,-0.00242939,428.48202785,0.40805281,0.04240589]},
  Neptune:{el:[30.06992276,0.00859048,1.77004347,-55.12002969,44.96476227,131.78422574],
           rate:[0.00026291,0.00005105,0.00035372,218.45945325,-0.32241464,-0.00508664]},
};
function heliocentric(name,date){
  const T=(julianDate(date)-2451545)/36525;
  const {el,rate}=ELEMENTS_TABLE[name];
  const [a,e,I,L,peri,node]=el.map((v,i)=>v+rate[i]*T);
  const w=peri-node;                       // argument of perihelion
  const M=norm360(L-peri);                 // mean anomaly
  let E=M+e*DEG*Math.sin(M*RAD);
  for(let i=0;i<8;i++){const dE=(M-(E-e*DEG*Math.sin(E*RAD)))/(1-e*Math.cos(E*RAD));E+=dE;if(Math.abs(dE)<1e-8)break;}
  const xp=a*(Math.cos(E*RAD)-e), yp=a*Math.sqrt(1-e*e)*Math.sin(E*RAD);
  const v=Math.atan2(yp,xp), r=Math.hypot(xp,yp);
  const u=v+w*RAD;                          // argument of latitude
  const x=r*(Math.cos(node*RAD)*Math.cos(u)-Math.sin(node*RAD)*Math.sin(u)*Math.cos(I*RAD));
  const y=r*(Math.sin(node*RAD)*Math.cos(u)+Math.cos(node*RAD)*Math.sin(u)*Math.cos(I*RAD));
  const z=r*(Math.sin(u)*Math.sin(I*RAD));
  return{x,y,z,r};
}
function planetLongitude(name,date,earth){
  const p=heliocentric(name,date), e=earth||heliocentric('Earth',date);
  return norm360(Math.atan2(p.y-e.y,p.x-e.x)*DEG);
}
const PLANETS=['Mercury','Venus','Mars','Jupiter','Saturn','Uranus','Neptune'];
function bodiesAt(date){
  const earth=heliocentric('Earth',date);
  const sun=sunLongitude(date), moon=moonPosition(date);
  const bodies=[{name:'Sun',longitude:+sun.toFixed(3),...signOf(sun)},
                {name:'Moon',longitude:+moon.longitude.toFixed(3),latitude:+moon.latitude.toFixed(3),
                 distanceKm:moon.distanceKm,...signOf(moon.longitude)}];
  for(const name of PLANETS){
    const lon=planetLongitude(name,date,earth);
    const tomorrow=new Date(date.getTime()+86400000);
    const lonNext=planetLongitude(name,tomorrow);
    bodies.push({name,longitude:+lon.toFixed(3),...signOf(lon),
      retrograde:angDiff(lonNext,lon)<0,
      motionDegPerDay:+angDiff(lonNext,lon).toFixed(4)});
  }
  return bodies;
}
function moonPhase(date,bodies){
  const b=bodies||bodiesAt(date);
  const sun=b.find(x=>x.name==='Sun').longitude, moon=b.find(x=>x.name==='Moon').longitude;
  const elong=norm360(moon-sun);                       // 0 new, 90 first quarter, 180 full
  const illumination=Math.round((1-Math.cos(elong*RAD))/2*1000)/10;
  const ageDays=+(elong/360*29.530589).toFixed(1);
  const names=['New Moon','Waxing Crescent','First Quarter','Waxing Gibbous','Full Moon','Waning Gibbous','Last Quarter','Waning Crescent'];
  const idx=Math.floor(((elong+22.5)%360)/45);
  return{elongationDeg:+elong.toFixed(2),illuminationPct:illumination,ageDays,
    phaseName:names[idx],waxing:elong<180};
}
const ASPECTS=[{name:'conjunction',angle:0,symbol:'☌'},{name:'sextile',angle:60,symbol:'⚹'},
  {name:'square',angle:90,symbol:'□'},{name:'trine',angle:120,symbol:'△'},
  {name:'opposition',angle:180,symbol:'☍'}];
function aspectsBetween(bodies,extra){
  const out=[];
  const list=extra?[...bodies,...extra]:bodies;
  for(let i=0;i<bodies.length;i++)for(let j=i+1;j<list.length;j++){
    const a=bodies[i],b=list[j];
    const sep=Math.abs(angDiff(a.longitude,b.longitude));
    for(const asp of ASPECTS){
      const orb=Math.abs(sep-asp.angle);
      const maxOrb=(a.name==='Sun'||a.name==='Moon'||b.name==='Sun'||b.name==='Moon')?8:6;
      if(orb<=maxOrb)out.push({a:a.name,b:b.name,aspect:asp.name,symbol:asp.symbol,
        separationDeg:+sep.toFixed(2),orbDeg:+orb.toFixed(2)});
    }
  }
  return out.sort((x,y)=>x.orbDeg-y.orbDeg);
}
/* Experimental astrological lean. Transparent heuristic weights, NOT evidence.
   Benefic (Jupiter/Venus) harmonious aspects to Sun/Moon score positive;
   malefic (Mars/Saturn) hard aspects score negative; Mercury retrograde and
   waning moon score mildly negative in traditional financial-astrology lore. */
function astroScore(bodies,aspects,phase,transitAspects){
  let score=50;const reasons=[];
  const add=(pts,text)=>{score+=pts;reasons.push({points:pts,text});};
  for(const asp of aspects){
    const pair=[asp.a,asp.b];
    const luminary=pair.includes('Sun')||pair.includes('Moon');
    const benefic=pair.includes('Jupiter')||pair.includes('Venus');
    const malefic=pair.includes('Mars')||pair.includes('Saturn');
    const tight=1-asp.orbDeg/8;
    if(luminary&&benefic&&(asp.aspect==='trine'||asp.aspect==='sextile'||asp.aspect==='conjunction'))
      add(+(6*tight).toFixed(1),`${asp.a} ${asp.symbol} ${asp.b} (${asp.aspect}, orb ${asp.orbDeg}°) — traditionally benefic`);
    else if(luminary&&malefic&&(asp.aspect==='square'||asp.aspect==='opposition'))
      add(+(-6*tight).toFixed(1),`${asp.a} ${asp.symbol} ${asp.b} (${asp.aspect}, orb ${asp.orbDeg}°) — traditionally malefic`);
    else if(pair.includes('Jupiter')&&pair.includes('Saturn')&&asp.aspect==='conjunction')
      add(3,`Jupiter ☌ Saturn — traditionally expansion meets structure`);
  }
  const merc=bodies.find(b=>b.name==='Mercury');
  if(merc&&merc.retrograde)add(-5,'Mercury retrograde (apparent backward motion) — traditionally caution/whipsaw');
  if(phase)add(phase.waxing?3:-3,`${phase.phaseName}, ${phase.illuminationPct}% illuminated, ${phase.waxing?'waxing':'waning'} moon`);
  if(transitAspects)for(const asp of transitAspects.slice(0,6)){
    if((asp.b==='Natal Sun'||asp.b==='Natal Moon')&&(asp.a==='Jupiter'||asp.a==='Venus')&&
       (asp.aspect==='trine'||asp.aspect==='sextile'||asp.aspect==='conjunction'))
      add(3,`Transit ${asp.a} ${asp.symbol} ${asp.b} (orb ${asp.orbDeg}°)`);
    else if((asp.b==='Natal Sun'||asp.b==='Natal Moon')&&(asp.a==='Mars'||asp.a==='Saturn')&&
       (asp.aspect==='square'||asp.aspect==='opposition'))
      add(-3,`Transit ${asp.a} ${asp.symbol} ${asp.b} (orb ${asp.orbDeg}°)`);
  }
  score=Math.max(5,Math.min(95,Math.round(score)));
  if(!reasons.length)reasons.push({points:0,text:'No major luminary aspects within orb — astro lean neutral'});
  return{leanBullishPct:score,leanBearishPct:100-score,reasons,
    method:'Heuristic traditional-aspect weights (benefic/malefic aspects to Sun/Moon, Mercury retrograde, moon phase, transits to first-data chart). Experimental/entertainment only — astrology has no scientific evidence for predicting markets.'};
}
function upcomingEvents(fromDate,days=30,opts={}){
  const events=[];const stepMs=6*3600*1000;
  const start=fromDate.getTime(),end=start+days*86400000;
  let prev=bodiesAt(new Date(start));
  let prevPhase=moonPhase(new Date(start),prev).elongationDeg;
  const prevMercRetro=prev.find(b=>b.name==='Mercury').retrograde;
  let mercRetro=prevMercRetro;
  for(let t=start+stepMs;t<=end;t+=stepMs){
    const date=new Date(t),bodies=bodiesAt(date);
    // Moon phase quarters: elongation crossing 0/90/180/270
    const elong=moonPhase(date,bodies).elongationDeg;
    for(const target of[0,90,180,270]){
      const crossed=target===0?(prevPhase>270&&elong<90)
        :(prevPhase<target&&elong>=target);
      if(crossed)events.push({date:new Date(t).toISOString(),
        event:target===0?'New Moon':target===90?'First Quarter Moon':target===180?'Full Moon':'Last Quarter Moon',
        kind:'moon-phase'});
    }
    prevPhase=elong;
    // Sign ingresses
    for(const b of bodies){
      if(opts.excludeMoonIngress&&b.name==='Moon')continue;
      const p=prev.find(x=>x.name===b.name);
      if(p&&p.sign!==b.sign)events.push({date:new Date(t).toISOString(),
        event:`${b.name} enters ${b.sign}`,kind:'ingress'});
    }
    // Mercury retrograde start/end
    const mr=bodies.find(b=>b.name==='Mercury').retrograde;
    if(mr!==mercRetro){events.push({date:new Date(t).toISOString(),
      event:mr?'Mercury retrograde begins (approx)':'Mercury retrograde ends (approx)',kind:'mercury'});
      mercRetro=mr;}
    prev=bodies;
  }
  // Exact major aspects (separation crossing the aspect angle), daily sampling
  const watched=[['Sun','Jupiter'],['Sun','Saturn'],['Sun','Mars'],['Moon','Jupiter'],
    ['Venus','Jupiter'],['Mars','Jupiter'],['Mars','Saturn'],['Jupiter','Saturn'],['Sun','Mercury'],['Sun','Venus']];
  for(const [an,bn] of watched){
    let prevSep=null;
    for(let t=start;t<=end;t+=86400000){
      const bodies=bodiesAt(new Date(t));
      const a=bodies.find(x=>x.name===an),b=bodies.find(x=>x.name===bn);
      const sep=Math.abs(angDiff(a.longitude,b.longitude));
      if(prevSep!==null)for(const asp of ASPECTS){
        if(asp.angle===0)continue;
        if((prevSep-asp.angle)*(sep-asp.angle)<0&&Math.abs(sep-prevSep)<5)
          events.push({date:new Date(t).toISOString(),
            event:`${an} ${asp.symbol} ${bn} exact (${asp.name}, approx)`,kind:'aspect'});
      }
      prevSep=sep;
    }
  }
  const seen=new Set();
  return events.filter(e=>{const k=e.event+e.date.slice(0,10);if(seen.has(k))return false;seen.add(k);return true;})
    .sort((a,b)=>a.date.localeCompare(b.date)).slice(0,opts.limit||24);
}

const CYCLES={Mercury:0.2408,Venus:0.6152,Mars:1.8808,Jupiter:11.862,Saturn:29.447,Uranus:84.017,Neptune:164.79};
function planetaryCycles(launchDate,now){
  const ageYears=(now-launchDate)/(365.25*86400000);
  const cycles=Object.entries(CYCLES).map(([planet,periodYears])=>{
    const completed=Math.floor(ageYears/periodYears);
    const fraction=(ageYears/periodYears)-completed;
    const nextReturn=new Date(launchDate.getTime()+(completed+1)*periodYears*365.25*86400000);
    return{planet,periodYears,ageYears:+ageYears.toFixed(3),returnsCompleted:completed,
      cycleFractionPct:+(fraction*100).toFixed(1),nextReturnApprox:nextReturn.toISOString(),
      note:planet+' return = transiting '+planet+' back near its launch longitude (cycle timing only, approximate period)'};
  });
  // Solar return: next anniversary of launch date
  const nextSolar=new Date(Date.UTC(now.getUTCFullYear(),launchDate.getUTCMonth(),launchDate.getUTCDate()));
  if(nextSolar<=now)nextSolar.setUTCFullYear(nextSolar.getUTCFullYear()+1);
  return{ageYears:+ageYears.toFixed(3),ageDays:Math.floor((now-launchDate)/86400000),
    nextSolarReturnApprox:nextSolar.toISOString(),cycles};
}
function upcomingTransitAspects(natalBodies,fromDate,days=90){
  const out=[];const start=fromDate.getTime(),end=start+days*86400000;
  const natal=natalBodies.filter(b=>b.name!=='Moon'||true);
  let prev=null,prevDate=null;
  for(let t=start;t<=end;t+=86400000){
    const bodies=bodiesAt(new Date(t));
    if(prev){
      for(const tr of bodies)for(const na of natal){
        if(tr.name==='Moon')continue; // Moon transits are daily noise at this sampling
        const sep=Math.abs(angDiff(tr.longitude,na.longitude));
        const pTr=prev.find(x=>x.name===tr.name);
        const prevSep=Math.abs(angDiff(pTr.longitude,na.longitude));
        for(const asp of ASPECTS){
          if((prevSep-asp.angle)*(sep-asp.angle)<0&&Math.abs(sep-prevSep)<4)
            out.push({date:new Date(t).toISOString(),kind:'transit-aspect',
              event:`Transit ${tr.name} ${asp.symbol} natal ${na.name} exact (${asp.name}, approx)`});
        }
      }
    }
    prev=bodies;prevDate=t;
  }
  const seen=new Set();
  return out.filter(e=>{const k=e.event;if(seen.has(k))return false;seen.add(k);return true;})
    .sort((a,b)=>a.date.localeCompare(b.date)).slice(0,30);
}
function astroAnalysis(now,launch){
  const bodies=bodiesAt(now);
  const phase=moonPhase(now,bodies);
  const aspects=aspectsBetween(bodies);
  let natal=null,transitAspects=null,cycles=null,upcomingTransits=null;
  const launchDate=launch instanceof Date?launch:(launch&&launch.date?new Date(launch.date):null);
  if(launchDate&&!isNaN(launchDate)){
    const natalBodies=bodiesAt(launchDate);
    natal={basis:(launch&&launch.source)||'First available daily candle in fetched exchange history — a proxy chart, NOT a verified coin launch/genesis date',
      date:launchDate.toISOString(),bodies:natalBodies,
      moonPhaseAtLaunch:moonPhase(launchDate,natalBodies),
      natalAspects:aspectsBetween(natalBodies).slice(0,16),
      ascendantAndHouses:'Unavailable — exact launch time and location are not known from public data, so Ascendant/houses are not invented. Date-only launch dates also make the natal Moon position approximate (Moon moves ~13°/day).'};
    const natalPoints=natalBodies.map(b=>({name:'Natal '+b.name,longitude:b.longitude}));
    transitAspects=aspectsBetween(bodies,natalPoints)
      .filter(a=>a.b.startsWith('Natal'));
    cycles=planetaryCycles(launchDate,now);
    upcomingTransits=upcomingTransitAspects(natalBodies,now,90);
  }
  const score=astroScore(bodies,aspects,phase,transitAspects);
  return{asOf:now.toISOString(),bodies,moonPhase:phase,aspects:aspects.slice(0,16),
    natal,transitAspects:transitAspects?transitAspects.slice(0,16):null,planetaryCycles:cycles,
    upcomingTransitAspects90d:upcomingTransits,
    upcomingEvents:upcomingEvents(now,30),upcomingEvents90d:upcomingEvents(now,90,{excludeMoonIngress:true,limit:40}),score,
    accuracyNote:'Positions are approximate (low-precision Sun/Moon formulas, JPL Keplerian planet elements, tropical zodiac). Event dates are approximate to within about a day.',
    disclaimer:'Astrology has no scientific evidence for predicting markets. This section is experimental/entertainment and must not be treated as a success method or financial advice.'};
}

// ---- Deep Direction math (same code as lib/deep.js) ----
/* Deep Direction: evidence-based math/technical/fundamental analysis, with the
   astrological lean kept separate (max 10% in the combined view, clearly
   labelled). Astrology has no scientific evidence for predicting markets. */
const pct=(a,b)=>b?+(((a/b)-1)*100).toFixed(2):null;

function fibonacci(candles){
  const s=candles.slice(-90);
  let hi=-Infinity,lo=Infinity,hiIdx=0,loIdx=0;
  s.forEach((c,i)=>{if(c.h>hi){hi=c.h;hiIdx=i;}if(c.l<lo){lo=c.l;loIdx=i;}});
  const uptrend=loIdx<hiIdx; // low came first, then high
  const range=hi-lo;
  const retr=[0.236,0.382,0.5,0.618,0.786].map(r=>({ratio:r,
    price:uptrend?hi-range*r:lo+range*r}));
  const ext=[1.272,1.618,2.0].map(r=>({ratio:r,
    price:Math.max(0,uptrend?lo+range*r:hi-range*r)})); // a price can never be negative
  return{swingHigh:hi,swingLow:lo,uptrend,retracements:retr,extensions:ext,
    basis:'Highest high / lowest low of the last 90 daily candles'};
}
function pivots(daily){
  if(daily.length<2)return null;
  const p=daily[daily.length-2]; // previous closed daily candle (last may be forming)
  const P=(p.h+p.l+p.c)/3;
  return{pivot:P,r1:2*P-p.l,r2:P+(p.h-p.l),r3:p.h+2*(P-p.l),
    s1:2*P-p.h,s2:P-(p.h-p.l),s3:p.l-2*(p.h-P),
    basis:'Classic floor pivots from the previous daily candle'};
}
function regression(daily,days){
  const s=daily.slice(-days);if(s.length<10)return null;
  const y=s.map(c=>Math.log(c.c)),n=y.length;
  const mx=(n-1)/2,my=I.avg(y);
  let num=0,den=0;for(let i=0;i<n;i++){num+=(i-mx)*(y[i]-my);den+=(i-mx)**2;}
  const slope=den?num/den:0,intercept=my-slope*mx;
  let ssRes=0,ssTot=0;
  for(let i=0;i<n;i++){const fit=intercept+slope*i;ssRes+=(y[i]-fit)**2;ssTot+=(y[i]-my)**2;}
  const r2=ssTot?1-ssRes/ssTot:0;
  const price=I.last(s).c;
  return{days:n,slopePctPerDay:+((Math.exp(slope)-1)*100).toFixed(3),r2:+r2.toFixed(3),
    projected7d:price*Math.exp(slope*7),projected30d:price*Math.exp(slope*30),
    note:'Log-price linear regression extrapolation — a trend line, not a forecast guarantee'};
}
function volatility(daily,candles4h){
  const closes=daily.map(c=>c.c);
  const rets=[];for(let i=1;i<closes.length;i++)rets.push(Math.log(closes[i]/closes[i-1]));
  const last30=rets.slice(-30),m=I.avg(last30);
  const sd=Math.sqrt(I.avg(last30.map(r=>(r-m)**2)));
  const a=I.atr(candles4h),price=I.last(closes);
  return{atr4h:a,atrPctOfPrice:price?+(a/price*100).toFixed(2):null,
    realizedVol30dAnnualizedPct:+(sd*Math.sqrt(365)*100).toFixed(1),
    dailyMoveStdPct:+(sd*100).toFixed(2)};
}
function volumeProfile(daily){
  const s=daily.slice(-90);if(s.length<20)return null;
  const lo=Math.min(...s.map(c=>c.l)),hi=Math.max(...s.map(c=>c.h));
  if(!(hi>lo))return null;
  const bins=20,width=(hi-lo)/bins,vol=new Array(bins).fill(0);
  for(const c of s){
    const qv=c.quoteVolume||c.volume*c.c;
    const from=clamp(Math.floor((c.l-lo)/width),0,bins-1);
    const to=clamp(Math.floor((c.h-lo)/width),0,bins-1);
    for(let b=from;b<=to;b++)vol[b]+=qv/(to-from+1);
  }
  const total=vol.reduce((a,b)=>a+b,0);
  const pocIdx=vol.indexOf(Math.max(...vol));
  // 70% value area around POC
  let vaVol=vol[pocIdx],vaLo=pocIdx,vaHi=pocIdx;
  while(vaVol<total*0.7&&(vaLo>0||vaHi<bins-1)){
    const nextLo=vaLo>0?vol[vaLo-1]:-1,nextHi=vaHi<bins-1?vol[vaHi+1]:-1;
    if(nextHi>=nextLo){vaHi++;vaVol+=vol[vaHi];}else{vaLo--;vaVol+=vol[vaLo];}
  }
  const price=I.last(s).c;
  return{pointOfControl:lo+width*(pocIdx+0.5),
    valueAreaLow:lo+width*vaLo,valueAreaHigh:lo+width*(vaHi+1),
    priceVsPocPct:pct(price,lo+width*(pocIdx+0.5)),
    basis:'Quote volume by price, 20 bins over last 90 daily candles (approximation — daily candles spread volume across their range)'};
}
function performance(daily){
  const closes=daily.map(c=>c.c),price=I.last(closes);
  const at=n=>closes.length>n?closes[closes.length-1-n]:null;
  return{change1dPct:pct(price,at(1)),change7dPct:pct(price,at(7)),
    change30dPct:pct(price,at(30)),change90dPct:pct(price,at(90))};
}
function whaleProxy(hourly){
  if(!hourly||hourly.length<24)return null;
  const qv=hourly.map(c=>c.quoteVolume||c.volume*c.c);
  const sorted=[...qv].sort((a,b)=>a-b);
  const median=sorted[Math.floor(sorted.length/2)]||1;
  const max=Math.max(...qv),lastQv=I.last(qv);
  return{largestHourlyUsdt:Math.round(max),medianHourlyUsdt:Math.round(median),
    largestVsMedian:+(max/median).toFixed(2),latestHourVsMedian:+(lastQv/median).toFixed(2),
    note:'Whale-size volume proxy from hourly candles only — public candle APIs do not identify wallets, so this is not verified whale-wallet tracking'};
}
function historyStats(daily){
  if(!daily.length)return null;
  const hi=Math.max(...daily.map(c=>c.h)),lo=Math.min(...daily.map(c=>c.l));
  const price=I.last(daily).c;
  return{firstDataDate:new Date(daily[0].t*1000).toISOString(),
    candlesFetched:daily.length,
    fetchedHistoryHigh:hi,fetchedHistoryLow:lo,
    drawdownFromFetchedHighPct:pct(price,hi),
    note:'First candle returned by the exchange API for the requested history — not a verified launch date, and the high is the fetched-history high, not a verified all-time high'};
}
/* Volume-required-for-target estimate + futures liquidation calculator.
   Both are transparent approximations, not guarantees / not financial advice. */
function median(a){if(!a.length)return null;const s=[...a].sort((x,y)=>x-y);return s[Math.floor(s.length/2)];}
function quantile(a,q){if(!a.length)return null;const s=[...a].sort((x,y)=>x-y);
  return s[clamp(Math.floor(q*s.length),0,s.length-1)];}
const qvOf=c=>c.quoteVolume||(c.volume||0)*c.c;

/* Estimate volume needed for a target price move.
   Model: Amihud-style linear price impact. On historical up-days (and
   down-days for lower targets), daily log-move r ≈ a * (daily USDT volume /
   quiet-average daily USDT volume), i.e. a is the median log-move achieved
   per 1x quiet-average volume. Required volume multiple ≈ |log(target/
   current)| / a; the 25th/75th percentiles of a give a low/high range
   (a larger a means price moved more per unit volume, so less volume is
   estimated). Read the result as total trading volume during the move,
   expressed also as multiples of a quiet day / current 24h volume. This is
   a rough historical relationship: order-book depth, sell walls, news and
   market-wide moves can change the real volume needed completely. */
function volumeTargets(daily,price,meta){
  if(!daily||daily.length<20||!(price>0))return null;
  const vols=daily.map(qvOf).filter(v=>v>0);
  if(vols.length<20)return null;
  const prior=vols.slice(-61,-1).length>=10?vols.slice(-61,-1):vols.slice(0,-1);
  const quietAvg=median(prior)||median(vols);
  const current24h=(meta&&meta.usdtVolume>0)?meta.usdtVolume:vols[vols.length-1];
  const coinVolume24h=(meta&&meta.coinVolume!=null)?meta.coinVolume
    :(price?current24h/price:null);
  function impactCoefficients(direction){
    const out=[];
    const start=Math.max(1,daily.length-180);
    for(let i=start;i<daily.length;i++){
      const prev=daily[i-1].c,cur=daily[i].c,v=qvOf(daily[i]);
      if(!(prev>0&&cur>0&&v>0&&quietAvg>0))continue;
      const r=Math.log(cur/prev),multiple=v/quietAvg;
      if(direction>0?r>0.002:r<-0.002){
        const a=Math.abs(r)/Math.max(multiple,0.05);
        if(isFinite(a)&&a>0)out.push(a);
      }
    }
    return out;
  }
  function modelFor(direction){
    const coeffs=impactCoefficients(direction);
    // Fallback: typical daily move (std of log returns) at ~1x quiet volume.
    const rets=[];for(let i=Math.max(1,daily.length-60);i<daily.length;i++)
      rets.push(Math.log(daily[i].c/daily[i-1].c));
    const mean=rets.reduce((a,b)=>a+b,0)/(rets.length||1);
    const sd=Math.sqrt(rets.reduce((a,r)=>a+(r-mean)**2,0)/(rets.length||1))||0.02;
    const fallback=clamp(sd,0.002,0.25);
    const enough=coeffs.length>=10;
    const aTypical=enough?clamp(median(coeffs),0.001,0.5):fallback;
    const aStrong=enough?clamp(quantile(coeffs,0.75),aTypical,0.6):aTypical*1.6; // price moves easily -> low volume end
    const aWeak=enough?clamp(quantile(coeffs,0.25),0.0005,aTypical):aTypical*0.6; // price moves hard -> high volume end
    return{aTypical,aStrong,aWeak,sampleDays:coeffs.length,
      confidence:coeffs.length>=40?'medium':coeffs.length>=15?'low-medium':'low',
      usedFallback:!enough};
  }
  const upModel=modelFor(1),downModel=modelFor(-1);
  function estimate(targetPrice){
    if(!(targetPrice>0)||targetPrice===price)return null;
    const direction=targetPrice>price?1:-1;
    const model=direction>0?upModel:downModel;
    const move=Math.abs(Math.log(targetPrice/price));
    const totalFor=a=>quietAvg*clamp(move/a,0.05,5000);
    const totalTypical=totalFor(model.aTypical);
    const totalLow=totalFor(model.aStrong),totalHigh=totalFor(model.aWeak);
    const round=x=>Math.round(x);
    return{targetPrice,movePct:+(((targetPrice/price)-1)*100).toFixed(2),direction:direction>0?'up':'down',
      estimatedTotalVolumeUsdt:{low:round(totalLow),typical:round(totalTypical),high:round(totalHigh)},
      estimatedTotal24hVolumeUsdt:{low:round(totalLow),typical:round(totalTypical),high:round(totalHigh)},
      estimatedAdditionalVolumeUsdt:{low:round(Math.max(0,totalLow-current24h)),
        typical:round(Math.max(0,totalTypical-current24h)),high:round(Math.max(0,totalHigh-current24h))},
      multipleVsQuietAverage:+(totalTypical/quietAvg).toFixed(2),
      multipleVsCurrent24h:current24h?+(totalTypical/current24h).toFixed(2):null,
      confidence:model.confidence};
  }
  const presets=[10,20,40,50,60,80,100,-10,-20,-40]
    .map(p=>estimate(price*(1+p/100))).filter(Boolean);
  const example20=presets.find(r=>r.movePct===20);
  return{
    currentPrice:price,current24hVolumeUsdt:Math.round(current24h),
    current24hCoinVolume:coinVolume24h!=null?Math.round(coinVolume24h):null,
    quietAverageDailyVolumeUsdt:Math.round(quietAvg),
    currentMultipleVsQuiet:+(current24h/quietAvg).toFixed(2),
    model:{up:upModel,down:downModel,
      formula:'Amihud-style linear price impact: estimated total volume during the move = quiet-average daily volume × |log(target/current)| / a, where a = median historical daily log-move per 1× quiet-average volume on same-direction days (last 180 daily candles). Range uses the 25th–75th percentile of a.',
      basis:`Quiet average = median daily USDT volume of the prior ${prior.length} days. Current 24h volume is ${+(current24h/quietAvg).toFixed(2)}× that quiet average.`},
    targets:presets,
    workedExample:example20?`Example reading: from the current price, a +20% target (${example20.targetPrice}) is estimated to need about $${example20.estimatedTotal24hVolumeUsdt.typical.toLocaleString()} total USDT volume during the move (range $${example20.estimatedTotal24hVolumeUsdt.low.toLocaleString()}–$${example20.estimatedTotal24hVolumeUsdt.high.toLocaleString()}), i.e. about ${example20.multipleVsQuietAverage}× the quiet-average day. In the user's style: if $2M volume took a token to 10 cents, this same formula estimates the volume for 12/14/15/16/18/20 cents from that coin's own history — enter 0.12, 0.14 etc. as custom targets when price is near 0.10.`:null,
    confidence:upModel.confidence,
    disclaimer:'Estimate only, from the historical price/volume relationship. Order-book depth, sell walls, unlocks, news and whole-market moves can make the real volume needed far lower or far higher. Volume alone does not guarantee any price target. Analysis only, not financial advice.',
  };
}

/* Futures liquidation estimate.
   Position notional N = margin × leverage. Backing B = margin (isolated)
   or whole wallet (cross). Equity reaches maintenance margin (rate × N)
   after an adverse move fraction m = B/N − maintenanceRate, so:
     isolated long  liq ≈ entry × (1 − 1/leverage + maintenanceRate)
     isolated short liq ≈ entry × (1 + 1/leverage − maintenanceRate)
     cross uses B = wallet instead of margin in m.
   Real exchanges use mark price, maintenance tiers, fees and funding, so
   the real liquidation price will differ. */
function liquidation(input){
  const wallet=+input.wallet,margin=+input.margin,entry=+input.entryPrice;
  const leverage=clamp(+input.leverage||1,1,200);
  const maintenanceRate=clamp((+input.maintenanceRatePct||0.5)/100,0,0.5);
  if(!(wallet>0&&margin>0&&entry>0))return{error:'Wallet, margin and entry price must all be above 0.'};
  if(margin>wallet)return{error:'Margin used cannot be more than the futures wallet balance.'};
  const notional=margin*leverage,quantity=notional/entry;
  function side(direction,mode){
    const backing=mode==='cross'?wallet:margin;
    const moveFrac=backing/notional-maintenanceRate;
    const alreadyAtRisk=moveFrac<=0;
    const liqPrice=alreadyAtRisk?entry:entry*(direction==='long'?1-moveFrac:1+moveFrac);
    const lossAtLiquidation=Math.min(backing,notional*Math.max(moveFrac,0));
    // Remaining wallet is derived from the ROUNDED loss, so the two figures
    // always add back up to the wallet (previously each was rounded on its
    // own, which could make them disagree by a cent/cent-rounding step).
    const lossRounded=+lossAtLiquidation.toFixed(2);
    return{direction,mode,backingUsdt:backing,
      liquidationPrice:liqPrice,
      moveToLiquidationPct:+(Math.max(moveFrac,0)*100).toFixed(4),
      lossAtLiquidationUsdt:lossRounded,
      remainingWalletUsdt:+(wallet-lossRounded).toFixed(2),
      alreadyAtRisk};
  }
  const rows=[side('long','isolated'),side('long','cross'),
    side('short','isolated'),side('short','cross')];
  const selMode=input.mode==='cross'?'cross':'isolated';
  const longRow=rows.find(r=>r.direction==='long'&&r.mode===selMode);
  const shortRow=rows.find(r=>r.direction==='short'&&r.mode===selMode);
  const pnlTable=[-10,-5,-2,-1,-0.5,0.5,1,2,5,10].map(p=>{
    const f=p/100;
    const cap=(pnl,row)=>Math.max(pnl,-row.lossAtLiquidationUsdt);
    return{priceMovePct:p,price:entry*(1+f),
      longPnlUsdt:+cap(notional*f,longRow).toFixed(2),
      shortPnlUsdt:+cap(-notional*f,shortRow).toFixed(2),
      longLiquidated:p<=-longRow.moveToLiquidationPct,
      shortLiquidated:p>=shortRow.moveToLiquidationPct};
  });
  const warnings=[];
  if(leverage>=100)warnings.push(`At ${leverage}× isolated, liquidation is only about ${longRow.moveToLiquidationPct}% away — a tiny normal price wiggle can liquidate the position. Extremely risky.`);
  else if(leverage>=50)warnings.push(`At ${leverage}× isolated, liquidation is only about ${longRow.moveToLiquidationPct}% away. Very risky.`);
  else if(leverage>=20)warnings.push(`At ${leverage}× isolated, liquidation is about ${longRow.moveToLiquidationPct}% away. High risk.`);
  if(selMode==='cross')warnings.push('Cross margin puts the whole futures wallet behind this position — liquidation can lose far more than the margin used.');
  return{walletUsdt:wallet,marginUsdt:margin,leverage,entryPrice:entry,
    maintenanceRatePct:+(maintenanceRate*100).toFixed(4),
    positionSizeUsdt:+notional.toFixed(2),quantity,
    rows,pnlTable,warnings,
    formulas:{
      isolatedLong:'entry × (1 − 1/leverage + maintenance rate)',
      isolatedShort:'entry × (1 + 1/leverage − maintenance rate)',
      cross:'same, but backing = whole wallet: adverse move to liquidation ≈ wallet/(margin×leverage) − maintenance rate'},
    disclaimer:'Approximation only. Real liquidation depends on the exchange mark price, maintenance-margin tiers, trading fees, funding payments and other open positions. Fees/funding are not included. Demo/analysis only, not financial advice. High leverage can lose the whole margin or wallet very quickly.'};
}

/* input: {symbol, meta, candles4h, daily, hourly, btcDaily, timeframes,
   fundamentals (CoinGecko-shaped or null), openInterest (or null), now} */
function deepAnalysis(input){
  const {symbol,meta,candles4h,daily,hourly,btcDaily,timeframes,fundamentals,openInterest}=input;
  const now=input.now||new Date();
  const base=analyzeCandles(candles4h,{funding:meta?meta.funding:null});
  const price=base.price;
  const fib=fibonacci(daily),piv=pivots(daily);
  const reg30=regression(daily,30),reg90=regression(daily,90);
  const vol=volatility(daily,candles4h),vp=volumeProfile(daily);
  const perf=performance(daily);
  const btcPerf=btcDaily&&btcDaily.length?performance(btcDaily):null;
  const relStrength=(btcPerf&&symbol!=='BTC')?{
    vsBtc7dPct:(perf.change7dPct!=null&&btcPerf.change7dPct!=null)?+(perf.change7dPct-btcPerf.change7dPct).toFixed(2):null,
    vsBtc30dPct:(perf.change30dPct!=null&&btcPerf.change30dPct!=null)?+(perf.change30dPct-btcPerf.change30dPct).toFixed(2):null,
    btcChange7dPct:btcPerf.change7dPct,btcChange30dPct:btcPerf.change30dPct,
    regime:btcPerf.change30dPct>=10?'BTC uptrend (risk-on proxy)':btcPerf.change30dPct<=-10?'BTC downtrend (risk-off proxy)':'BTC sideways (neutral proxy)',
  }:null;
  const whale=whaleProxy(hourly);
  const history=historyStats(daily);
  // Evidence adjustments on top of the 16-signal base, each capped + explained
  const adjustments=[];
  let evidence=base.bullish;
  const adjust=(pts,text)=>{evidence+=pts;adjustments.push({points:pts,text});};
  if(relStrength&&relStrength.vsBtc30dPct!=null)
    adjust(clamp(Math.round(relStrength.vsBtc30dPct/10),-5,5),
      `Relative strength vs BTC 30d: ${relStrength.vsBtc30dPct>=0?'+':''}${relStrength.vsBtc30dPct}% (${relStrength.regime})`);
  if(reg30)adjust(clamp(Math.round(reg30.slopePctPerDay*2),-5,5),
    `30d log-price trend ${reg30.slopePctPerDay>=0?'+':''}${reg30.slopePctPerDay}%/day (R² ${reg30.r2})`);
  if(vp)adjust(price>vp.pointOfControl?2:-2,
    `Price ${vp.priceVsPocPct>=0?'+':''}${vp.priceVsPocPct}% vs volume point of control`);
  if(whale&&whale.latestHourVsMedian>=3)
    adjust(perf.change1dPct>=0?2:-2,
      `Latest hourly volume ${whale.latestHourVsMedian}× median (whale-size proxy) with 1d move ${perf.change1dPct}%`);
  evidence=Math.round(clamp(evidence,5,95));
  // Launch date as astrological birth date: CoinGecko genesis_date first,
  // then CoinGecko listing timestamp, then first fetched candle (proxy).
  const launch=(fundamentals&&fundamentals.genesisDate)
    ?{date:fundamentals.genesisDate+'T00:00:00Z',source:'CoinGecko genesis_date (date only, no launch time/location — Ascendant/houses unavailable)'}
    :(fundamentals&&fundamentals.listingTimestamp)
    ?{date:new Date(fundamentals.listingTimestamp*1000).toISOString(),source:'CoinGecko listing_timestamp (first listing tracked by CoinGecko, approximate launch proxy)'}
    :history?{date:history.firstDataDate,source:'First available daily candle in fetched exchange history — approximate proxy, NOT a verified coin launch/genesis date'}
    :null;
  const astro=astroAnalysis(now,launch);
  const combinedBullish=Math.round(clamp(evidence*0.9+astro.score.leanBullishPct*0.1,5,95));
  const verdict=evidence>=62?'Bullish lean':evidence>=55?'Mildly bullish':evidence>45?'Neutral / range':evidence>38?'Mildly bearish':'Bearish lean';
  const invalidation=base.nearestSupport?base.nearestSupport.price:price-base.atr*1.5;
  const q=encodeURIComponent(symbol+' crypto');
  return{
    symbol,price,asOf:now.toISOString(),
    verdict,
    evidence:{bullishPct:evidence,bearishPct:100-evidence,
      baseSignalBullishPct:base.bullish,adjustments,signals:base.signals,
      timeframes:timeframes||null,
      method:'16 technical signals (EMA, RSI, MACD, momentum, volume, Bollinger, funding, ADX, Stochastic, VWAP, OBV, Ichimoku, divergence, candlestick, S/R proximity) + capped adjustments for relative strength vs BTC, 30d trend regression, volume profile position and whale-size volume proxy'},
    astro:{leanBullishPct:astro.score.leanBullishPct,leanBearishPct:astro.score.leanBearishPct,
      weightInCombinedPct:10,...astro},
    combined:{bullishPct:combinedBullish,bearishPct:100-combinedBullish,
      formula:'90% evidence-based + 10% astrological lean (experimental). Prefer the evidence-based % — astrology has no scientific evidence for predicting markets.'},
    ladderUp:base.ladderUp,ladderDown:base.ladderDown,
    nearestSupport:base.nearestSupport,nearestResistance:base.nearestResistance,
    invalidationLevel:invalidation,
    invalidationNote:'A closed 4h candle below this level invalidates the bullish side of this read (nearest strong support, or price − 1.5 ATR if none)',
    math:{fibonacci:fib,pivots:piv,regression30d:reg30,regression90d:reg90,
      volatility:vol,volumeProfile:vp},
    volumeTargets:volumeTargets(daily,price,meta),
    market:{meta:meta||null,performance:perf,relativeStrength:relStrength,
      whaleProxy:whale,openInterest:openInterest||null,
      openInterestNote:openInterest?'Gate.io perpetual open interest proxy (total_size × quanto multiplier)':'Open interest unavailable for this coin from public data'},
    fundamentals:fundamentals||null,
    fundamentalsNote:fundamentals?'CoinGecko public data (free tier, may be delayed/rate-limited; symbol match chosen by highest market cap when several coins share a symbol)':'Fundamentals unavailable from free public data for this symbol — not invented',
    history,
    launchDateUsed:launch,upcomingDatesToWatch:[...(astro.upcomingTransitAspects90d||[]),...astro.upcomingEvents].sort((a,b)=>a.date.localeCompare(b.date)).slice(0,30),
    news:{note:'No reliable free CORS-friendly news API without a key was verified, so no headlines are fabricated — use these search links',
      links:[
        {label:'Google News search',url:`https://news.google.com/search?q=${q}`},
        {label:'CoinDesk search',url:`https://www.coindesk.com/search/?q=${encodeURIComponent(symbol)}`},
        {label:'Cointelegraph search',url:`https://cointelegraph.com/search?query=${encodeURIComponent(symbol)}`},
      ]},
    risks:[
      'Probabilities are indicator-based estimates, never a guarantee; crypto is volatile and can gap through levels.',
      'Astrological lean is experimental/entertainment with no scientific evidence — it is capped at 10% of the combined view and shown separately.',
      'Whale-size volume is a notional-volume proxy, not verified whale-wallet tracking.',
      'First-data date and fetched-history high come from exchange candle history, not verified launch/ATH records.',
    ],
    disclaimer:'Analysis only, demo trading only, not financial advice. Astrology has no scientific evidence for predicting markets.',
  };
}

// ---- Deep Direction data layer (browser version of server /api/deep) ----
async function fundamentals(symbol){
  try{return await cached('cg-'+symbol,300000,async()=>{
    const rows=await getJSON(`https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&symbols=${symbol.toLowerCase()}&price_change_percentage=24h,7d,30d`);
    if(!Array.isArray(rows)||!rows.length)return null;
    const r=[...rows].sort((a,b)=>(b.market_cap||0)-(a.market_cap||0))[0];
    let genesisDate=null,listingTimestamp=null;
    try{const detail=await getJSON(`https://api.coingecko.com/api/v3/coins/${r.id}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false`);
      genesisDate=detail.genesis_date||null;listingTimestamp=detail.listing_timestamp||null;}catch(e){}
    return{source:'CoinGecko',id:r.id,name:r.name,genesisDate,listingTimestamp,marketCap:r.market_cap,marketCapRank:r.market_cap_rank,
      fullyDilutedValuation:r.fully_diluted_valuation,circulatingSupply:r.circulating_supply,
      totalSupply:r.total_supply,maxSupply:r.max_supply,ath:r.ath,athDate:r.ath_date,
      athChangePct:r.ath_change_percentage,totalVolume24h:r.total_volume,
      change7dPct:r.price_change_percentage_7d_in_currency,change30dPct:r.price_change_percentage_30d_in_currency};
  });}catch(e){return null;}
}
async function openInterest(symbol){
  try{const rows=await getJSON(`${GATE}/futures/usdt/tickers?contract=${symbol}_USDT`);
    const t=Array.isArray(rows)?rows[0]:null;if(!t||!t.total_size)return null;
    const contract=await getJSON(`${GATE}/futures/usdt/contracts/${symbol}_USDT`).catch(()=>null);
    const mult=contract?+contract.quanto_multiplier:null;
    return{contracts:+t.total_size,quantoMultiplier:mult,
      coinAmount:mult?Math.round(+t.total_size*mult):null,
      usdtApprox:(mult&&t.last)?Math.round(+t.total_size*mult*+t.last):null,
      longUsers:contract?contract.long_users:null,shortUsers:contract?contract.short_users:null};
  }catch(e){return null;}
}
async function resolveSymbol(raw){
  const q=String(raw||'BTC').trim().toUpperCase().replace(/USDT$/,'').replace(/[^A-Z0-9 ]/g,'');
  const coins=await allCoins().catch(()=>[]);
  if(coins.some(c=>c.symbol===q))return{symbol:q,coins};
  try{const found=await getJSON(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(q)}`);
    for(const c of(found.coins||[])){const sym=String(c.symbol||'').toUpperCase();
      if(coins.some(x=>x.symbol===sym))return{symbol:sym,coins,resolvedFrom:q};}
  }catch(e){}
  const suggestions=coins.filter(c=>c.symbol.includes(q.replace(/ /g,''))).slice(0,8).map(c=>c.symbol);
  throw new Error(`Coin "${q}" not found in Binance/Gate.io USDT listings.`+(suggestions.length?` Did you mean: ${suggestions.join(', ')}?`:''));
}
async function deepSymbol(rawSymbol){
  const {symbol,coins:coinList,resolvedFrom}=await resolveSymbol(rawSymbol);
  const meta=coinList.find(c=>c.symbol===symbol)||null;
  const [main,daily,hourly,btcDaily,fund,oi]=await Promise.all([
    candles(symbol,'4h',200),
    candles(symbol,'1d',1000).catch(()=>candles(symbol,'1d',200)),
    candles(symbol,'1h',100).catch(()=>null),
    symbol==='BTC'?null:candles('BTC','1d',200).catch(()=>null),
    fundamentals(symbol),openInterest(symbol)]);
  const timeframes={};
  await Promise.all(['15m','1h','4h','1d'].map(async t=>{try{
    const d=t==='4h'?main:t==='1d'?{candles:daily.candles.slice(-200)}:await candles(symbol,t,150);
    const r=analyzeCandles(d.candles,{funding:meta?meta.funding:null});
    timeframes[t]={bullish:r.bullish,bearish:r.bearish,rsi:r.rsi};}catch(e){}}));
  const result=deepAnalysis({symbol,meta,candles4h:main.candles,daily:daily.candles,
    hourly:hourly?hourly.candles:null,btcDaily:btcDaily?btcDaily.candles:daily.candles,
    timeframes,fundamentals:fund,openInterest:oi,now:new Date()});
  return{...result,source:main.source,resolvedFrom:resolvedFrom||null};
}

// ---- UI ----
const $=s=>document.querySelector(s);
const fmt=n=>{if(n==null||!isFinite(n))return '—';const a=Math.abs(n);return a>=1000?Number(n).toLocaleString(undefined,{maximumFractionDigits:2}):a>=1?Number(n).toFixed(4):a>=0.01?Number(n).toFixed(6):Number(n).toPrecision(4);};
const safeParse=(key,fallback)=>{try{const v=JSON.parse(localStorage.getItem(key)||'null');return v==null?fallback:v;}catch(e){return fallback;}};
const validSym=s=>/^[A-Z0-9]{1,20}$/.test(s||'');
const money=n=>n==null?'—':'$'+Number(n).toLocaleString(undefined,{maximumFractionDigits:0});
const money2=n=>n==null?'—':'$'+Number(n).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

// ---- Plain-language helpers (display only — no calculation logic) ----
function leanInfo(pct){
  if(pct>=60)return{text:T('Indicators lean bullish','Indicators upar ki taraf hain (bullish)'),cls:'pos'};
  if(pct>=55)return{text:T('Slightly bullish','Thora sa bullish (upar ki taraf)'),cls:'pos'};
  if(pct>=45)return{text:T('Mixed — no strong signal','Mixed hai — koi mazboot signal nahi'),cls:''};
  if(pct>=40)return{text:T('Slightly bearish','Thora sa bearish (neeche ki taraf)'),cls:'neg'};
  return{text:T('Indicators lean bearish','Indicators neeche ki taraf hain (bearish)'),cls:'neg'};
}
function summaryBox(items){
  return `<div class="summary"><h3>${T('Simple summary','Asan khulasa')}</h3><ul>${items.map(i=>`<li>${i}</li>`).join('')}</ul></div>`;
}
function keyLevelsItems(d){
  const items=[];const up=(d.ladderUp||[])[0],dn=(d.ladderDown||[])[0];
  if(up)items.push(T(`Nearest key level above: <b>${fmt(up.price)}</b> — estimated ${up.chance}% chance price reaches it.`,`Upar ka qareebi ahem level: <b>${fmt(up.price)}</b> — andaza hai ke price ke wahan pohanchne ka ${up.chance}% chance hai.`));
  if(dn)items.push(T(`Nearest key level below: <b>${fmt(dn.price)}</b> — estimated ${dn.chance}% chance price reaches it.`,`Neeche ka qareebi ahem level: <b>${fmt(dn.price)}</b> — andaza hai ke price ke wahan pohanchne ka ${dn.chance}% chance hai.`));
  return items;
}
function fundingHint(f){
  if(f==null)return '';
  if(f>0)return T('Funding is positive: traders betting on price going up (longs) pay traders betting on down (shorts). A positive funding rate often means longs are crowded.','Funding positive hai: upar ki bet lagane walay (longs) neeche ki bet walon (shorts) ko pay kar rahe hain. Zyada funding ka matlab hai longs bheed mein hain.');
  if(f<0)return T('Funding is negative: traders betting on price going down (shorts) pay traders betting on up (longs). A negative funding rate often means shorts are crowded.','Funding negative hai: neeche ki bet lagane walay (shorts) upar ki bet walon (longs) ko pay kar rahe hain. Is ka matlab hai shorts bheed mein hain.');
  return T('Funding is 0%: right now neither longs nor shorts are paying the other side.','Funding 0% hai: abhi koi side dusri ko pay nahi kar rahi.');
}
function liqRiskHtml(r){
  const dir=(($('#liq-direction')||{}).value)||'long';
  const mode=(($('#liq-mode')||{}).value)||'isolated';
  const row=(r.rows||[]).find(x=>x.direction===dir&&x.mode===mode)||(r.rows||[])[0];
  if(!row)return '';
  const mv=Number(row.moveToLiquidationPct);
  let risk='a big move can still liquidate it, and losses grow fast at this leverage';
  if(mv<1)risk='extremely risky — even a tiny, normal price wiggle can wipe out this position';
  else if(mv<3)risk='very risky — ordinary market noise can reach it fast';
  else if(mv<10)risk='risky — one strong move against you ends the position';
  return `<p class="risk-note"><b>What this means:</b> at ${r.leverage}× leverage (${mode} margin, ${dir}), a move of only <b>${mv}%</b> ${dir==='long'?'down':'up'} against you liquidates this position — ${risk}. You would lose about <b>${money2(row.lossAtLiquidationUsdt)}</b>, leaving <b>${money2(row.remainingWalletUsdt)}</b> of your ${money(r.walletUsdt)} wallet.</p>`;
}

/* Static GitHub Pages version: all data fetched in-browser, analysis runs locally. */

// Tabs
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{
  document.querySelectorAll('nav button').forEach(x=>x.classList.toggle('active',x===b));
  ['analyzer','levels','scan','revival','deep','liquidation','coins','mytools','backtest'].forEach(t=>$('#tab-'+t).hidden=t!==b.dataset.tab);
  if(b.dataset.tab==='levels')loadLevels();if(b.dataset.tab==='scan')loadScan();if(b.dataset.tab==='revival')loadRevival(false);if(b.dataset.tab==='coins')loadCoins();if(b.dataset.tab==='mytools')renderMyTools();if(b.dataset.tab==='backtest')renderBacktestTab();});

// Analyzer
let recent=safeParse('recent',['BTC']);if(!Array.isArray(recent))recent=['BTC'];
function renderRecent(){$('#recent').innerHTML=recent.map(s=>`<button class="chip" onclick="analyze('${esc(s)}')">${esc(s)}</button>`).join('');}
let lastAnalyzeData=null;
async function runAnalyze(sym){
  sym=(sym||$('#symbol').value).trim().toUpperCase().replace(/USDT$/,'');$('#symbol').value=sym;
  $('#result').textContent='Analyzing '+sym+'…';
  try{const d=await analyzeSymbol(sym,$('#tf').value);
    recent=[sym,...recent.filter(x=>x!==sym)].slice(0,10);localStorage.setItem('recent',JSON.stringify(recent));renderRecent();
    renderAnalyzeResult(d);
  }catch(e){$('#result').textContent='Error: '+e.message;}
}
function renderAnalyzeResult(d){
    lastAnalyzeData=d;
    const m=d.meta||{};
    const ladder=(rows,cls)=>rows.map(r=>`<tr><td>${fmt(r.price)}</td><td class="${cls}">${r.chance}%</td><td>${r.touches?r.touches+' touches':'ATR step'}</td></tr>`).join('');
    $('#result').innerHTML=`
    <h2>${esc(d.symbol)}/USDT — ${fmt(d.price)} <span class="badge">${esc(d.source)}</span></h2>
    <div class="bar"><div class="bull" style="width:${d.bullish}%">Bullish ${d.bullish}%</div><div class="bear" style="width:${d.bearish}%">Bearish ${d.bearish}%</div></div>
    <p class="verdict ${leanInfo(d.bullish).cls}">${leanInfo(d.bullish).text}</p>
    ${verdictHtml(d)}
    <p class="hint">${T(`This percentage is a score combined from ${d.signals.length} technical indicators — an estimate, not a guarantee. Markets can always move the other way.`,`Ye percentage ${d.signals.length} technical indicators ka mila hua score hai — sirf andaza hai, guarantee nahi. Market hamesha ulti taraf bhi ja sakti hai.`)}</p>
    ${summaryBox([`<b class="${leanInfo(d.bullish).cls}">${leanInfo(d.bullish).text}</b> — ${T(`overall, the indicators score ${d.bullish}% bullish vs ${d.bearish}% bearish.`,`kul mila kar indicators ${d.bullish}% bullish aur ${d.bearish}% bearish hain.`)}`,...keyLevelsItems(d),T('This score is not a prediction, and a high score can still lose. Only risk money you can afford to lose.','Ye score koi peshangoi nahi hai, zyada score par bhi nuqsan ho sakta hai. Sirf utna paisa risk karein jitna khone ki taqat ho.')])}
    <p>24h change: <b class="${m.change24h>=0?'pos':'neg'}">${m.change24h==null?'—':m.change24h.toFixed(2)+'%'}</b> ·
    USDT volume (money): <b>${money(m.usdtVolume)}</b> · Coin volume: <b>${m.coinVolume==null?'—':Number(m.coinVolume).toLocaleString(undefined,{maximumFractionDigits:0})} ${esc(d.symbol)}</b> ·
    Funding: <b>${d.funding==null?'—':(d.funding*100).toFixed(4)+'%'}</b></p>
    ${d.funding==null?'':`<p class="hint">${fundingHint(d.funding)}</p>`}
    <p>RSI ${d.rsi.toFixed(1)} · ADX ${d.adx.toFixed(1)} · Stochastic ${d.stochK.toFixed(1)} · VWAP distance ${d.vwapDistPct.toFixed(2)}% ·
    Timeframes: ${Object.entries(d.timeframes).map(([t,v])=>`${t} ${v.bullish}% bullish`).join(' · ')}</p>
    <p class="hint">${T('RSI measures recent buying vs selling pressure — above 70 usually means overbought (price stretched up), below 30 means oversold (stretched down). ADX shows how strong the trend is, whichever way it points.','RSI kharidari vs bikwali ka pressure dikhata hai — 70 se upar matlab overbought (price zyada khinch gaya), 30 se neeche matlab oversold. ADX batata hai trend kitna mazboot hai, chahe jis taraf ho.')}</p>
    <p class="hint">${T('The ladders below estimate the chance that price reaches each level, based on recent volatility (ATR — the typical size of a price swing). Closer levels get a higher chance.','Neeche wali ladders andaza deti hain ke price har level tak pohanchne ka kitna chance hai, recent volatility (ATR — aam price swing ka size) ki bunyad par. Qareebi levels ka chance zyada hota hai.')}</p>
    <div class="grid"><div><h3>${T('Bullish ladder — chance of reaching','Bullish ladder — upar pohanchne ka chance')}</h3><table><tr><th>${T('Price','Price')}</th><th>${T('Chance','Chance')}</th><th>${T('Basis','Bunyad')}</th></tr>${ladder(d.ladderUp,'pos')}</table></div>
    <div><h3>${T('Bearish ladder — chance of reaching','Bearish ladder — neeche pohanchne ka chance')}</h3><table><tr><th>${T('Price','Price')}</th><th>${T('Chance','Chance')}</th><th>${T('Basis','Bunyad')}</th></tr>${ladder(d.ladderDown,'neg')}</table></div></div>
    <h3>${T('Signals','Signals')} (${d.signals.length})</h3><table><tr><th>Signal</th><th>Lean</th><th>${T('Hist. hit %','Purana hit %')}</th><th>Weight</th><th>Detail</th></tr>
    ${d.signals.map(s=>{const st=DEFAULT_INDICATOR_STATS[s.name];return `<tr><td>${esc(s.name)}</td><td class="${s.vote>0.1?'pos':s.vote<-0.1?'neg':''}">${s.vote>0.1?'Bullish':s.vote<-0.1?'Bearish':'Neutral'}</td><td>${st?st.hitRatePct+'% (n='+st.samples+')':'—'}</td><td>${s.weight.toFixed(2)}</td><td>${esc(s.detail)}</td></tr>`;}).join('')}</table>
    <p class="hint">${T('Historical hit % = how often this indicator\'s direction was right after 24h in the 11-month backtest (BTC/ETH/SOL/BNB/XRP/DOGE). Weight = how much it counts in the score now: weak indicators were down-weighted, not hidden.','Historical hit % = 11 mahine ke backtest mein is indicator ki direction 24h baad kitni dafa sahi hui. Weight = ab score mein is ka kitna hissa hai: kamzor indicators ka weight kam kar diya gaya hai, chhupaya nahi.')}</p>
    <p class="sub">${esc(d.disclaimer)}</p><div id="analyzer-extra"></div>`;
    afterAnalyze(d);
}
$('#analyze-form').onsubmit=e=>{e.preventDefault();runAnalyze();};
$('#tf').onchange=()=>runAnalyze();

// Watchlist + breakout alerts feed (saved in your browser)
let watch=safeParse('watchlist',[]);if(!Array.isArray(watch))watch=[];
let alerts=safeParse('alerts',[]);if(!Array.isArray(alerts))alerts=[];
function saveWatch(){localStorage.setItem('watchlist',JSON.stringify(watch));renderWatch();}
function renderWatch(){$('#watchlist').innerHTML=watch.length?watch.map(s=>`<span class="chip" onclick="analyze('${esc(s)}')">${esc(s)}</span><button onclick="removeWatch('${esc(s)}')">×</button>`).join(' '):'No coins yet — add one from the Analyzer tab.';
  $('#alerts').innerHTML=alerts.length?alerts.slice(0,20).map(a=>`<div class="card"><b>${esc(a.symbol)}</b> broke ${esc(a.kind)} at ${fmt(a.levelPrice)} — volume ${a.volumeMultiple}× average (${a.volumeConfirmed?'confirmed':'low / unconfirmed'}), ${a.touches} touches. <span class="sub">${esc(a.time)}</span></div>`).join(''):'No breakout alerts yet. Open Level Watch or press Refresh — new confirmed breaks of watchlist and most-traded coins are saved here.';}
window.analyze=sym=>{document.querySelector('[data-tab=analyzer]').click();runAnalyze(sym);};
window.removeWatch=s=>{watch=watch.filter(x=>x!==s);saveWatch();};
$('#watch-add').onclick=()=>{const s=$('#symbol').value.toUpperCase().replace(/USDT$/,'');if(s&&!watch.includes(s))watch.push(s);saveWatch();alert(s+' added to watchlist');};

// Level Watch
async function loadLevels(){$('#levels').textContent='Scanning…';
  try{const d=await levelWatch();
    // save new breaks to the alerts feed
    let changed=false;
    for(const item of d.justBroke){const key=item.symbol+item.state.kind+item.state.levelPrice;
      if(!alerts.some(a=>a.key===key)){alerts.unshift({key,symbol:item.symbol,kind:item.state.levelType,levelPrice:item.state.levelPrice,
        volumeMultiple:item.state.volumeMultiple,volumeConfirmed:item.state.volumeConfirmed,touches:item.state.touches,time:new Date().toLocaleString()});changed=true;}}
    if(changed)localStorage.setItem('alerts',JSON.stringify(alerts.slice(0,100)));
    renderWatch();
    const table=(title,rows)=>`<h3>${title} (${rows.length})</h3>`+(rows.length?`<table><tr><th>Coin</th><th>Price</th><th>Level</th><th>Distance</th><th>Volume</th><th>Bullish</th><th>RSI</th></tr>
      ${rows.map(r=>`<tr><td><a href="#" onclick="analyze('${esc(r.symbol)}');return false">${esc(r.symbol)}</a></td><td>${fmt(r.price)}</td>
      <td>${r.state.levelType} ${fmt(r.state.levelPrice)} (${r.state.touches} touches)</td><td>${r.state.distanceAtr} ATR</td>
      <td>${r.state.volumeMultiple}× ${r.state.volumeConfirmed?'<span class="pos">confirmed</span>':'<span class="neg">low</span>'}</td>
      <td>${r.bullish}%</td><td>${r.rsi.toFixed(0)}</td></tr>`).join('')}</table>`:'<p>None right now.</p>');
    $('#levels').innerHTML=`<p class="sub">${esc(d.rules)} Scanned ${d.scanned} coins.</p>`+
      table('Just broke strong support / resistance',d.justBroke)+table('Retesting a broken level',d.retesting)+table('Near a strong level',d.nearLevel);
  }catch(e){$('#levels').textContent='Error: '+e.message;}}
$('#levels-refresh').onclick=loadLevels;

// Market Scan
async function loadScan(){$('#scan').textContent='Scanning…';
  try{const d=await marketScanCached();
    const table=(title,rows)=>`<h3>${title} (${rows.length})</h3>`+(rows.length?`<table><tr><th>Coin</th><th>Price</th><th>24h</th><th>Bullish</th><th>RSI</th><th>Funding</th><th>Reasons</th></tr>
      ${rows.map(r=>`<tr><td><a href="#" onclick="analyze('${esc(r.symbol)}');return false">${esc(r.symbol)}</a></td><td>${fmt(r.price)}</td>
      <td class="${r.change24h>=0?'pos':'neg'}">${r.change24h.toFixed(2)}%</td><td>${r.bullish}%</td><td>${r.rsi.toFixed(0)}</td>
      <td>${r.funding==null?'—':(r.funding*100).toFixed(4)+'%'}</td><td>${r.reasons.map(esc).join('<br>')}</td></tr>`).join('')}</table>`:'<p>None right now.</p>');
    $('#scan').innerHTML=`<p class="sub">${esc(d.note)} Scanned ${d.scanned} coins.</p><div class="grid"><div>${table('Buying candidates',d.buying)}</div><div>${table('Selling pressure / overbought',d.selling)}</div></div>`;
  }catch(e){$('#scan').textContent='Error: '+e.message;}}
$('#scan-refresh').onclick=loadScan;

// All Coins
let coins=[];
async function loadCoins(){if(coins.length)return renderCoins();$('#coins').textContent='Loading coins…';
  try{const d=await coinsData();coins=d.coins;$('#coins-note').textContent=`${coins.length} coins. ${d.note}`;renderCoins();}
  catch(e){$('#coins').textContent='Error: '+e.message;}}
function renderCoins(){const q=$('#coin-search').value.toUpperCase();
  const matched=coins.filter(c=>c.symbol.includes(q));const rows=matched.slice(0,300);
  $('#coins').innerHTML=`<p class="sub">Showing ${rows.length} of ${matched.length} matching coins (sorted by 24h USDT volume).</p><table><tr><th>Coin</th><th>Price</th><th>24h</th><th>USDT volume</th><th>Coin volume</th><th>Markets</th></tr>
  ${rows.map(c=>`<tr><td><a href="#" onclick="analyze('${esc(c.symbol)}');return false">${esc(c.symbol)}</a></td><td>${fmt(c.price)}</td>
  <td class="${c.change24h>=0?'pos':'neg'}">${c.change24h==null?'—':c.change24h.toFixed(2)+'%'}</td><td>${money(c.usdtVolume)}</td>
  <td>${c.coinVolume==null?'—':Number(c.coinVolume).toLocaleString(undefined,{maximumFractionDigits:0})}</td>
  <td>${c.perp?'<span class="badge">PERP</span>':''} ${c.spot?'<span class="badge">SPOT</span>':''}</td></tr>`).join('')}</table>`;}
$('#coin-search').oninput=renderCoins;


// Deep Direction — evidence-based math + separate experimental astro lean
let lastDeepText='';
function bodyTable(title,bodies){
  if(!bodies||!bodies.length)return '';
  return `<h4>${title}</h4><table><tr><th>Body</th><th>Longitude</th><th>Sign</th><th>Element</th><th>Motion</th></tr>
  ${bodies.map(b=>`<tr><td>${esc(b.name)}</td><td>${b.longitude}°</td><td>${esc(b.sign)} ${b.degreeInSign}°</td><td>${esc(b.element)}</td><td>${b.retrograde?'<b>Retrograde</b>':b.motionDegPerDay!=null?b.motionDegPerDay+'°/day':'—'}</td></tr>`).join('')}</table>`;
}
function aspectList(title,rows){
  if(!rows||!rows.length)return `<h4>${title}</h4><p>None within orb.</p>`;
  return `<h4>${title} (${rows.length})</h4><table><tr><th>Aspect</th><th>Separation</th><th>Orb</th></tr>
  ${rows.map(a=>`<tr><td>${esc(a.a)} ${esc(a.symbol)} ${esc(a.b)} (${esc(a.aspect)})</td><td>${a.separationDeg}°</td><td>${a.orbDeg}°</td></tr>`).join('')}</table>`;
}
let lastDeepData=null;
function renderDeep(d){
  lastDeepData=d;
  const e=d.evidence,a=d.astro,m=d.math,mk=d.market,f=d.fundamentals;
  const ladder=(rows,cls)=>rows.map(r=>`<tr><td>${fmt(r.price)}</td><td class="${cls}">${r.chance}%</td><td>${r.touches?r.touches+' touches':'ATR step'}</td></tr>`).join('');
  const bar=(label,bull)=>`<p><b>${label}</b></p><div class="bar"><div class="bull" style="width:${bull}%">Bullish ${bull}%</div><div class="bear" style="width:${100-bull}%">Bearish ${100-bull}%</div></div>`;
  lastDeepText=`${d.symbol}/USDT Deep Direction — ${d.verdict}. Price ${fmt(d.price)}. Evidence-based: Bullish ${e.bullishPct}% / Bearish ${e.bearishPct}%. Astrological lean (experimental, separate): Bullish ${a.leanBullishPct}%. Combined (90% evidence + 10% astro): Bullish ${d.combined.bullishPct}%. Invalidation: ${fmt(d.invalidationLevel)}. Analysis only, not financial advice. Astrology has no scientific evidence for predicting markets.`;
  $('#deep-result').innerHTML=`
  <h2>${esc(d.symbol)}/USDT — ${fmt(d.price)} <span class="badge">${esc(d.source||'live data')}</span></h2>
  <h3>${T('Direction verdict','Direction ka faisla')}: ${esc(d.verdict)}</h3>
  ${summaryBox([`<b class="${leanInfo(e.bullishPct).cls}">${leanInfo(e.bullishPct).text}</b> — ${T(`the evidence-based score is ${e.bullishPct}% bullish vs ${e.bearishPct}% bearish.`,`saboot par mabni score ${e.bullishPct}% bullish aur ${e.bearishPct}% bearish hai.`)}`,...keyLevelsItems(d),T(`Invalidation level: <b>${fmt(d.invalidationLevel)}</b> — a closed 4h candle below it invalidates the bullish side of this read.`,`Invalidation level: <b>${fmt(d.invalidationLevel)}</b> — 4h candle is ke neeche close ho to bullish reading khatam samjhein.`),T('The combined view below adds a small experimental astrology lean (10%). That part is entertainment, not evidence — base any decision on the evidence score, and only risk money you can afford to lose.','Neeche combined view mein chhota sa astrology hissa (10%) hai — wo sirf entertainment hai, saboot nahi. Faisla evidence score par karein, aur sirf utna paisa risk karein jitna khone ki taqat ho.')])}
  ${bar(T('Evidence-based probability (technical + volume + funding + market context)','Saboot par mabni probability (technical + volume + funding + market)'),e.bullishPct)}
  <p class="hint">${T(`In plain words: of all the technical, volume and funding evidence combined, ${e.bullishPct}% points up and ${e.bearishPct}% points down. It is an estimate, not a guarantee.`,`Asan alfaaz mein: tamam technical, volume aur funding saboot mila kar ${e.bullishPct}% upar ki taraf aur ${e.bearishPct}% neeche ki taraf ishara karta hai. Ye andaza hai, guarantee nahi.`)}</p>
  <p>${T('Invalidation level','Invalidation level')}: <b>${fmt(d.invalidationLevel)}</b> — ${esc(d.invalidationNote)}</p>
  <button type="button" id="deep-copy">Copy result summary</button>
  <button type="button" id="deep-share">Share result</button>
  <div class="grid"><div><h3>${T('Bullish ladder — chance of reaching','Bullish ladder — upar pohanchne ka chance')}</h3><table><tr><th>${T('Price','Price')}</th><th>${T('Chance','Chance')}</th><th>${T('Basis','Bunyad')}</th></tr>${ladder(d.ladderUp,'pos')}</table></div>
  <div><h3>${T('Bearish ladder — chance of reaching','Bearish ladder — neeche pohanchne ka chance')}</h3><table><tr><th>${T('Price','Price')}</th><th>${T('Chance','Chance')}</th><th>${T('Basis','Bunyad')}</th></tr>${ladder(d.ladderDown,'neg')}</table></div></div>
  <p class="hint">${T('Ladder chances are estimates based on recent volatility (ATR — the typical size of a price swing). They are not promises that price will reach a level.','Ladder ke chances recent volatility (ATR — aam price swing ka size) par mabni andazay hain. Ye wada nahi ke price us level tak zaroor jayegi.')}</p>

  ${volumeTargetsHtml(d)}

  <h3>Mathematical / technical calculations</h3>
  <p class="sub">${esc(e.method)}</p>
  <p>Base 16-signal bullish: <b>${e.baseSignalBullishPct}%</b> · Timeframes: ${e.timeframes?Object.entries(e.timeframes).map(([t,v])=>`${t} ${v.bullish}% bullish`).join(' · '):'—'}</p>
  <table><tr><th>Adjustment</th><th>Points</th><th>Reason</th></tr>
  ${e.adjustments.map(x=>`<tr><td>Evidence adjustment</td><td>${x.points>=0?'+':''}${x.points}</td><td>${esc(x.text)}</td></tr>`).join('')||'<tr><td colspan="3">None</td></tr>'}</table>
  <table><tr><th>Signal</th><th>Lean</th><th>Detail</th></tr>
  ${e.signals.map(s=>`<tr><td>${esc(s.name)}</td><td class="${s.vote>0.1?'pos':s.vote<-0.1?'neg':''}">${s.vote>0.1?'Bullish':s.vote<-0.1?'Bearish':'Neutral'}</td><td>${esc(s.detail)}</td></tr>`).join('')}</table>
  <div class="grid">
  <div><h4>Fibonacci (90d swing ${fmt(m.fibonacci.swingLow)} → ${fmt(m.fibonacci.swingHigh)}, ${m.fibonacci.uptrend?'low first':'high first'})</h4>
  <table><tr><th>Retracement</th><th>Price</th></tr>${m.fibonacci.retracements.map(r=>`<tr><td>${r.ratio}</td><td>${fmt(r.price)}</td></tr>`).join('')}</table>
  <table><tr><th>Extension</th><th>Price</th></tr>${m.fibonacci.extensions.map(r=>`<tr><td>${r.ratio}</td><td>${fmt(r.price)}</td></tr>`).join('')}</table></div>
  <div><h4>Pivot points (previous daily candle)</h4>
  ${m.pivots?`<table><tr><th>Level</th><th>Price</th></tr>${[['R3',m.pivots.r3],['R2',m.pivots.r2],['R1',m.pivots.r1],['Pivot',m.pivots.pivot],['S1',m.pivots.s1],['S2',m.pivots.s2],['S3',m.pivots.s3]].map(([k,v])=>`<tr><td>${k}</td><td>${fmt(v)}</td></tr>`).join('')}</table>`:'<p>Unavailable.</p>'}</div></div>
  <p>Trend regression 30d: <b>${m.regression30d?m.regression30d.slopePctPerDay+'%/day, R² '+m.regression30d.r2+', 7d trend-line '+fmt(m.regression30d.projected7d)+', 30d trend-line '+fmt(m.regression30d.projected30d):'—'}</b><br>
  Trend regression 90d: <b>${m.regression90d?m.regression90d.slopePctPerDay+'%/day, R² '+m.regression90d.r2:'—'}</b> <span class="sub">(extrapolation, not a forecast guarantee)</span></p>
  <p>Volatility: ATR(4h) <b>${fmt(m.volatility.atr4h)}</b> (${m.volatility.atrPctOfPrice}% of price) · Realized vol 30d annualized <b>${m.volatility.realizedVol30dAnnualizedPct}%</b> · Daily move std <b>${m.volatility.dailyMoveStdPct}%</b></p>
  <p class="hint">${T('ATR (Average True Range) is the typical size of one price swing — a bigger ATR means bigger, faster moves and more risk.','ATR aam price swing ka size hai — ATR zyada matlab bare aur tez moves, zyada risk.')}</p>
  ${m.volumeProfile?`<p>Volume profile (90d): point of control <b>${fmt(m.volumeProfile.pointOfControl)}</b>, value area <b>${fmt(m.volumeProfile.valueAreaLow)} – ${fmt(m.volumeProfile.valueAreaHigh)}</b>, price vs POC ${m.volumeProfile.priceVsPocPct}%</p>`:''}

  <h3>Market, volume, whales, fundamentals</h3>
  <p>Performance: 1d ${mk.performance.change1dPct}% · 7d ${mk.performance.change7dPct}% · 30d ${mk.performance.change30dPct}% · 90d ${mk.performance.change90dPct}%</p>
  ${mk.relativeStrength?`<p>Relative strength vs BTC: 7d ${mk.relativeStrength.vsBtc7dPct}% · 30d ${mk.relativeStrength.vsBtc30dPct}% · ${esc(mk.relativeStrength.regime)}</p>`:''}
  <p>24h USDT volume: <b>${money(mk.meta?mk.meta.usdtVolume:null)}</b> · Coin volume: <b>${mk.meta&&mk.meta.coinVolume!=null?Number(mk.meta.coinVolume).toLocaleString(undefined,{maximumFractionDigits:0}):'—'} ${esc(d.symbol)}</b> · Funding: <b>${mk.meta&&mk.meta.funding!=null?(mk.meta.funding*100).toFixed(4)+'%':'—'}</b></p>
  ${mk.whaleProxy?`<p>Whale-size volume proxy: largest hourly candle ${money(mk.whaleProxy.largestHourlyUsdt)} (${mk.whaleProxy.largestVsMedian}× median hour), latest hour ${mk.whaleProxy.latestHourVsMedian}× median. <span class="sub">${esc(mk.whaleProxy.note)}</span></p>`:''}
  <p>Open interest: ${mk.openInterest?`<b>${mk.openInterest.coinAmount!=null?Number(mk.openInterest.coinAmount).toLocaleString()+' '+esc(d.symbol):'—'}</b> (~${money(mk.openInterest.usdtApprox)})`:'unavailable'} <span class="sub">${esc(mk.openInterestNote)}</span></p>
  ${f?`<p>Fundamentals (${esc(f.source)}): ${esc(f.name||d.symbol)} · Market cap <b>${money(f.marketCap)}</b> (rank ${f.marketCapRank??'—'}) · FDV ${money(f.fullyDilutedValuation)} · Circulating supply ${f.circulatingSupply!=null?Number(f.circulatingSupply).toLocaleString(undefined,{maximumFractionDigits:0}):'—'} · Total ${f.totalSupply!=null?Number(f.totalSupply).toLocaleString(undefined,{maximumFractionDigits:0}):'—'} · Max ${f.maxSupply!=null?Number(f.maxSupply).toLocaleString(undefined,{maximumFractionDigits:0}):'—'} · CoinGecko ATH ${fmt(f.ath)} (${f.athChangePct!=null?Number(f.athChangePct).toFixed(1)+'% from ATH':'—'})</p>`
     :`<p>Fundamentals: unavailable from free public data for this symbol — not invented.</p>`}
  <p class="sub">${esc(d.fundamentalsNote)}</p>
  ${d.history?`<p>History: first fetched daily candle ${esc(d.history.firstDataDate.slice(0,10))} (${d.history.candlesFetched} candles), fetched-history high ${fmt(d.history.fetchedHistoryHigh)}, drawdown ${d.history.drawdownFromFetchedHighPct}%. <span class="sub">${esc(d.history.note)}</span></p>`:''}
  <h4>Market news (links — no fabricated headlines)</h4>
  <p class="sub">${esc(d.news.note)}</p>
  <p>${d.news.links.map(l=>`<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}</a>`).join(' · ')}</p>

  <div id="deep-extra"></div>
  <div class="astro-box">
  <h3>🎭 Entertainment corner — astrological calculations (not evidence)</h3>
  ${bar('Combined view — 90% evidence + 10% astrological lean (experimental)',d.combined.bullishPct)}
  <p class="sub">${esc(d.combined.formula)}</p>
  <p><b>Astrology has no scientific evidence for predicting markets.</b> This lean is shown separately and capped at 10% of the combined view. It does not guarantee success.</p>
  ${bar('Astrological lean (separate, experimental)',a.leanBullishPct)}
  <p class="sub">${esc(a.score.method)} ${esc(a.accuracyNote)}</p>
  <table><tr><th>Points</th><th>Astro reason</th></tr>
  ${a.score.reasons.map(r=>`<tr><td>${r.points>=0?'+':''}${r.points}</td><td>${esc(r.text)}</td></tr>`).join('')}</table>
  <p>Moon phase now: <b>${esc(a.moonPhase.phaseName)}</b>, ${a.moonPhase.illuminationPct}% illuminated, age ${a.moonPhase.ageDays} days, ${a.moonPhase.waxing?'waxing':'waning'}.</p>
  ${bodyTable('Current planetary positions (approximate, tropical zodiac)',a.bodies)}
  ${aspectList('Current major aspects',a.aspects)}
  ${a.natal?`<h4>Launch / birth chart parameters</h4>
  <p>Launch date used: <b>${esc(a.natal.date.slice(0,10))}</b><br><span class="sub">Source: ${esc(a.natal.basis)}</span></p>
  <p>Moon phase at launch: <b>${esc(a.natal.moonPhaseAtLaunch.phaseName)}</b>, ${a.natal.moonPhaseAtLaunch.illuminationPct}% illuminated.</p>
  <p class="sub">${esc(a.natal.ascendantAndHouses)}</p>
  ${bodyTable('Natal positions at launch date (approximate)',a.natal.bodies)}
  ${aspectList('Natal aspects',a.natal.natalAspects)}
  ${aspectList('Current transits aspecting natal positions',a.transitAspects)}
  ${a.planetaryCycles?`<h4>Planetary cycles since launch</h4>
  <p>Age: <b>${a.planetaryCycles.ageYears} years</b> (${a.planetaryCycles.ageDays} days) · Next solar return (launch anniversary) approx: <b>${esc(a.planetaryCycles.nextSolarReturnApprox.slice(0,10))}</b></p>
  <table><tr><th>Planet cycle</th><th>Period</th><th>Returns completed</th><th>Cycle position</th><th>Next return approx</th></tr>
  ${a.planetaryCycles.cycles.map(c=>`<tr><td>${esc(c.planet)}</td><td>${c.periodYears} years</td><td>${c.returnsCompleted}</td><td>${c.cycleFractionPct}%</td><td>${esc(c.nextReturnApprox.slice(0,10))}</td></tr>`).join('')}</table>`:''}
  `:'<p>No launch/first-data date available, so no natal chart was invented.</p>'}
  <h4>Upcoming dates to watch (next 30–90 days, approximate)</h4>
  <table><tr><th>Date</th><th>Event</th><th>Kind</th></tr>
  ${d.upcomingDatesToWatch.map(ev=>`<tr><td>${esc(ev.date.slice(0,10))}</td><td>${esc(ev.event)}</td><td>${esc(ev.kind)}</td></tr>`).join('')}</table>
  </div>

  <h3>Risks</h3><ul>${d.risks.map(r=>`<li>${esc(r)}</li>`).join('')}</ul>
  <p class="sub">${esc(d.disclaimer)}</p>`;
  afterDeep(d);
  const copyBtn=$('#deep-copy');
  if(copyBtn)copyBtn.onclick=async()=>{
    try{await navigator.clipboard.writeText(lastDeepText);copyBtn.textContent='Copied ✅';}
    catch(e){const ta=document.createElement('textarea');ta.value=lastDeepText;document.body.appendChild(ta);ta.select();
      try{document.execCommand('copy');copyBtn.textContent='Copied ✅';}catch(e2){copyBtn.textContent='Copy failed — select the text manually';}
      ta.remove();}
  };
  const shareBtn=$('#deep-share');
  if(shareBtn)shareBtn.onclick=async()=>{
    if(navigator.share){try{await navigator.share({title:d.symbol+' Deep Direction',text:lastDeepText,url:location.href});}catch(e){}}
    else if(copyBtn)copyBtn.click();
  };
}

async function loadDeep(){
  const q=$('#deep-symbol').value.trim()||'BTC';
  $('#deep-result').textContent='Deep analyzing '+q+' — math, fundamentals, launch chart and transits…';
  try{const d=await deepSymbol(q);$('#deep-symbol').value=d.symbol;renderDeep(d);}
  catch(e){$('#deep-result').textContent='Error: '+e.message;}
}
$('#deep-form').onsubmit=e=>{e.preventDefault();loadDeep();};
$('#deep-symbol').addEventListener('focus',async()=>{
  if(coins.length)return;
  try{const d=await coinsData();coins=d.coins;
    $('#coin-suggestions').innerHTML=coins.slice(0,500).map(c=>`<option value="${esc(c.symbol)}">`).join('');}catch(e){}
});
window.deepAnalyze=sym=>{document.querySelector('[data-tab=deep]').click();$('#deep-symbol').value=sym;loadDeep();};

// Dead Coin Revival / Top Gainers + browser notifications + PWA install
function revivalTable(title,rows,full){
  if(!rows.length)return `<h3>${title} (0)</h3><p>None right now.</p>`;
  return `<h3>${title} (${rows.length})</h3><table class="revival"><tr><th>Coin</th><th>Price</th><th>24h</th><th>Volume (USDT / coin)</th><th>Volume surge</th><th>Recent high</th><th>${T('Quality','Quality')}</th>${full?'<th>Revival score</th><th>Reasons</th>':''}</tr>
  ${rows.map(r=>`<tr><td><a href="#" onclick="analyze('${esc(r.symbol)}');return false">${esc(r.symbol)}</a> ${r.perp?'<span class="badge">PERP</span>':''} ${r.spot?'<span class="badge">SPOT</span>':''}<br><span class="sub">gainer #${r.gainRank??'—'}</span></td>
  <td>${fmt(r.price)}${firstSeenHtml(r)}</td><td class="${r.change24h>=0?'pos':'neg'}">${r.change24h==null?'—':'+'+r.change24h.toFixed(2)+'%'}</td>
  <td>${money(r.usdtVolume)}<br><span class="sub">${r.coinVolume==null?'—':Number(r.coinVolume).toLocaleString(undefined,{maximumFractionDigits:0})} ${r.symbol}</span></td>
  <td>${r.volumeMultiple==null?'—':'<b>'+r.volumeMultiple+'×</b> prior avg'}${full&&r.priorAvgDailyVolume!=null?`<br><span class="sub">was ~${money(r.priorAvgDailyVolume)}/day</span>`:''}</td>
  <td>${r.isNewRecentHigh?'<span class="pos"><b>New recent high</b></span>':r.distanceToRecentHighPct==null?'—':Math.abs(r.distanceToRecentHighPct).toFixed(1)+'% below recent high'}</td>
  <td>${qualityHtml(r)}</td>
  ${full?`<td><span class="score ${r.revivalScore>=60?'hot':''}">${r.revivalScore}/100</span></td><td>${(r.reasons||[]).map(esc).join('<br>')}</td>`:''}</tr>`).join('')}</table>`;
}
function earlyTable(rows){
  if(!rows||!rows.length)return `<h3>Early activity — dead coins waking up (0)</h3><p>None right now. Quiet coins are checked automatically every 10 minutes while this page/app is open.</p>`;
  return `<h3>Early activity — dead coins waking up (${rows.length})</h3>
  <p class="sub">First 15m volume/activity in dead or quiet coins, before the top gainers page. Whale-size = one 15m candle with whale-size notional vs the coin's quiet average (volume proxy only, not verified whale-wallet tracking).</p>
  <table class="revival"><tr><th>Coin</th><th>Stage</th><th>Price</th><th>Move so far</th><th>15m volume spike</th><th>Volume (USDT / coin)</th><th>Early score</th><th>${T('Quality','Quality')}</th><th>Reasons</th></tr>
  ${rows.map(r=>`<tr><td><a href="#" onclick="analyze('${esc(r.symbol)}');return false">${esc(r.symbol)}</a> ${r.perp?'<span class="badge">PERP</span>':''} ${r.spot?'<span class="badge">SPOT</span>':''}${r.whaleSize?'<br><span class="badge">WHALE-SIZE VOLUME</span>':''}</td>
  <td><b>${esc(r.stage)}</b></td><td>${fmt(r.price)}${firstSeenHtml(r)}</td>
  <td class="${r.change24h>=0?'pos':'neg'}">${r.change24h==null?'—':(r.change24h>=0?'+':'')+r.change24h.toFixed(2)+'%'} 24h<br><span class="sub">${r.move1hPct>=0?'+':''}${r.move1hPct}% last hour</span></td>
  <td><b>${r.spikeMultiple}×</b> quiet 15m avg<br><span class="sub">peak candle ${money(r.peakCandleUsdt)} · was ~${money(r.quietBaseline15mUsdt)}/15m (~${money(r.priorDailyEstUsdt)}/day)</span></td>
  <td>${money(r.usdtVolume)}<br><span class="sub">${r.coinVolume==null?'—':Number(r.coinVolume).toLocaleString(undefined,{maximumFractionDigits:0})} ${r.symbol}</span></td>
  <td><span class="score ${r.earlyScore>=55?'hot':''}">${r.earlyScore}/100</span></td>
  <td>${qualityHtml(r)}</td>
  <td>${(r.reasons||[]).map(esc).join('<br>')}</td></tr>`).join('')}</table>`;
}
function renderRevival(d){
  tagFirstSeen(d);
  const showLate=(()=>{try{return localStorage.getItem('showLate')==='1';}catch(e){return false;}})();
  const quality=r=>{r.quality=revivalQuality(r);return r;};
  const isLate=r=>r.quality&&r.quality.late;
  const early=(d.early||[]).map(quality).filter(r=>showLate||!isLate(r))
    .sort((a,b)=>b.quality.score-a.quality.score);
  const revival=(d.revival||[]).map(quality).filter(r=>showLate||!isLate(r))
    .sort((a,b)=>b.quality.score-a.quality.score);
  const gainers=(d.topGainers||[]).map(quality).filter(r=>showLate||!isLate(r));
  const hiddenLate=((d.early||[]).length-early.length)+((d.revival||[]).length-revival.length)+((d.topGainers||[]).length-gainers.length);
  $('#revival').innerHTML=`<p class="sub">${esc(d.rules)} Early-scanned ${d.earlyScanned??'—'} quiet coins and ${d.scanned} revival candidates from ${d.listed} listed. ${esc(d.note||'')}</p>
  <p class="hint"><b>EARLY</b> = coin first appeared in this list before a +10% 24h move (caught before the pump). <b>LATE</b> = it had already risen over +10% when first seen here (like Binance top gainers). First-seen time and move since first appearance are saved in your browser.</p>`+
    (showLate?'':`<p class="hint">${T(`<b>${hiddenLate} LATE picks hidden</b> (already up >10% in 24h when first seen). In the 4-day live test late picks averaged -7.49% and only 2/65 pumped, while early picks averaged +2.74%. Tick "Show LATE picks" above to see them anyway.`,`<b>${hiddenLate} LATE picks chhupai gayi hain</b> (pehle hi 24h mein +10% se zyada barhi hui). 4 din ke test mein late picks ka average -7.49% tha aur sirf 2/65 pump huin, early picks ka average +2.74% tha. Dekhna hai to upar "Show LATE picks" tick karein.`)}</p>`)+
    earlyTable(early)+
    revivalTable('Dead coin revival — quiet coins suddenly getting volume + hype',revival,true)+
    revivalTable('Top gainers (24h)',gainers,false);
}
let revivalBusy=false;
async function loadRevival(notify){
  if(revivalBusy)return; revivalBusy=true;
  if(!notify)$('#revival').textContent='Scanning dead/quiet coins for first 15m volume/activity…';
  try{const d=await revivalScan(); lastRevivalCheck=Date.now(); renderRevival(d); await checkNewCoinAlerts(d);}
  catch(e){if(!notify)$('#revival').textContent='Error: '+e.message;}
  revivalBusy=false;
}
$('#revival-refresh').onclick=()=>loadRevival(true); // manual refresh also notifies on new coins

// Browser notifications. IMPORTANT Android Chrome fix: `new Notification()`
// throws "Illegal constructor. Use ServiceWorkerRegistration.showNotification()
// instead" on Android, so notifications MUST be shown through the service
// worker registration or they never reach the notification bar. Honest limit:
// these fire while the page/app is open or installed and running. A static
// site has no push server, so fully-closed alerts are not possible alone.
let lastNotifyEvent='';
function setNotifyEvent(msg){lastNotifyEvent=msg;notifyStatus();}
function notifyStatus(){
  const el=$('#notify-status'); if(!el)return;
  const btn=$('#notify-enable'); const testBtn=$('#notify-test');
  if(!('Notification' in window)){el.textContent='Browser notifications are not supported in this browser.';if(btn)btn.disabled=true;if(testBtn)testBtn.hidden=true;return;}
  // One-time permission: once granted it is remembered by the browser (and
  // mirrored in localStorage) — we never ask again on later visits/alerts.
  if(Notification.permission==='granted'){try{localStorage.setItem('notifyEnabled','1');}catch(e){}
    if(btn){btn.textContent='Browser alerts ON';btn.disabled=true;}
    if(testBtn)testBtn.hidden=false;}
  else{if(btn){btn.textContent='Enable browser alerts';btn.disabled=false;}
    if(testBtn)testBtn.hidden=true;}
  const base=Notification.permission==='granted'
    ?'Browser alerts are ON (permission granted once — you will not be asked again). Automatic check every 10 minutes while the app/page is open or installed and running; a notification is sent when a NEW coin enters the Early activity or Dead coin revival list, or the Top gainers top 10. Use "Send test notification" to verify alerts reach your notification bar. No alerts can be sent when fully closed (no push server; Chrome may also limit periodic background sync).'
    :Notification.permission==='denied'
    ?'Browser alerts are blocked. In Chrome: tap the lock/site icon in the address bar (or ⋮ menu → Settings → Site settings → Notifications), allow notifications for this site, then press Enable browser alerts again and use Send test notification to verify.'
    :'Press Enable browser alerts to allow Chrome/browser notifications. You will immediately get a confirmation test notification, then automatic checks every 10 minutes notify you when new early/revival/gainer coins appear, while the app/page is open or installed and running. They cannot be sent when fully closed (no push server).';
  el.textContent=lastNotifyEvent?base+' '+lastNotifyEvent:base;
}
async function ensureSwRegistration(){
  if(!('serviceWorker' in navigator))return null;
  let reg=await navigator.serviceWorker.getRegistration();
  if(!reg)reg=await navigator.serviceWorker.register('sw.js');
  // serviceWorker.ready only resolves once a worker is active; race it so a
  // broken registration cannot hang notification delivery forever.
  const ready=await Promise.race([navigator.serviceWorker.ready,
    new Promise(res=>setTimeout(()=>res(null),4000))]);
  return ready||reg;
}
async function showBrowserNotification(title,body,tag){
  if(!('Notification' in window)){setNotifyEvent('Notification failed: not supported in this browser.');return false;}
  if(Notification.permission!=='granted'){setNotifyEvent('Notification not sent: permission is '+Notification.permission+'. Allow notifications for this site in Chrome site settings.');return false;}
  const options={body,icon:'icons/icon.svg',badge:'icons/icon.svg',tag:tag||'crypto-analyzer',
    renotify:true,vibrate:[200,100,200],timestamp:Date.now(),data:{url:location.href}};
  try{
    const reg=await ensureSwRegistration();
    if(reg&&reg.showNotification){await reg.showNotification(title,options);return true;}
    throw new Error('no service worker registration');
  }catch(e){
    console.error('Service-worker notification failed, trying page Notification:',e);
    try{new Notification(title,options);return true;}
    catch(e2){
      console.error('Notification failed:',e2);
      setNotifyEvent('Notification FAILED to show ('+(e2&&e2.message?e2.message:e2)+'). Check Chrome site settings → Notifications = Allow for this site, and that notifications are not silenced for Chrome in Android settings.');
      return false;
    }
  }
}
async function sendTestNotification(){
  const ok=await showBrowserNotification('Crypto Analyzer alerts are working ✅',
    'Test notification: early dead-coin, revival and top-gainer alerts will appear here in your notification bar. Automatic check every 10 minutes while the app is open/installed.',
    'crypto-analyzer-test');
  setNotifyEvent(ok?'Test notification sent at '+new Date().toLocaleTimeString()+' — check your notification bar. If nothing appeared, allow notifications for this site in Chrome site settings and check Android notification settings for Chrome.'
    :'Test notification could not be shown — see the error above.');
  return ok;
}
// NOTIFY-SELECT-START (pure logic, no DOM — unit-tested in Node)
// Decide which coins are NEW in Early / Revival / Top-gainers-top-10 vs the
// previous check. prevSeen=null means first-ever load: seed silently.
// Overflow beyond maxAlerts stays unseen so it can notify on the next check.
function selectNewCoinAlerts(prevSeen,lists,notified,now,maxAlerts){
  const cats=[['early',lists.early||[]],['revival',lists.revival||[]],
    ['gainers',(lists.topGainers||[]).slice(0,10)]];
  const current={}; for(const [cat,rows] of cats)current[cat]=rows.map(r=>r.symbol);
  if(!prevSeen)return{alerts:[],nextSeen:current,seeded:true};
  const alerts=[]; const picked=new Set(); const overflow={early:[],revival:[],gainers:[]};
  for(const [cat,rows] of cats){
    const prev=new Set(prevSeen[cat]||[]);
    for(const r of rows){
      if(prev.has(r.symbol)||picked.has(r.symbol))continue;
      const score=r.earlyScore??r.revivalScore??Math.round(r.change24h||0);
      const last=(notified||{})[r.symbol];
      if(last&&now-last.t<2*3600*1000&&score<(last.score||0)+15)continue; // 2h cooldown, score jump bypasses
      if(alerts.length>=(maxAlerts||3)){overflow[cat].push(r.symbol);continue;}
      picked.add(r.symbol); alerts.push({category:cat,row:r,score});
    }
  }
  const nextSeen={};
  for(const [cat] of cats)nextSeen[cat]=current[cat].filter(s=>!overflow[cat].includes(s));
  return{alerts,nextSeen,seeded:false};
}
// NOTIFY-SELECT-END
function alertText(a){
  const r=a.row;
  if(a.category==='early')return{title:`Early activity: ${r.symbol} dead coin waking up`,
    body:`15m volume ${r.spikeMultiple}× quiet average${r.whaleSize?' · whale-size volume':''} · price move so far ${r.change24h>=0?'+':''}${Number(r.change24h||0).toFixed(2)}% in 24h · Early score ${r.earlyScore}/100. Analysis only, not financial advice.`,
    tag:'early-'+r.symbol};
  if(a.category==='revival')return{title:`Revival alert: ${r.symbol} ${r.change24h>=0?'+':''}${Number(r.change24h||0).toFixed(1)}% in 24h`,
    body:`Volume ${r.volumeMultiple}× prior average · Revival score ${r.revivalScore}/100${r.isNewRecentHigh?' · New recent high':''}. Analysis only, not financial advice.`,
    tag:'revival-'+r.symbol};
  return{title:`Top gainer: ${r.symbol} ${r.change24h>=0?'+':''}${Number(r.change24h||0).toFixed(1)}% in 24h`,
    body:`New in the Top gainers top 10 (gainer #${r.gainRank??'—'})${r.volumeMultiple!=null?' · Volume '+r.volumeMultiple+'× prior average':''}. Analysis only, not financial advice.`,
    tag:'gainer-'+r.symbol};
}
async function checkNewCoinAlerts(d){
  let state=null; try{state=JSON.parse(localStorage.getItem('revivalSeenV2')||'null');}catch(e){}
  const now=Date.now();
  // Users of the old broken version already granted permission but have no
  // seen-list: treat current coins as new so the fixed alerts actually fire.
  const legacyGranted=!state&&('Notification' in window)&&Notification.permission==='granted'
    &&localStorage.getItem('notifyEnabled')==='1';
  const prevSeen=state?state.seen:(legacyGranted?{early:[],revival:[],gainers:[]}:null);
  const notified=state&&state.notified?state.notified:{};
  const sel=selectNewCoinAlerts(prevSeen,d,notified,now,3);
  const granted=('Notification' in window)&&Notification.permission==='granted';
  let sent=0;
  if(granted&&sel.alerts.length){
    for(const a of sel.alerts){
      const t=alertText(a);
      const ok=await showBrowserNotification(t.title,t.body,t.tag);
      if(ok){notified[a.row.symbol]={t:now,score:a.score};sent++;}
      else{ // do not mark seen/notified: retry on the next check
        sel.nextSeen[a.category]=sel.nextSeen[a.category].filter(s=>s!==a.row.symbol);}
    }
  }else if(!granted&&sel.alerts.length){
    // No permission yet: still record seen so enabling later does not spam
    // old coins; the confirmation test notification proves delivery.
  }
  try{localStorage.setItem('revivalSeenV2',JSON.stringify({seen:sel.nextSeen,notified,lastCheck:now}));}catch(e){}
  if(sent)setNotifyEvent(sent+' new-coin notification(s) sent at '+new Date(now).toLocaleTimeString()+'.');
  else if(granted)setNotifyEvent('Last automatic check '+new Date(now).toLocaleTimeString()+': no new early/revival/top-10 gainer coins since the previous check.');
  return sent;
}
async function registerPeriodicSync(){
  try{
    const reg=await ensureSwRegistration();
    if(reg&&'periodicSync' in reg){
      await reg.periodicSync.register('revival-check',{minInterval:10*60*1000});
      console.log('Periodic background sync registered (Chrome may limit how often it actually runs).');
    }
  }catch(e){console.log('Periodic background sync not available:',e&&e.message?e.message:e);}
}
const notifyEnableBtn=$('#notify-enable');
if(notifyEnableBtn)notifyEnableBtn.onclick=async()=>{
  if(!('Notification' in window)){notifyStatus();return;}
  const wasGranted=Notification.permission==='granted';
  if(!wasGranted){try{await Notification.requestPermission();}catch(e){console.error('requestPermission failed:',e);}}
  notifyStatus();
  if(Notification.permission==='granted'){
    await registerPeriodicSync();
    await sendTestNotification(); // immediate confirmation the bar works
    loadRevival(true);
  }else{
    setNotifyEvent('Permission is '+Notification.permission+'. Allow notifications for this site in Chrome site settings, then try again.');
  }
};
const notifyTestBtn=$('#notify-test');
if(notifyTestBtn)notifyTestBtn.onclick=()=>sendTestNotification();
if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',e=>{
  if(e.data&&e.data.type==='revival-check')loadRevival(true);});
let lastRevivalCheck=0;
setInterval(()=>{ // automatic detection every 10 minutes while open/installed
  if(Date.now()-lastRevivalCheck>=10*60*1000)loadRevival(true);
},60*1000);
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'&&Date.now()-lastRevivalCheck>=10*60*1000)loadRevival(true);});

// Installable PWA (Chrome): service worker + install prompt
if('serviceWorker' in navigator){window.addEventListener('load',()=>{navigator.serviceWorker.register('sw.js').then(()=>{if('Notification' in window&&Notification.permission==='granted')registerPeriodicSync();}).catch(e=>console.error('Service worker registration failed:',e));});}
let deferredInstall=null;
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;const b=$('#install-app');if(b)b.hidden=false;});
const installBtn=$('#install-app');
const isStandalone=window.matchMedia&&window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone===true;
if(installBtn&&!isStandalone)installBtn.hidden=false; // always offer install in the app bar until installed
window.addEventListener('appinstalled',()=>{if(installBtn)installBtn.hidden=true;deferredInstall=null;});
if(installBtn)installBtn.onclick=async()=>{
  if(deferredInstall){deferredInstall.prompt();try{await deferredInstall.userChoice;}catch(e){}deferredInstall=null;installBtn.hidden=true;return;}
  alert(T('To install: tap the Chrome menu (⋮) at the top right, then "Install app" or "Add to Home screen". The app will open full-screen from your home screen like a real app.',
          'Install karne ke liye: upar right par Chrome menu (⋮) dabayein, phir "Install app" ya "Add to Home screen" chunein. App home screen se full-screen khulegi, bilkul asal app ki tarah.'));
};
notifyStatus();
setTimeout(()=>loadRevival(true),1500); // first automatic check on page load, then every 10 minutes; one-time permission already granted is remembered, never re-asked


// ---- Volume required for target prices (inside Deep Direction) ----
let lastVolumeTargets=null;
function volumeTargetsHtml(d){
  const vt=d.volumeTargets; lastVolumeTargets=vt||null;
  if(!vt)return '<h3>Volume required for target prices</h3><p>Not enough candle history to estimate.</p>';
  const row=r=>`<tr><td>${fmt(r.targetPrice)}</td><td class="${r.movePct>=0?'pos':'neg'}">${r.movePct>=0?'+':''}${r.movePct}%</td>
    <td><b>${money(r.estimatedTotal24hVolumeUsdt.typical)}</b><br><span class="sub">range ${money(r.estimatedTotal24hVolumeUsdt.low)} – ${money(r.estimatedTotal24hVolumeUsdt.high)}</span></td>
    <td>${money(r.estimatedAdditionalVolumeUsdt.typical)}<br><span class="sub">range ${money(r.estimatedAdditionalVolumeUsdt.low)} – ${money(r.estimatedAdditionalVolumeUsdt.high)}</span></td>
    <td>${r.multipleVsQuietAverage}× quiet avg<br><span class="sub">${r.multipleVsCurrent24h}× current 24h</span></td>
    <td>${esc(r.confidence)}</td></tr>`;
  return `<h3>Volume required to reach target prices — estimate</h3>
  <p>Current price <b>${fmt(vt.currentPrice)}</b> · Current 24h volume <b>${money(vt.current24hVolumeUsdt)}</b> (${vt.current24hCoinVolume==null?'—':Number(vt.current24hCoinVolume).toLocaleString()} ${esc(d.symbol)}) · Quiet-average day <b>${money(vt.quietAverageDailyVolumeUsdt)}</b> · Current volume is <b>${vt.currentMultipleVsQuiet}×</b> the quiet average.</p>
  <p class="sub">${esc(vt.model.formula)} ${esc(vt.model.basis)}</p>
  ${vt.workedExample?`<p>${esc(vt.workedExample)}</p>`:''}
  <table><tr><th>Target price</th><th>Move needed</th><th>Estimated total USDT volume required during the move</th><th>Additional volume above current 24h</th><th>Volume multiple</th><th>Confidence</th></tr>
  ${vt.targets.map(row).join('')}</table>
  <p><label>Custom target price <input id="deep-custom-target" type="number" step="any" min="0" placeholder="e.g. 0.12"></label>
  <button type="button" onclick="calcCustomVolumeTarget()">Calculate volume for custom target</button></p>
  <div id="deep-custom-result"></div>
  <p class="sub"><b>Estimate only — not a guarantee.</b> ${esc(vt.disclaimer)}</p>`;
}
window.calcCustomVolumeTarget=function(){
  const vt=lastVolumeTargets; const el=$('#deep-custom-result'); if(!vt||!el)return;
  const target=parseFloat(($('#deep-custom-target')||{}).value);
  if(!(target>0)||target===vt.currentPrice){el.textContent='Enter a target price above 0 and different from the current price.';return;}
  const model=target>vt.currentPrice?vt.model.up:vt.model.down;
  const move=Math.abs(Math.log(target/vt.currentPrice));
  const totalFor=a=>vt.quietAverageDailyVolumeUsdt*Math.max(0.05,Math.min(5000,move/a));
  const typical=totalFor(model.aTypical),low=totalFor(model.aStrong),high=totalFor(model.aWeak);
  const pctMove=((target/vt.currentPrice)-1)*100;
  el.innerHTML=`<p>Target <b>${fmt(target)}</b> (${pctMove>=0?'+':''}${pctMove.toFixed(2)}% from ${fmt(vt.currentPrice)}): estimated total USDT volume required during the move <b>${money(typical)}</b> (range ${money(low)} – ${money(high)}), additional above current 24h about <b>${money(Math.max(0,typical-vt.current24hVolumeUsdt))}</b>, about <b>${(typical/vt.quietAverageDailyVolumeUsdt).toFixed(2)}×</b> the quiet-average day. Confidence: ${esc(model.confidence)}. Estimate only — order-book depth and selling pressure can change this completely.</p>`;
};

// ---- Liquidation Calculator (separate section) ----
function renderLiquidation(){
  const el=$('#liq-result'); if(!el)return;
  const num=id=>parseFloat(($('#'+id)||{}).value);
  const r=liquidation({wallet:num('liq-wallet'),margin:num('liq-margin'),
    leverage:num('liq-leverage'),entryPrice:num('liq-entry'),
    maintenanceRatePct:num('liq-maintenance'),mode:$('#liq-mode').value});
  if(r.error){el.innerHTML=`<p class="neg"><b>${esc(r.error)}</b></p>`;return;}
  const sym=($('#liq-symbol').value||'BTC').toUpperCase();
  const row=x=>`<tr><td><b>${x.direction==='long'?'Long (up)':'Short (down)'}</b></td><td>${x.mode}</td>
    <td><b>${fmt(x.liquidationPrice)}</b></td><td>${x.moveToLiquidationPct}% ${x.direction==='long'?'down':'up'}</td>
    <td>${money2(x.lossAtLiquidationUsdt)}</td><td>${money2(x.remainingWalletUsdt)}</td></tr>`;
  el.innerHTML=`
  <p>Position size: <b>${money(r.positionSizeUsdt)}</b> (${money(r.marginUsdt)} margin × ${r.leverage}×) ·
  Quantity: <b>${Number(r.quantity).toLocaleString(undefined,{maximumFractionDigits:6})} ${esc(sym)}</b> ·
  Entry: <b>${fmt(r.entryPrice)}</b> · Wallet: <b>${money(r.walletUsdt)}</b> · Maintenance rate: <b>${r.maintenanceRatePct}%</b> (editable — exchanges and tiers differ)</p>
  ${r.warnings.map(w=>`<p class="neg"><b>⚠️ ${esc(w)}</b></p>`).join('')}
  ${liqRiskHtml(r)}
  <table><tr><th>Direction</th><th>Margin mode</th><th>Estimated liquidation price</th><th>Move to liquidation</th><th>Loss at liquidation</th><th>Remaining wallet</th></tr>
  ${r.rows.map(row).join('')}</table>
  <p class="sub">Formulas: isolated long liquidation ≈ ${esc(r.formulas.isolatedLong)}; isolated short ≈ ${esc(r.formulas.isolatedShort)}; cross: ${esc(r.formulas.cross)}. In isolated mode only the margin used backs the position; in cross mode the whole wallet backs it, so liquidation is further away but can lose much more.</p>
  <h4>Profit / loss at price moves (${esc($('#liq-mode').value)} margin, capped at liquidation)</h4>
  <table><tr><th>Price move</th><th>Price</th><th>Long PnL</th><th>Short PnL</th></tr>
  ${r.pnlTable.map(p=>`<tr><td>${p.priceMovePct>=0?'+':''}${p.priceMovePct}%</td><td>${fmt(p.price)}</td>
    <td class="${p.longPnlUsdt>=0?'pos':'neg'}">${money(p.longPnlUsdt)}${p.longLiquidated?' <b>LIQUIDATED</b>':''}</td>
    <td class="${p.shortPnlUsdt>=0?'pos':'neg'}">${money(p.shortPnlUsdt)}${p.shortLiquidated?' <b>LIQUIDATED</b>':''}</td></tr>`).join('')}</table>
  <p class="sub"><b>Approximation only.</b> ${esc(r.disclaimer)}</p>`;
}
async function loadLiquidationPrice(){
  const sym=($('#liq-symbol').value||'BTC').trim().toUpperCase().replace(/USDT$/,'');
  $('#liq-symbol').value=sym;
  const status=$('#liq-price-status');
  try{
    const price=await fetchLivePrice(sym);
    if(!(price>0))throw new Error('price not found');
    $('#liq-entry').value=price;
    if(status)status.textContent='Live '+sym+' price loaded: '+fmt(price)+' — you can also type any manual entry price.';
  }catch(e){
    if(status)status.textContent='Could not load live price for '+sym+' ('+e.message+'). Type the entry price manually — the calculator works offline/manual too.';
  }
  renderLiquidation();
}
function initLiquidation(){
  if(!$('#liq-result'))return;
  ['liq-wallet','liq-margin','liq-leverage','liq-entry','liq-maintenance','liq-mode','liq-direction']
    .forEach(id=>{const n=$('#'+id);if(n)n.addEventListener('input',renderLiquidation);if(n)n.addEventListener('change',renderLiquidation);});
  const fetchBtn=$('#liq-fetch'); if(fetchBtn)fetchBtn.onclick=loadLiquidationPrice;
  const form=$('#liq-form'); if(form)form.onsubmit=e=>{e.preventDefault();loadLiquidationPrice();};
  renderLiquidation();
  loadLiquidationPrice(); // default example: BTC live price, $100 wallet, $10 margin, 150x
}

async function fetchLivePrice(sym){
  const list=await allCoins(); const c=list.find(x=>x.symbol===sym);
  if(c&&c.price>0)return c.price;
  throw new Error('coin not in Binance/Gate.io USDT listings');
}


// ---- Improvements (fork additions): track record, early/late first-seen,
// tokenized-stock toggle, derivatives (OI/L-S/liquidation estimate), risk
// score, alerts + Telegram webhook, paper trading, unlock summary,
// spot-vs-futures volume, simple Roman Urdu mode. Pure logic mirrors
// lib/improvements.js (unit-tested there). Free public APIs + localStorage
// only; unavailable data is labelled unavailable, never invented. ----
const _clampImp = (x, a, b) => Math.max(a, Math.min(b, x));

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
  const add = (name, score, detail) => components.push({ name, score: Math.round(_clampImp(score, 0, 100)), detail });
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
  const lev = _clampImp(+trade.leverage || 1, 1, 125);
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

// ---- Accuracy layer (same code as lib/accuracy.js) ----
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


// ---- Accuracy UI: verdict, calibration, ML, risk panel, backtest tab ----
function loadBacktestCalibration(){
  const bt=safeParse('backtestCache',null);
  if(bt&&bt.calibration&&Date.now()-bt.t<7*24*3600*1000)return bt.calibration;
  return null; // calibratedProbability falls back to DEFAULT_CALIBRATION
}
function loadBacktestMl(){
  const bt=safeParse('backtestCache',null);
  if(bt&&bt.ml&&Date.now()-bt.t<7*24*3600*1000)return bt.ml;
  return null;
}
function verdictHtml(d){
  if(!d.verdict)return '';
  const v=d.verdict,cal=d.calibration||{};
  const cls=v.action==='LONG LEAN'?'pos':v.action==='SHORT LEAN'?'neg':'';
  const actionTxt=v.action==='NO TRADE'?T('NO TRADE — WAIT','NO TRADE — INTEZAR KARO')
    :v.action==='LONG LEAN'?T('LONG LEAN','LONG LEAN (upar ki taraf)')
    :T('SHORT LEAN','SHORT LEAN (neeche ki taraf)');
  const gradeTxt=v.grade==='Strong'?T('Strong','Mazboot'):v.grade==='Moderate'?T('Moderate','Darmiyana'):T('Weak','Kamzor');
  const mlTxt=d.ml?`<br>${T('ML model (logistic regression trained on 11 months of indicator history, walk-forward tested)','ML model (11 mahine ki history par trained, walk-forward test shuda)')}: <b>${d.ml.bullishPct}% bullish</b>${DEFAULT_ML?` <span class="sub">(${T('its out-of-sample test hit rate was','is ka out-of-sample test hit rate tha')} ${DEFAULT_ML.testHitRatePct}%, n=${DEFAULT_ML.testSamples}; ${T('always-down baseline','hamesha-down baseline')} ${DEFAULT_ML.baselineHitRatePct}%)</span>`:''}`:'';
  return `<div class="summary verdict-box">
    <h3>${T('Decision filter — trade or wait?','Faisla filter — trade ya intezar?')}</h3>
    <p class="verdict ${cls}">${actionTxt} · ${T('Signal grade','Signal grade')}: ${gradeTxt}</p>
    <p>${T('Raw indicator score','Raw indicator score')}: <b>${d.bullish}% bullish</b> →
    ${T('Calibrated probability (what actually happened historically at this score)','Calibrated probability (is score par asal mein pehle kya hua tha)')}: <b>${cal.calibrated}% ${T('chance of rising in 24h','24h mein upar jane ka chance')}</b>
    <span class="sub">${esc(cal.source||'')}</span>${mlTxt}</p>
    <p class="hint">${T('Why calibrated differs from raw: in the 11-month backtest the raw score ran contrarian at 24h — coins scoring 60-69% bullish actually rose only ~41% of the time, while 30-39% scores rose ~56%. The verdict therefore uses the calibrated number. That pattern may not repeat; it is history, not a promise.','Calibrated raw se alag kyun hai: 11 mahine ke backtest mein raw score 24h par ulta chala — 60-69% bullish score walay coins asal mein sirf ~41% dafa upar gaye, jabke 30-39% walay ~56% upar gaye. Is liye verdict calibrated number par hai. Ye pattern dobara ho, zaroori nahi; ye history hai, wada nahi.')}</p>
    <ul>${v.reasons.map(r=>`<li>${esc(r)}</li>`).join('')}</ul>
    <p>${d.trend?`${T('Daily trend','Daily trend')}: <b>${esc(d.trend.label)}</b> (EMA50 ${fmt(d.trend.ema50)}${d.trend.ema200?`, EMA200 ${fmt(d.trend.ema200)}`:''}) · `:''}
    ${d.regime?`${T('BTC regime','BTC regime')}: <b>${esc(d.regime.label)}</b>${d.regime.change7dPct!=null?` (7d ${d.regime.change7dPct>=0?'+':''}${d.regime.change7dPct}%)`:''} · `:''}
    ${d.mtf?`${T('Timeframe alignment','Timeframe alignment')}: <b>${d.mtf.aligned}/${d.mtf.total}</b> (${esc(d.mtf.detail)})`:''}</p>
    <p class="hint">${T('NO TRADE means the evidence is too weak or conflicting — most days that is the honest answer. Selective trading (only Moderate/Strong, trend-aligned) is how accuracy rises; it does not reach a guaranteed 60-70%.','NO TRADE ka matlab hai saboot kamzor ya uljha hua hai — zyada tar din yehi sach jawab hai. Sirf Moderate/Strong aur trend ke sath walay mauqe lene se accuracy barhti hai; 60-70% ki guarantee phir bhi nahi hoti.')}</p>
  </div>`;
}
function qualityHtml(r){
  const q=r.quality||revivalQuality(r);
  if(!q)return '—';
  const cls=q.score>=70?'pos':q.score<50?'neg':'';
  return `<span class="score ${cls}">${q.score}/100</span><br><span class="sub">${esc(q.label)}</span>`
    +(q.warnings.length?`<br><span class="sub">${q.warnings.map(esc).join('<br>')}</span>`:'');
}
function derivativesAdjustmentHtml(dv,meta,ctx){
  if(!dv||!ctx||!ctx.verdict)return '';
  const adj=ctx.derivativesAdj||derivativesAdjustment({funding:meta?meta.funding:null,
    oiChange24hPct:dv.oiChange24hPct,longShortRatio:dv.longShortRatio,
    bullish:ctx.calibration?ctx.calibration.calibrated:ctx.bullish});
  if(!adj.points&&!adj.warnings.length&&!adj.confirmations.length)return `<h4>${T('Derivatives confirmation check','Derivatives confirmation check')}</h4><p class="hint">${T('No contradiction: funding / open interest / long-short positioning are not extreme against this signal (0 pts adjustment, already included in the verdict).','Koi contradiction nahi: funding / open interest / long-short positioning is signal ke khilaf extreme nahi hai (0 pts adjustment, verdict mein shamil hai).')}</p>`;
  return `<h4>${T('Derivatives confirmation check','Derivatives confirmation check')}</h4>
  <p>${T('Adjustment to bullish probability','Bullish probability mein adjustment')}: <b class="${adj.points>0?'pos':adj.points<0?'neg':''}">${adj.points>0?'+':''}${adj.points} pts</b>
  <span class="sub">${T('(funding / open interest / long-short crowd — extreme positioning against your direction is a warning, not confirmation)','(funding / open interest / long-short bheed — aap ki direction ke khilaf extreme positioning warning hai, confirmation nahi)')}</span></p>
  ${adj.warnings.length?`<ul>${adj.warnings.map(w=>`<li class="neg">${esc(w)}</li>`).join('')}</ul>`:''}
  ${adj.confirmations.length?`<ul>${adj.confirmations.map(w=>`<li class="pos">${esc(w)}</li>`).join('')}</ul>`:''}`;
}
function riskPanelHtml(symbol,price,ctx){
  const dir=ctx&&ctx.verdict?ctx.verdict.direction:1;
  const sug=ctx?suggestedStopTarget({price,atr:ctx.atr,
    support:ctx.nearestSupport?ctx.nearestSupport.price:null,
    resistance:ctx.nearestResistance?ctx.nearestResistance.price:null,
    direction:dir||1}):null;
  const stop=sug?sug.stop:price*0.97,target=sug?sug.target:price*1.06;
  return `<h3>${T('Risk panel — position size & R:R','Risk panel — position size aur R:R')}</h3>
  <p class="hint">${T('Accuracy alone does not make money — position size and reward:risk do. Suggested stop/target from ATR and nearest support/resistance','Sirf accuracy se paisa nahi banta — position size aur reward:risk se banta hai. Suggested stop/target ATR aur qareebi support/resistance se hai')}${sug?` (${esc(sug.basis)})`:''}. ${T('Edit any number; size updates live.','Koi bhi number badlein; size khud update hoga.')}</p>
  <form class="calc-form" onsubmit="return false">
    <label>${T('Account ($)','Account ($)')} <input id="rk-account" type="number" step="any" min="0" value="1000" oninput="calcRisk()"></label>
    <label>${T('Risk per trade (%)','Har trade ka risk (%)')} <input id="rk-risk" type="number" step="any" min="0" value="1" oninput="calcRisk()"></label>
    <label>${T('Entry price','Entry price')} <input id="rk-entry" type="number" step="any" min="0" value="${price||''}" oninput="calcRisk()"></label>
    <label>Stop loss <input id="rk-stop" type="number" step="any" min="0" value="${stop?+stop.toPrecision(6):''}" oninput="calcRisk()"></label>
    <label>Target <input id="rk-target" type="number" step="any" min="0" value="${target?+target.toPrecision(6):''}" oninput="calcRisk()"></label>
  </form>
  <div id="rk-result"></div>`;
}
window.calcRisk=function(){
  const el=document.getElementById('rk-result');if(!el)return;
  const val=id=>parseFloat((document.getElementById(id)||{}).value);
  const r=positionSize({account:val('rk-account'),riskPct:val('rk-risk'),
    entry:val('rk-entry'),stop:val('rk-stop'),target:val('rk-target')});
  if(!r){el.innerHTML=`<p class="hint">${T('Enter account, risk %, entry and a stop different from entry.','Account, risk %, entry aur entry se alag stop likhein.')}</p>`;return;}
  el.innerHTML=`<p>${T('Risk amount','Risk amount')}: <b>${money2(r.riskUsdt)}</b> ·
  ${T('Position size','Position size')}: <b>${r.units} coins</b> (${money2(r.notionalUsdt)} ${T('notional','notional')}) ·
  ${T('Stop distance','Stop distance')}: <b>${r.stopDistPct}%</b>
  ${r.rr!=null?`· R:R <b class="${r.rr>=1.5?'pos':'neg'}">${r.rr}</b> · ${T('Reward if target hits','Target lage to munafa')}: <b>${money2(r.rewardUsdt)}</b> (${r.targetDistPct}%)`:''}</p>
  ${r.warning?`<p class="risk-note"><b>${esc(r.warning)}</b></p>`:''}`;
};
// Revival LATE toggle
const lateToggle=document.getElementById('show-late');
if(lateToggle){
  try{lateToggle.checked=localStorage.getItem('showLate')==='1';}catch(e){}
  lateToggle.onchange=()=>{try{localStorage.setItem('showLate',lateToggle.checked?'1':'0');}catch(e){}
    loadRevival(false);};
}
// ---- Backtest tab ----
const BACKTEST_COINS=['BTC','ETH','SOL','BNB','XRP','DOGE'];
async function runBacktest(){
  const all=[];
  for(const coin of BACKTEST_COINS){
    const d=await candles(coin,'4h',2000);
    const bt=backtestCandles(d.candles,(c,o)=>analyzeCandles(c,{...o,weights:DEFAULT_INDICATOR_WEIGHTS}),
      {window:200,horizon:6,step:6,flatPct:0.5});
    if(bt)all.push(...bt.rawSamples);
  }
  all.sort((a,b)=>(a.t||0)-(b.t||0));
  const summary=summarizeBacktest(all,{flatPct:0.5});
  const ml=trainLogistic(all,{flatPct:0.5});
  const calibration={buckets:summary.buckets.map(b=>({label:b.label,min:b.min,max:b.max,
    count:b.count,decided:b.decided,rosePct:b.rosePct})),
    samples:summary.samples,coins:BACKTEST_COINS,days:333,
    horizon:'24h (6 x 4h candles)',generatedAt:new Date().toISOString()};
  const cache={t:Date.now(),summary:{...summary,rawSamples:undefined},ml,calibration};
  try{localStorage.setItem('backtestCache',JSON.stringify(cache));}catch(e){}
  return cache;
}
function backtestHtml(bt){
  const s=bt.summary,ml=bt.ml;
  const stat=(label,x)=>`<tr><td>${label}</td><td>${x.count}</td><td>${x.hitRatePct==null?'—':x.hitRatePct+'%'}</td><td>${x.avgSignedMovePct==null?'—':(x.avgSignedMovePct>=0?'+':'')+x.avgSignedMovePct+'%'}</td></tr>`;
  return `<p class="hint">${T('Walk-forward replay: every 24h the tool scored BTC/ETH/SOL/BNB/XRP/DOGE using only past candles (no lookahead), then the next 24h move was checked. Flat moves (±0.5%) excluded from hit rates. Past performance does not guarantee future results; fees, slippage and funding are NOT included, and the coin list has survivorship bias.','Walk-forward replay: har 24h tool ne BTC/ETH/SOL/BNB/XRP/DOGE ko sirf purani candles se score kiya (koi lookahead nahi), phir agle 24h ka move check hua. Flat moves (±0.5%) hit rate se bahar hain. Purani performance mustaqbil ki guarantee nahi; fees, slippage aur funding shamil NAHI hain, aur coin list mein survivorship bias hai.')}</p>
  <p>${T('Samples','Samples')}: <b>${s.samples}</b> · ${T('Overall hit rate','Kul hit rate')}: <b>${s.overall.hitRatePct}%</b> ·
  ${T('Selective (only |score-50| ≥ 10)','Selective (sirf |score-50| ≥ 10)')}: <b>${s.selective.hitRatePct}%</b> (n=${s.selective.count})</p>
  <h4>${T('Hit rate by signal strength','Signal strength ke hisab se hit rate')}</h4>
  <table><tr><th>${T('Band','Band')}</th><th>n</th><th>${T('Hit %','Hit %')}</th><th>${T('Avg signed move','Avg signed move')}</th></tr>
  ${s.byStrength.map(x=>stat(esc(x.label),x)).join('')}
  ${stat(T('Long calls (score ≥ 58)','Long calls (score ≥ 58)'),s.long)}
  ${stat(T('Short calls (score ≤ 42)','Short calls (score ≤ 42)'),s.short)}</table>
  <h4>${T('Calibration — raw score vs what actually happened','Calibration — raw score vs asal mein kya hua')}</h4>
  <table><tr><th>${T('Raw score','Raw score')}</th><th>n</th><th>${T('Actually rose in 24h','Asal mein 24h mein upar gaya')}</th></tr>
  ${s.buckets.map(b=>`<tr><td>${esc(b.label)}</td><td>${b.decided}</td><td>${b.rosePct==null?'—':b.rosePct+'%'}</td></tr>`).join('')}</table>
  <h4>${T('Per-indicator hit rate (24h) — weights in the score come from this','Har indicator ka hit rate (24h) — score ke weights yahin se ate hain')}</h4>
  <table><tr><th>Indicator</th><th>n</th><th>${T('Hit %','Hit %')}</th><th>Weight</th></tr>
  ${s.perIndicator.map(p=>`<tr><td>${esc(p.name)}</td><td>${p.samples}</td><td class="${p.hitRatePct>=52?'pos':p.hitRatePct<47?'neg':''}">${p.hitRatePct}%</td><td>${DEFAULT_INDICATOR_WEIGHTS[p.name]!=null?DEFAULT_INDICATOR_WEIGHTS[p.name]:1}</td></tr>`).join('')}</table>
  ${ml?`<h4>${T('ML model — logistic regression, walk-forward','ML model — logistic regression, walk-forward')}</h4>
  <p>${T('Trained on the first 70% of history, tested on the last 30% it never saw','Pehle 70% history par trained, aakhri 30% par test jo is ne kabhi nahi dekha')}:
  ${T('test hit rate','test hit rate')} <b>${ml.testHitRatePct}%</b> (n=${ml.testSamples}),
  ${T('strong ML signals only','sirf mazboot ML signals')} <b>${ml.testStrongHitRatePct==null?'—':ml.testStrongHitRatePct+'%'}</b> (n=${ml.testStrongSamples}),
  ${T('always-majority baseline','hamesha-majority baseline')} ${ml.baselineHitRatePct}%.
  ${T('That is the honest level: better than the raw score, nowhere near a guaranteed 60-70%.','Yehi asal level hai: raw score se behtar, lekin 60-70% ki guarantee se bohat door.')}</p>`:''}
  <p class="sub">${T('Last run','Aakhri run')}: ${new Date(bt.t).toLocaleString()} · ${T('cached in your browser for 7 days; Analyzer calibration uses this when fresh','browser mein 7 din cache; Analyzer calibration taza ho to yehi istemal karti hai')}</p>`;
}
function renderBacktestTab(){
  const el=document.getElementById('backtest');if(!el)return;
  const bt=safeParse('backtestCache',null);
  el.innerHTML=`<p><button type="button" id="backtest-run">${T('Run backtest now (BTC/ETH/SOL/BNB/XRP/DOGE, ~11 months of 4h candles)','Backtest chalao (BTC/ETH/SOL/BNB/XRP/DOGE, ~11 mahine ki 4h candles)')}</button></p>
  <div id="backtest-result">${bt&&bt.summary?backtestHtml(bt)
    :`<p class="hint">${T('No backtest run in this browser yet. The Analyzer already uses calibration/weights/ML from an offline run of the same backtest; run it here to refresh them with live data.','Is browser mein abhi backtest nahi chala. Analyzer pehle se isi backtest ke offline run ki calibration/weights/ML istemal kar raha hai; yahan chala kar live data se refresh karein.')}</p>`}</div>`;
  const btn=document.getElementById('backtest-run');
  if(btn)btn.onclick=async()=>{btn.disabled=true;
    document.getElementById('backtest-result').textContent=T('Running backtest — fetching history and replaying the score…','Backtest chal raha hai — history la kar score replay ho raha hai…');
    try{const fresh=await runBacktest();
      document.getElementById('backtest-result').innerHTML=backtestHtml(fresh);
    }catch(e){document.getElementById('backtest-result').textContent='Error: '+e.message;}
    btn.disabled=false;};
}

// ---- Simple / Roman Urdu mode ----
let LANG=(()=>{try{return localStorage.getItem('lang')||'en';}catch(e){return 'en';}})();
const T=(en,ur)=>LANG==='ur'?ur:en;
function applyLang(){
  const b=$('#lang-toggle');if(b)b.textContent=LANG==='ur'?'English mode':'Simple Urdu mode';
  document.querySelectorAll('[data-en]').forEach(el=>{el.textContent=LANG==='ur'?el.dataset.ur:el.dataset.en;});
}
const langBtn=$('#lang-toggle');
if(langBtn)langBtn.onclick=()=>{LANG=LANG==='ur'?'en':'ur';try{localStorage.setItem('lang',LANG);}catch(e){}
  applyLang();
  // Re-render already-visible results so the language change is seen at once
  // (previously only the button label + hidden My Tools tab changed).
  if(lastAnalyzeData)renderAnalyzeResult(lastAnalyzeData);
  if(lastDeepData)renderDeep(lastDeepData);
  renderMyTools();renderBacktestTab();};
const URDU_HINTS=`<div class="summary"><h3>Asan Urdu mein samjhein</h3><ul>
<li><b>Bullish %</b> — indicators kitna upar ki taraf ishara kar rahe hain. Ye guarantee nahi, sirf andaza hai.</li>
<li><b>RSI</b> — kharidari vs bikwali ka pressure. 70 se upar = overbought (price zyada khinch gaya), 30 se neeche = oversold.</li>
<li><b>Funding</b> — long walay (upar ki bet) short walon ko pay karte hain jab funding positive ho. Zyada funding = longs bheed mein hain, girawat tez ho sakti hai.</li>
<li><b>ADX</b> — trend kitna mazboot hai, chahe upar ho ya neeche.</li>
<li><b>ATR</b> — aam candle ka size. ATR zyada = bare aur tez moves, zyada risk.</li>
<li><b>Ladder</b> — kis price level tak pohanchne ka kitna chance hai (volatility par mabni andaza).</li>
<li><b>Evidence %</b> — tamam technical saboot mila kar score. Astrology wala hissa sirf entertainment hai, saboot nahi.</li>
<li><b>Open Interest</b> — futures mein kul kitna paisa phansa hai. OI zyada + funding extreme = squeeze ka risk.</li>
<li><b>Spot vs Futures volume</b> — spot asal kharidari hai, futures leverage hai. Sirf futures volume wala pump kamzor hota hai.</li>
</ul></div>`;

// ---- Derivatives data: Binance futures public API, Gate.io fallback ----
async function derivativesData(symbol){
  const out={symbol,source:null,openInterestUsdt:null,oiChange24hPct:null,
    longShortRatio:null,topTraderRatio:null,longUsers:null,shortUsers:null,note:''};
  // Binance (free, no key; geo-blocked in some regions -> graceful fallback)
  try{
    const [oi,ls,top,hist]=await Promise.all([
      getJSON(`https://fapi.binance.com/fapi/v1/openInterest?symbol=${symbol}USDT`),
      getJSON(`https://fapi.binance.com/futures/data/globalLongShortAccountRatio?symbol=${symbol}USDT&period=1h&limit=1`).catch(()=>null),
      getJSON(`https://fapi.binance.com/futures/data/topLongShortAccountRatio?symbol=${symbol}USDT&period=1h&limit=1`).catch(()=>null),
      getJSON(`https://fapi.binance.com/futures/data/openInterestHist?symbol=${symbol}USDT&period=1h&limit=25`).catch(()=>null),
    ]);
    const coins=await allCoins().catch(()=>[]);
    const meta=coins.find(c=>c.symbol===symbol);
    if(oi&&+oi.openInterest>0&&meta)out.openInterestUsdt=Math.round(+oi.openInterest*meta.price);
    if(Array.isArray(ls)&&ls[0])out.longShortRatio=+ls[0].longShortRatio;
    if(Array.isArray(top)&&top[0])out.topTraderRatio=+top[0].longShortRatio;
    if(Array.isArray(hist)&&hist.length>1){
      const first=+hist[0].sumOpenInterestValue,lastV=+hist[hist.length-1].sumOpenInterestValue;
      if(first>0)out.oiChange24hPct=+(((lastV/first)-1)*100).toFixed(2);
    }
    if(out.openInterestUsdt||out.longShortRatio)out.source='Binance futures public API';
  }catch(e){/* fall through to Gate */}
  if(!out.source){
    try{
      const g=await openInterest(symbol);
      if(g){out.openInterestUsdt=g.usdtApprox;out.longUsers=g.longUsers;out.shortUsers=g.shortUsers;
        if(g.longUsers&&g.shortUsers)out.longShortRatio=+(g.longUsers/g.shortUsers).toFixed(3);
        out.source='Gate.io perpetuals (Binance futures unreachable from this region)';}
    }catch(e){}
  }
  if(!out.source)out.note='Derivatives data unavailable from free public APIs for this coin right now — not invented.';
  return out;
}
function derivativesHtml(dv,price,funding){
  if(!dv||!dv.source)return `<h3>${T('Derivatives — open interest, long/short, liquidations','Derivatives — open interest, long/short, liquidations')}</h3>
    <p class="sub">${esc(dv?dv.note:'Unavailable.')}</p>`;
  const lsTxt=dv.longShortRatio!=null
    ?`${dv.longShortRatio} (${dv.longShortRatio>1?'more long accounts than short':dv.longShortRatio<1?'more short accounts than long':'balanced'})`:'—';
  const clusters=liquidationClusters(price,dv.openInterestUsdt);
  const clusterRows=rows=>rows.map(r=>`<tr><td>${r.leverage}×</td><td>${fmt(r.price)}</td><td>${r.estUsdt!=null?money(r.estUsdt):'—'}</td></tr>`).join('');
  return `<h3>${T('Derivatives — open interest, long/short, liquidations','Derivatives — open interest, long/short, liquidations')}</h3>
  <p>Open interest: <b>${dv.openInterestUsdt!=null?money(dv.openInterestUsdt):'—'}</b>${dv.oiChange24hPct!=null?` (<span class="${dv.oiChange24hPct>=0?'pos':'neg'}">${dv.oiChange24hPct>=0?'+':''}${dv.oiChange24hPct}%</span> vs ~24h ago)`:''}
  · Long/short account ratio: <b>${lsTxt}</b>${dv.topTraderRatio!=null?` · Top traders ratio: <b>${dv.topTraderRatio}</b>`:''}
  ${dv.longUsers!=null?` · Long users ${Number(dv.longUsers).toLocaleString()} / Short users ${Number(dv.shortUsers).toLocaleString()}`:''}
  · Funding: <b>${funding==null?'—':(funding*100).toFixed(4)+'%'}</b>${fundingExtreme(funding)?' <span class="neg"><b>EXTREME — crowded positioning, squeeze risk</b></span>':''}</p>
  <p class="sub">Source: ${esc(dv.source)}. ${T('Rising OI + extreme funding = leveraged crowd; a move against them can cascade through liquidations.','OI barhna + funding extreme = leverage ki bheed; ulta move liquidations ka silsila chala sakta hai.')}</p>
  ${clusters?`<div class="grid"><div><h4>Estimated long-liquidation zones below</h4>
    <table><tr><th>Leverage tier</th><th>Price</th><th>Est. OI</th></tr>${clusterRows(clusters.longLiquidationsBelow)}</table></div>
  <div><h4>Estimated short-liquidation zones above</h4>
    <table><tr><th>Leverage tier</th><th>Price</th><th>Est. OI</th></tr>${clusterRows(clusters.shortLiquidationsAbove)}</table></div></div>
  <p class="sub">${esc(clusters.note)}</p>`:''}`;
}
function riskUnlockHtml(fund,meta,atrPct){
  const risk=riskScore({fdv:fund?fund.fullyDilutedValuation:null,marketCap:fund?fund.marketCap:null,
    circulating:fund?fund.circulatingSupply:null,maxSupply:fund?fund.maxSupply:null,
    volume24h:fund?fund.totalVolume24h:(meta?meta.usdtVolume:null),atrPct,
    funding:meta?meta.funding:null});
  const unlock=unlockInfo(fund);
  const riskCls=risk.label==='High'?'neg':risk.label==='Medium'?'':'pos';
  return `<h3>${T('Risk score & unlocks','Risk score aur unlocks')}</h3>
  <p>${T('Risk score','Risk score')}: <b class="${riskCls}">${risk.score==null?'Unknown':risk.score+'/100 — '+risk.label+' risk'}</b></p>
  ${risk.components.length?`<table><tr><th>Component</th><th>Risk</th><th>Detail</th></tr>
    ${risk.components.map(c=>`<tr><td>${esc(c.name)}</td><td>${c.score}/100</td><td>${esc(c.detail)}</td></tr>`).join('')}</table>`:''}
  <p class="sub">${esc(risk.note)}</p>
  <h4>${T('Unlock / supply','Unlock / supply')}</h4>
  ${unlock.available?`<p>Circulating: <b>${Number(unlock.circulating).toLocaleString(undefined,{maximumFractionDigits:0})}</b>
    ${unlock.total?` · Total: <b>${Number(unlock.total).toLocaleString(undefined,{maximumFractionDigits:0})}</b>`:''}
    ${unlock.max?` · Max: <b>${Number(unlock.max).toLocaleString(undefined,{maximumFractionDigits:0})}</b>`:''}
    ${unlock.pctUnlocked!=null?` · <b>${unlock.pctUnlocked}% unlocked</b>`:''}
    ${unlock.fdvRatio!=null?` · FDV/market cap: <b>${unlock.fdvRatio}×</b>`:''}</p>`:''}
  <p class="sub">${esc(unlock.note)}</p>`;
}
function spotFuturesHtml(meta){
  if(!meta)return '';
  const spot=meta.spotVolume,perp=meta.perpVolume;
  if(spot==null&&perp==null)return '';
  const total=(spot||0)+(perp||0);
  const spotPct=total?Math.round((spot||0)/total*100):null;
  const verdict=spotPct==null?'':spotPct>=40
    ?T('Healthy spot share — real buying is a big part of this volume.','Spot ka hissa acha hai — asal kharidari volume ka bara hissa hai.')
    :spotPct>=15?T('Mostly futures volume — leverage is driving this move more than spot buying.','Zyada tar futures volume hai — move leverage se chal raha hai, spot kharidari se kam.')
    :T('Almost all futures volume, very little spot — leverage-driven move, fragile if longs unwind.','Taqreeban sara futures volume hai, spot bohat kam — leverage wala move hai, longs nikle to tez girawat aa sakti hai.');
  return `<h3>${T('Spot vs futures volume (24h)','Spot vs futures volume (24h)')}</h3>
  <p>Spot volume: <b>${spot!=null?money(spot):'—'}</b>${meta.spotSource?` <span class="sub">(${esc(meta.spotSource)})</span>`:''}
  · Futures/perp volume: <b>${perp!=null?money(perp):'—'}</b>
  ${spotPct!=null?` · Spot share: <b>${spotPct}%</b>`:''}</p>
  <p class="hint">${verdict}</p>`;
}
async function extraPanels(symbol,price,meta,atrPct,ctx){
  const [dv,fund]=await Promise.all([derivativesData(symbol).catch(()=>null),
    fundamentals(symbol).catch(()=>null)]);
  return (LANG==='ur'?URDU_HINTS:'')+derivativesHtml(dv,price,meta?meta.funding:null)
    +derivativesAdjustmentHtml(dv,meta,ctx)
    +spotFuturesHtml(meta)+riskUnlockHtml(fund,meta,atrPct)
    +riskPanelHtml(symbol,price,ctx)
    +paperQuickHtml(symbol,price)+priceAlertQuickHtml(symbol,price);
}
async function afterAnalyze(d){
  recordCall(d.symbol,d.price,d.bullish,'Analyzer '+d.timeframe);
  const el=$('#analyzer-extra');if(!el)return;
  el.innerHTML='<p class="sub">Loading derivatives, risk score, unlocks…</p>';
  try{el.innerHTML=await extraPanels(d.symbol,d.price,d.meta,d.price?d.atr/d.price*100:null,d);if(window.calcRisk)calcRisk();}
  catch(e){el.innerHTML='<p class="sub">Extra panels unavailable: '+esc(e.message)+'</p>';}
}
async function afterDeep(d){
  recordCall(d.symbol,d.price,d.evidence.bullishPct,'Deep Direction evidence');
  const el=$('#deep-extra');if(!el)return;
  el.innerHTML='<p class="sub">Loading derivatives, risk score, unlocks…</p>';
  try{el.innerHTML=await extraPanels(d.symbol,d.price,d.market?d.market.meta:null,
    d.math&&d.math.volatility?d.math.volatility.atrPctOfPrice:null,null);}
  catch(e){el.innerHTML='<p class="sub">Extra panels unavailable: '+esc(e.message)+'</p>';}
}

// ---- 1. Track record (localStorage) ----
function loadCalls(){const c=safeParse('callLog',[]);return Array.isArray(c)?c:[];}
function saveCalls(c){try{localStorage.setItem('callLog',JSON.stringify(c.slice(-500)));}catch(e){}}
function recordCall(symbol,price,bullish,source){
  if(!symbol||!(price>0)||bullish==null)return;
  const calls=loadCalls();const now=Date.now();
  // One call per symbol per 6 hours, so refreshing does not flood the log.
  if(calls.some(c=>c.symbol===symbol&&now-c.t<6*3600*1000))return;
  calls.push({symbol,t:now,price,bullish,source,result:'PENDING',movePct:null});
  saveCalls(calls);
}
async function scorePendingCalls(){
  const calls=loadCalls();const now=Date.now();
  const due=calls.filter(c=>c.result==='PENDING'&&now-c.t>=24*3600*1000);
  if(!due.length)return calls;
  const coins=await allCoins(true).catch(()=>[]);
  const priceOf={};for(const c of coins)priceOf[c.symbol]=c.price;
  let changed=false;
  for(const c of calls){
    if(c.result!=='PENDING'||now-c.t<24*3600*1000)continue;
    const p=priceOf[c.symbol];if(!(p>0))continue;
    const s=scoreCall(c,p,now);c.result=s.result;c.movePct=s.movePct;c.scoredAt=now;c.scorePrice=p;changed=true;
  }
  if(changed)saveCalls(calls);
  return calls;
}
function trackRecordHtml(calls){
  const s=calibrationStats(calls);
  if(!s.total)return `<h3>Track Record — is the tool actually accurate?</h3>
    <p class="hint">${T('Tracking starts now: every Analyzer / Deep Direction call is recorded in your browser with its price and bullish %, then scored after 24 hours (HIT / MISS / FLAT within ±0.5%). Come back tomorrow to see the first results — no history is invented.','Tracking abhi shuru hoti hai: har Analyzer / Deep Direction call price aur bullish % ke sath browser mein record hogi, 24 ghante baad HIT / MISS / FLAT score hoga. Kal pehle results dekhein — koi history invent nahi ki jati.')}</p>`;
  const rows=[...calls].reverse().slice(0,30).map(c=>`<tr><td>${esc(c.symbol)}</td>
    <td>${new Date(c.t).toLocaleString()}</td><td>${fmt(c.price)}</td><td>${c.bullish}% bullish</td>
    <td>${esc(c.source||'')}</td>
    <td class="${c.result==='HIT'?'pos':c.result==='MISS'?'neg':''}"><b>${esc(c.result)}</b>${c.movePct!=null?` (${c.movePct>=0?'+':''}${c.movePct}%)`:''}</td></tr>`).join('');
  const calib=s.buckets.map(b=>`<tr><td>${b.label}</td><td>${b.count}</td>
    <td>${b.rosePct==null?'—':b.rosePct+'% rose'}</td><td>${b.rose} up / ${b.fell} down / ${b.flat} flat</td></tr>`).join('');
  return `<h3>Track Record — is the tool actually accurate?</h3>
  <p>Calls recorded: <b>${s.total}</b> · HIT <b class="pos">${s.hits}</b> · MISS <b class="neg">${s.misses}</b>
  · FLAT ${s.flats} · Pending (under 24h) ${s.pending}
  · Hit rate: <b>${s.hitRatePct==null?'not enough scored calls yet':s.hitRatePct+'%'}</b>
  <span class="sub">(flat ±0.5% excluded; small samples prove little — judge after dozens of calls)</span></p>
  <h4>Calibration — when the tool said X% bullish, how often did price actually rise?</h4>
  <table><tr><th>Stated bullish %</th><th>Scored calls</th><th>Actually rose</th><th>Breakdown</th></tr>${calib}</table>
  <h4>Recent calls</h4>
  <table><tr><th>Coin</th><th>Recorded</th><th>Price</th><th>Call</th><th>Source</th><th>Result after 24h</th></tr>${rows}</table>
  <button type="button" onclick="clearCallLog()">Clear track record</button>`;
}
window.clearCallLog=()=>{try{localStorage.removeItem('callLog');}catch(e){}renderMyTools();};

// ---- 2. Revival first-appearance tracking ----
function tagFirstSeen(d){
  let seen=safeParse('revivalFirstSeen',{});if(!seen||typeof seen!=='object')seen={};
  const now=Date.now();let changed=false;
  const lists=[['Early Activity',d.early],['Dead Coin Revival',d.revival],['Top Gainers',d.topGainers]];
  for(const [listName,rows] of lists)for(const r of rows||[]){
    if(!seen[r.symbol]){
      seen[r.symbol]={t:now,price:r.price,change24h:r.change24h,list:listName};
      changed=true;
    }
    const f=seen[r.symbol];
    r.firstSeen=f;r.earlyLate=earlyLateTag(f.change24h);
    r.sinceFirstSeenPct=sinceFirstSeenPct(f.price,r.price);
  }
  // Prune entries older than 30 days / cap size
  const cutoff=now-30*24*3600*1000;
  for(const k of Object.keys(seen))if(seen[k].t<cutoff){delete seen[k];changed=true;}
  const keys=Object.keys(seen);
  if(keys.length>600){keys.sort((a,b)=>seen[a].t-seen[b].t).slice(0,keys.length-600)
    .forEach(k=>delete seen[k]);changed=true;}
  if(changed)try{localStorage.setItem('revivalFirstSeen',JSON.stringify(seen));}catch(e){}
}
function firstSeenHtml(r){
  if(!r||!r.firstSeen)return '';
  const tag=r.earlyLate==='EARLY'?'<span class="badge tag-early">EARLY</span>'
    :r.earlyLate==='LATE'?'<span class="badge tag-late">LATE</span>':'';
  const tok=r.tokenized?' <span class="badge">TOKENIZED STOCK</span>':'';
  return `<br>${tag}${tok}<span class="sub"> first seen ${new Date(r.firstSeen.t).toLocaleString()} at ${fmt(r.firstSeen.price)} (${r.firstSeen.change24h==null?'—':(r.firstSeen.change24h>=0?'+':'')+Number(r.firstSeen.change24h).toFixed(1)+'% 24h then'})${r.sinceFirstSeenPct!=null?` · <span class="${r.sinceFirstSeenPct>=0?'pos':'neg'}">${r.sinceFirstSeenPct>=0?'+':''}${r.sinceFirstSeenPct}% since first seen</span>`:''}</span>`;
}

// ---- 3. Tokenized toggle ----
const tokToggle=$('#show-tokenized');
if(tokToggle){
  try{tokToggle.checked=localStorage.getItem('showTokenized')==='1';}catch(e){}
  tokToggle.onchange=()=>{try{localStorage.setItem('showTokenized',tokToggle.checked?'1':'0');}catch(e){}
    _cache.delete('revival');loadRevival(false);};
}

// ---- 6. Alert center: price alerts, funding extremes, Telegram webhook ----
function loadPriceAlerts(){const a=safeParse('priceAlerts',[]);return Array.isArray(a)?a:[];}
function savePriceAlerts(a){try{localStorage.setItem('priceAlerts',JSON.stringify(a.slice(-100)));}catch(e){}}
function loadAlertFeed(){const a=safeParse('alertFeed',[]);return Array.isArray(a)?a:[];}
function pushAlertFeed(title,body){
  const feed=loadAlertFeed();
  feed.unshift({t:Date.now(),title,body});
  try{localStorage.setItem('alertFeed',JSON.stringify(feed.slice(0,100)));}catch(e){}
  sendTelegram(title+'\n'+body);
  if('Notification' in window&&Notification.permission==='granted')
    showBrowserNotification(title,body,'alert-'+Date.now());
}
async function sendTelegram(text){
  let url='';try{url=localStorage.getItem('telegramWebhook')||'';}catch(e){}
  if(!url)return;
  try{await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({text})});}catch(e){console.log('Telegram webhook failed:',e&&e.message);}
}
function priceAlertQuickHtml(symbol,price){
  return `<h3>${T('Price alert','Price alert')}</h3>
  <p><label>${esc(symbol)} alert when price goes
  <select id="pa-dir"><option value="above">above</option><option value="below">below</option></select>
  <input id="pa-level" type="number" step="any" min="0" value="${price||''}"></label>
  <button type="button" onclick="addPriceAlert('${esc(symbol)}')">Set alert</button>
  <span class="sub">Checked every minute while the page is open; browser notification + optional Telegram webhook (My Tools tab).</span></p>`;
}
window.addPriceAlert=symbol=>{
  const level=parseFloat(($('#pa-level')||{}).value);
  const dir=($('#pa-dir')||{}).value||'above';
  if(!(level>0)){alert('Enter a valid alert price.');return;}
  const a=loadPriceAlerts();
  a.push({symbol,level,dir,created:Date.now(),triggered:false});
  savePriceAlerts(a);
  alert(`Alert set: ${symbol} ${dir} ${level}`);
};
window.removePriceAlert=i=>{const a=loadPriceAlerts();a.splice(i,1);savePriceAlerts(a);renderMyTools();};
async function checkAlerts(){
  try{
    const coins=await allCoins(true);
    const bySym={};for(const c of coins)bySym[c.symbol]=c;
    const alerts=loadPriceAlerts();let changed=false;
    for(const a of alerts){
      const c=bySym[a.symbol];
      if(c&&alertTriggered(a,c.price)){
        a.triggered=true;a.triggeredAt=Date.now();changed=true;
        pushAlertFeed(`Price alert: ${a.symbol} ${a.dir} ${a.level}`,
          `${a.symbol} is now ${fmt(c.price)} (alert: ${a.dir} ${a.level}). Analysis only, not financial advice.`);
      }
    }
    if(changed)savePriceAlerts(alerts);
    // Funding extremes on watchlist + BTC, once per symbol per 6h
    const notified=safeParse('fundingNotified',{});
    const now=Date.now();let nChanged=false;
    for(const sym of [...new Set(['BTC',...watch])]){
      const c=bySym[sym];
      if(c&&fundingExtreme(c.funding)&&(!notified[sym]||now-notified[sym]>6*3600*1000)){
        notified[sym]=now;nChanged=true;
        pushAlertFeed(`Funding extreme: ${sym}`,
          `${sym} funding is ${(c.funding*100).toFixed(4)}% — ${c.funding>0?'longs extremely crowded, paying shorts':'shorts extremely crowded, paying longs'}. Squeeze risk. Analysis only, not financial advice.`);
      }
    }
    if(nChanged)try{localStorage.setItem('fundingNotified',JSON.stringify(notified));}catch(e){}
  }catch(e){/* offline / API hiccup: try again next minute */}
}
setInterval(checkAlerts,60*1000);
setTimeout(checkAlerts,5000);

// ---- 7. Watchlist + paper trading ----
function loadPaper(){const p=safeParse('paperTrades',[]);return Array.isArray(p)?p:[];}
function savePaper(p){try{localStorage.setItem('paperTrades',JSON.stringify(p.slice(-200)));}catch(e){}}
function paperQuickHtml(symbol,price){
  return `<h3>${T('Paper trade (demo, no real money)','Paper trade (demo, asal paisa nahi)')}</h3>
  <p><label>Side <select id="pt-side"><option value="long">Long</option><option value="short">Short</option></select></label>
  <label>Margin (USDT) <input id="pt-size" type="number" step="any" min="1" value="100"></label>
  <label>Leverage <input id="pt-lev" type="number" step="any" min="1" max="125" value="1"></label>
  <button type="button" onclick="openPaperTrade('${esc(symbol)}',${price||0})">Open paper ${esc(symbol)} at ${fmt(price)}</button>
  <span class="sub">Saved in your browser; live P&amp;L in My Tools tab.</span></p>`;
}
window.openPaperTrade=(symbol,price)=>{
  const size=parseFloat(($('#pt-size')||{}).value)||100;
  const lev=parseFloat(($('#pt-lev')||{}).value)||1;
  const side=($('#pt-side')||{}).value||'long';
  if(!(price>0)||!(size>0)){alert('Invalid paper trade inputs.');return;}
  const p=loadPaper();
  p.push({id:Date.now()+'-'+Math.random().toString(36).slice(2,7),symbol,side,
    entry:price,sizeUsdt:size,leverage:lev,t:Date.now(),closed:false});
  savePaper(p);
  alert(`Paper ${side} opened: ${symbol} at ${fmt(price)} (${size} USDT margin, ${lev}×). See My Tools tab for live P&L.`);
};
window.closePaperTrade=async id=>{
  const p=loadPaper();const tr=p.find(x=>x.id===id);if(!tr||tr.closed)return;
  try{
    const coins=await allCoins(true);const c=coins.find(x=>x.symbol===tr.symbol);
    if(!c)throw new Error('price unavailable');
    const r=paperPnl(tr,c.price);
    tr.closed=true;tr.exit=c.price;tr.closedAt=Date.now();tr.pnlUsdt=r?r.pnlUsdt:0;
    savePaper(p);renderMyTools();
  }catch(e){alert('Could not close: '+e.message);}
};
window.removePaperTrade=id=>{savePaper(loadPaper().filter(x=>x.id!==id));renderMyTools();};
async function paperHtml(){
  const trades=loadPaper();const stats=paperStats(trades);
  let priceOf={};
  try{const coins=await allCoins(true);for(const c of coins)priceOf[c.symbol]=c.price;}catch(e){}
  const rows=[...trades].reverse().map(tr=>{
    const now=tr.closed?tr.exit:priceOf[tr.symbol];
    const r=now?paperPnl(tr,now):null;
    const pnl=tr.closed?tr.pnlUsdt:(r?r.pnlUsdt:null);
    return `<tr><td>${esc(tr.symbol)}</td><td>${esc(tr.side)} ${tr.leverage}×</td>
    <td>${fmt(tr.entry)}</td><td>${now?fmt(now):'—'}</td><td>${money(tr.sizeUsdt)}</td>
    <td class="${pnl>=0?'pos':'neg'}">${pnl==null?'—':(pnl>=0?'+':'')+money2(pnl)}${r&&!tr.closed?` (${r.pnlPctOfMargin>=0?'+':''}${r.pnlPctOfMargin}%)`:''}${r&&r.liquidated&&!tr.closed?' <b>LIQUIDATED (demo)</b>':''}</td>
    <td>${tr.closed?'Closed '+new Date(tr.closedAt).toLocaleString()
      :`<button type="button" onclick="closePaperTrade('${esc(tr.id)}')">Close</button>`}
    <button type="button" onclick="removePaperTrade('${esc(tr.id)}')">×</button></td></tr>`;
  }).join('');
  return `<h3>Paper trading (demo — no real money)</h3>
  <p>Open: <b>${stats.open}</b> · Closed: <b>${stats.closed}</b>
  · Win rate: <b>${stats.winRatePct==null?'—':stats.winRatePct+'%'}</b>
  · Realised demo P&amp;L: <b class="${stats.totalPnlUsdt>=0?'pos':'neg'}">${stats.totalPnlUsdt>=0?'+':''}${money2(stats.totalPnlUsdt)}</b></p>
  ${trades.length?`<table><tr><th>Coin</th><th>Side</th><th>Entry</th><th>Now/Exit</th><th>Margin</th><th>P&amp;L</th><th></th></tr>${rows}</table>`
    :'<p class="hint">No paper trades yet — open one from the Analyzer or Deep Direction result for any coin.</p>'}`;
}
function alertCenterHtml(){
  const alerts=loadPriceAlerts();const feed=loadAlertFeed();
  let tg='';try{tg=localStorage.getItem('telegramWebhook')||'';}catch(e){}
  return `<h3>Alert center</h3>
  <p class="hint">Price alerts and funding-extreme alerts (watchlist + BTC) are checked every minute while this page is open. New revival-list coins already notify via the Revival tab. Browser notifications need permission (Revival tab button). Optional: paste your own Telegram bot webhook URL
  (e.g. https://api.telegram.org/bot&lt;your-token&gt;/sendMessage?chat_id=&lt;your-chat-id&gt; — create the bot yourself with @BotFather; the URL is stored only in your browser, never sent anywhere else).</p>
  <p><label>Telegram webhook URL <input id="tg-url" type="url" placeholder="https://api.telegram.org/bot.../sendMessage?chat_id=..." value="${esc(tg)}" style="min-width:340px"></label>
  <button type="button" onclick="saveTelegram()">Save</button>
  <button type="button" onclick="testTelegram()">Send test</button></p>
  <h4>Price alerts (${alerts.length})</h4>
  ${alerts.length?`<table><tr><th>Coin</th><th>Condition</th><th>Status</th><th></th></tr>
    ${alerts.map((a,i)=>`<tr><td>${esc(a.symbol)}</td><td>${esc(a.dir)} ${fmt(a.level)}</td>
    <td>${a.triggered?'Triggered '+new Date(a.triggeredAt).toLocaleString():'Waiting'}</td>
    <td><button type="button" onclick="removePriceAlert(${i})">×</button></td></tr>`).join('')}</table>`
    :'<p class="hint">No price alerts yet — set one from any Analyzer result.</p>'}
  <h4>Recent alerts</h4>
  ${feed.length?feed.slice(0,20).map(a=>`<div class="card"><b>${esc(a.title)}</b><br>${esc(a.body)}<br><span class="sub">${new Date(a.t).toLocaleString()}</span></div>`).join('')
    :'<p class="hint">No alerts fired yet.</p>'}`;
}
window.saveTelegram=()=>{const v=($('#tg-url')||{}).value||'';
  try{localStorage.setItem('telegramWebhook',v.trim());}catch(e){}
  alert(v.trim()?'Telegram webhook saved in your browser.':'Telegram webhook cleared.');};
window.testTelegram=async()=>{window.saveTelegram();
  await sendTelegram('Crypto Probability Analyzer test alert ✅');
  alert('Test sent (check Telegram). If nothing arrived, verify the bot token/chat_id in the URL.');};

// ---- My Tools tab ----
async function renderMyTools(){
  const el=$('#mytools');if(!el)return;
  el.innerHTML='<p class="sub">Loading…</p>';
  const calls=await scorePendingCalls().catch(()=>loadCalls());
  el.innerHTML=(LANG==='ur'?URDU_HINTS:'')
    +trackRecordHtml(calls)
    +`<h3>Watchlist</h3><p>${watch.length?watch.map(s=>`<span class="chip" onclick="analyze('${esc(s)}')">${esc(s)}</span><button onclick="removeWatch('${esc(s)}');renderMyTools()">×</button>`).join(' ')
      :'No coins yet — add one from the Analyzer tab.'}</p>`
    +await paperHtml()
    +alertCenterHtml();
}
window.renderMyTools=renderMyTools;
applyLang();
scorePendingCalls().catch(()=>{});

initLiquidation();
renderRecent();renderWatch();runAnalyze('BTC');

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const streamSource = fs.readFileSync("original-live-stream.js", "utf8");
const replaySource = fs.readFileSync("original-replay.js", "utf8");
const originalSource = fs.readFileSync("original.js", "utf8");
const privateDataSource = fs.readFileSync("private-data.js", "utf8");
const candleApiSource = fs.readFileSync("functions/api/upstox/candles/index.js", "utf8");
const scannerUniverseSource = fs.readFileSync("functions/api/model/scanner-universe.js", "utf8");
const html = fs.readFileSync("original.html", "utf8");

assert.match(html, /src="\.\/original-live-stream\.js(?:\?[^"]*)?"/);
assert.match(html, /src="\.\/original-replay\.js(?:\?[^"]*)?"/);
assert.match(html, /src="\.\/original\.js(?:\?[^"]*)?"/);
assert.doesNotMatch(streamSource, /!opening&&/, "Watchdog must use the generation-safe openingRun guard.");
assert.match(streamSource, /else if\(openingRun!==generation&&\(!socket\|\|socket\.readyState>1\)\)\{open\(\);\}/);
assert.match(streamSource, /if\(!opened\)finish\(new Error\("Upstox WebSocket handshake failed before opening\."\)\)/);
assert.match(streamSource, /if\(last\?\.forming\)out\[out\.length-1\]=\{\.\.\.last,forming:false\}/, "the prior live candle must be finalized when a new timeframe bucket begins");
assert.match(streamSource, /if\(activeSymbol===sym&&!manual&&\(openingRun===generation\|\|retryTimer/);
assert.match(streamSource,/handlers\.onTick\?\.\(latest\)!==false/,"decoded ticks must remain pending until the dashboard accepts them");
assert.match(streamSource,/pendingDelivery/,"stream diagnostics must expose pending tick delivery");
assert.match(replaySource,/return false;state\.marketAsOf/,"busy or mismatched dashboard state must defer rather than consume a tick");
assert.match(replaySource, /state\.replayMode="live";\s*modelStartStream\(\);\s*const data=await window\.NiftyScopePrivate\.getMarket/);
assert.doesNotMatch(html, /src="\.\/live-stream\.js"|src="\.\/replay\.js"|src="\.\/live\.js"/);

const getMarketAt = replaySource.indexOf("window.NiftyScopePrivate.getMarket(requestedSymbol,requestedTf,{signal:loadController.signal})");
const stopAt = replaySource.indexOf("window.NiftyScopeLive?.stop();", getMarketAt);
assert.ok(getMarketAt >= 0 && stopAt > getMarketAt, "Refresh must fetch candles before replacing the current WebSocket.");
assert.match(replaySource, /retaining existing chart and live connection/);

const sockets = [];
let deliveryAttempts = 0, acceptedTick = false;
const context = {
  window: { NiftyScopePrivate: {
    isMarketOpen: () => true,
    getInstrument: async symbol => ({ instrument_key: "NSE_EQ|" + symbol })
  }},
  TextEncoder,
  TextDecoder,
  Blob,
  Uint8Array,
  DataView,
  BigInt,
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  fetch: async () => ({ ok: true, json: async () => ({ url: "wss://mock.upstox.test/feed" }) }),
  WebSocket: class {
    constructor(url) {
      this.url = url; this.readyState = 0; this.sent = []; sockets.push(this);
      setTimeout(() => { this.readyState = 1; this.onopen?.(); }, 1);
    }
    send(data) { this.sent.push(data); }
    close() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      setTimeout(() => this.onclose?.(), 1);
    }
  }
};
vm.runInNewContext(streamSource, context);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
(async () => {
  context.window.NiftyScopeLive.start("RELIANCE");
  await wait(20);
  assert.equal(sockets[0].readyState, 1, "Initial socket should open.");
  assert.equal(sockets[0].sent.length, 1, "Initial symbol should be subscribed.");
  assert.match(Buffer.from(sockets[0].sent[0]).toString("utf8"), /NSE_EQ\|RELIANCE/);

  context.window.NiftyScopeLive.stop();
  context.window.NiftyScopeLive.start("TCS");
  await wait(20);
  assert.equal(sockets[0].readyState, 3, "Previous socket should close.");
  assert.equal(sockets[1].readyState, 1, "Socket should reopen after refresh.");
  assert.equal(sockets[1].sent.length, 1, "New symbol should be subscribed after refresh.");
  assert.match(Buffer.from(sockets[1].sent[0]).toString("utf8"), /NSE_EQ\|TCS/);
  context.window.NiftyScopeLive.stop();
  context.window.NiftyScopeLive.start("CANBK",{
    onTick:()=>{deliveryAttempts++;if(deliveryAttempts===1)return false;acceptedTick=true;return true;}
  });
  await wait(20);
  const varint=n=>{const a=[];let v=BigInt(n);while(v>127n){a.push(Number(v&127n)|128);v>>=7n;}a.push(Number(v));return a;};
  const msg=(field,wire,payload)=>[...varint((field<<3)|wire),...(wire===2?[...varint(payload.length),...payload]:payload)];
  const f64=n=>{const b=new Uint8Array(8);new DataView(b.buffer).setFloat64(0,n,true);return [...b];};
  const ltpc=[...msg(1,1,f64(123.45)),...msg(2,0,varint(Date.now())),...msg(3,0,varint(25)),...msg(4,1,f64(122.9))];
  const feed=msg(1,2,ltpc),entry=[...msg(1,2,[...new TextEncoder().encode("NSE_EQ|CANBK")]),...msg(2,2,feed)],response=msg(2,2,entry);
  sockets[2].onmessage?.({data:new Uint8Array(response).buffer});
  await wait(2200);
  assert.ok(deliveryAttempts>=2,"a tick rejected while the chart is busy must be retried after the chart becomes ready");
  assert.equal(acceptedTick,true,"the pending tick must eventually be acknowledged");
  assert.equal(context.window.NiftyScopeLive.getStatus().pendingDelivery,false,"accepted tick must leave no pending delivery");
  context.window.NiftyScopeLive.stop();
  console.log("Original live-stream regression test passed: connect → stop/refresh → reconnect → resubscribe → pending tick delivery retry.");
  console.log("Original refresh-failure guard and script isolation checks passed.");
  process.exit(0);
})().catch(error => { console.error(error); context.window.NiftyScopeLive.stop(); process.exit(1); });


// Live instrument resolution must not wait for the NSE constituent CSV:
// that file does not contain Upstox instrument_key values.
const resolverStart=privateDataSource.indexOf("async function resolveInstrument(symbol,options={})");
const resolverEnd=privateDataSource.indexOf("function getInstrument(symbol,options={})",resolverStart);
assert.ok(resolverStart>=0&&resolverEnd>resolverStart,"Upstox instrument resolver must exist.");
const resolverSource=privateDataSource.slice(resolverStart,resolverEnd);
assert.match(resolverSource,/const rows=await searchStocks\(normalized,options\);/);
assert.doesNotMatch(resolverSource,/getStockDirectory|getUniverse/,"Live symbol resolution must not wait for the NSE CSV.");
assert.match(privateDataSource,/universeFailureUntil=Date\.now\(\)\+300000/);
console.log("Original instrument-resolution checks passed: live data resolves directly through Upstox without waiting for NSE CSV.");


assert.doesNotMatch(replaySource, /async function modelLoadLatest\(\)\{\s*if\(modelReplayBusy\)return;/, "a new stock/timeframe request must be allowed to supersede an in-flight load");
assert.match(replaySource, /function modelScheduleDataRetry\(\)/, "failed REST loads must retry without manual refresh");
assert.match(replaySource, /modelRetryDelay=Math\.min\(300000,modelRetryDelay\*2\)/, "REST retry backoff must be bounded");
assert.match(replaySource, /modelLifecycleTimer=setInterval\(modelAutoLifecycleTick,15000\)/, "NSE lifecycle must be checked independently of user clicks");
assert.match(replaySource, /clock\.minute>=935&&modelAfterCloseRefreshDate!==clock\.date/, "latest completed session must be refreshed after market close");
assert.match(replaySource, /clock\.minute>=540&&clock\.minute<555&&modelPreOpenRefreshDate!==clock\.date/, "previous session data must be refreshed before market open");
assert.match(replaySource, /if\(!Array\.isArray\(data\.candles\)\|\|data\.candles\.length<2\)/, "empty REST responses must not be treated as successful loads");
assert.match(replaySource, /modelStartMarketLifecycle\(\);\s*$/, "automatic lifecycle must start when the dashboard loads");
assert.match(replaySource, /requestedTf!=="1W"&&latestDate!==sessionClock\.date/, "after-close refresh must retry until today's completed candle is present for intraday/daily timeframes");
console.log("Automatic session lifecycle regression checks passed: REST retries, pre-open and post-close refresh, and periodic reconnect supervision.");


assert.match(privateDataSource,/const API_MAX_CONCURRENT=1,API_MIN_START_GAP=1200/,"Upstox REST requests must be concurrency-limited");
assert.match(privateDataSource,/const apiResponseCache=new Map\(\),apiInflight=new Map\(\),apiQueue=\[\]/,"REST requests must be cached, deduplicated and queued");
assert.match(privateDataSource,/apiCooldownUntil=Math\.max\(apiCooldownUntil,Date\.now\(\)\+wait\)/,"HTTP 429 must trigger a shared cooldown instead of immediate repeated retries");
assert.match(privateDataSource,/if\(existingRequest&&!existingRequest\.signal\?\.aborted\)/,"an aborted request must not be reused by a newer refresh");
assert.match(privateDataSource,/if\(existing&&!existing\.signal\?\.aborted\)return existing\.promise/,"an aborted instrument lookup must not poison a newer selection");
assert.match(replaySource,/if\(modelCurrentLoadController\)modelCurrentLoadController\.abort\(\)/,"changing selection must cancel the previous main data request");
assert.match(replaySource,/getHistoricalMarket\(requestedSymbol,requestedTf,today,\{signal:loadController\.signal\}\)/,"latest data confirmation must use cacheable requests rather than force-bypass every refresh");
assert.match(originalSource,/const pendingAlignment=alignmentInFlight\.get\(requestKey\)/,"alignment must replace aborted in-flight requests");


// Opportunity scanner must implement the user's two equal-priority setup families.
assert.match(originalSource,/frames=\["5m","15m","30m","1h","4h"\]/,"scanner must evaluate all five declared core timeframes");
assert.match(originalSource,/highFrames=isSwing\?\["30m","1h","4h"\]:\["15m","1h","4h"\]/,"1H and 4H must confirm the major direction");
assert.match(originalSource,/entryFrames=isSwing\?\["15m"\]:\["5m"\]/,"5m and 15m are the entry timeframes");
assert.match(originalSource,/frames\.every\(tf=>evaluations\[tf\]\.state===evaluations\["5m"\]\.state\)/,"full-alignment candidates must agree across every timeframe");
assert.match(originalSource,/pullbackResults\.slice\(0,10\)/,"retracement allocation must be capped at ten candidates");
assert.match(originalSource,/alignmentResults\.slice\(0,10\)/,"full-alignment allocation must be capped at ten candidates");
assert.match(originalSource,/const priority=\[selectedTf,"5m","15m","1h","4h"/,"selected and core timeframes must be evaluated first");
assert.match(originalSource,/for\(const tf of order\)/,"alignment must render incrementally instead of waiting for a nine-request Promise.all");
assert.match(originalSource,/renderProgress\(\);/,"alignment must publish partial results as each timeframe completes");
assert.match(originalSource,/const reuseMs=\{"1m":30000,"5m":90000,"15m":180000/,"alignment must reuse cached candles according to timeframe cadence to reduce upstream requests");
assert.match(originalSource,/snapshotKey===alignmentActiveKey\|\|snapshotKey===alignmentCompletedKey/,"live ticks inside the same candle buckets must not restart multi-timeframe requests");
assert.match(originalSource,/alignmentCompletedKey=snapshotKey/,"completed alignment snapshots must be retained until a timeframe bucket changes");
assert.match(originalSource,/panel\.dataset\.alignmentInitialized==="true"/,"normal chart renders must not reset completed alignment cards to loading");
assert.match(originalSource,/niftyscope-original-opportunities-v12-mode-aware-universe/);
assert.match(originalSource,/getScannerUniverse\(\)/,"scanner must source the verified Nifty 500 universe");
assert.match(originalSource,/getScannerQuotes\(stocks\)/,"scanner must batch quote the full universe before selecting price-eligible stocks");
assert.match(originalSource,/if\(!quoteEligible\)throw new Error/,"scanner must stop only when no verified under-ceiling quotes exist");
assert.doesNotMatch(originalSource,/quoteEligible<SCANNER_TARGET/,"100 is a target, not a hard minimum that disables a smaller valid scan");
assert.match(originalSource,/rejectionReasons\.push\("HTF_MIXED"\)/,"scanner must report when higher timeframes do not agree");
assert.match(originalSource,/rejectionReasons\.push\("ENTRY_NOT_RETRACED"\)/,"scanner must report when the lower timeframe has not retraced");
assert.match(originalSource,/rejectionCounts\.FULL_ALIGNMENT_NOT_MET/,"scanner must expose strict full-alignment rejection counts");
assert.match(originalSource,/quoteEligible,scanned:completed,oneHourDirectional/,"scanner snapshots must retain accurate stage counts");
assert.match(privateDataSource,/async function getScannerQuotes\(stocks,options=\{\}\)/,"scanner quotes must be fetched in batches");
assert.match(privateDataSource,/i\+=500/,"scanner quote requests should use the Upstox-supported 500-key batch");
assert.match(scannerUniverseSource,/market_instruments/,"scanner universe must use the verified instrument directory already stored in Supabase");
assert.match(scannerUniverseSource,/universe","eq\.NIFTY500"/,"scanner universe must be restricted to the 500 verified Nifty 500 constituents");
assert.doesNotMatch(scannerUniverseSource,/instrument_type","eq\.EQ"/,"scanner must retain valid BE and RR series in the Nifty 500");
assert.match(html,/100 live-quoted Nifty 500 stocks priced at or below ₹1,000/);
assert.match(html,/Full alignment requires 5m, 15m, 30m, 1H and 4H/);
assert.match(html,/FULL ALIGNMENT · CONTINUATION SETUPS/);
console.log("Dual opportunity scanner regression assertions passed.");

assert.match(privateDataSource,/API_MAX_CONCURRENT=1,API_MIN_START_GAP=1200/,"Upstox requests must be paced to avoid request bursts");
assert.match(privateDataSource,/CACHED FALLBACK · UPSTOX RATE LIMITED/,"rate-limited candle fallback must be identified");
assert.match(candleApiSource,/__niftyscope_stale/,"candle API must keep a short-lived stale cache for rate-limit recovery");
assert.match(candleApiSource,/liveWasCached/,"partial candle response must report stale live data");

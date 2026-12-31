(() => {
  const instrumentCache = new Map();
  const instrumentPromises = new Map();
  let universeCache = null;
  let universeFailureUntil = 0;
  let universeFailureMessage = "";
  let stockDirectoryCache = null;
  let stockDirectoryPromise = null;
  let connected = false;
  const apiResponseCache=new Map(),apiInflight=new Map(),apiQueue=[];
  let apiActive=0,apiCooldownUntil=(()=>{try{return Number(localStorage.getItem("niftyscope.upstox.cooldownUntil"))||0;}catch{return 0;}})(),api429Count=(()=>{try{return Number(localStorage.getItem("niftyscope.upstox.rateLimitCount"))||0;}catch{return 0;}})(),apiDrainTimer=null,apiNextStartAt=0;
  const API_MAX_CONCURRENT=1,API_MIN_START_GAP=1200;
  function rateLimitError(){
    const seconds=Math.max(1,Math.ceil((apiCooldownUntil-Date.now())/1000));
    return new Error("Upstox rate limit protection is active. No new API requests will be sent for "+seconds+" seconds; cached market data is retained and automatic retry will resume afterwards.");
  }
  function rejectQueuedRateLimited(){
    const error=rateLimitError();
    while(apiQueue.length){const job=apiQueue.shift();job.reject(error);}
  }
  const TIMEFRAMES = {
    "1m": ["minutes","1",30,60_000], "2m": ["minutes","2",30,120_000],
    "3m": ["minutes","3",30,180_000], "5m": ["minutes","5",30,300_000],
    "10m": ["minutes","10",30,600_000], "15m": ["minutes","15",30,900_000],
    "30m": ["minutes","30",90,1_800_000], "1h": ["hours","1",90,3_600_000],
    "2h": ["hours","2",90,7_200_000], "4h": ["hours","4",90,14_400_000],
    "1D": ["days","1",365,86_400_000], "1W": ["weeks","1",365,604_800_000]
  };
  const nowIso = () => new Date().toISOString();
  function marketSession() {
    const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date());
    const v=Object.fromEntries(parts.map(x=>[x.type,x.value]));
    const minute=Number(v.hour)*60+Number(v.minute);
    const date=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
    const holidays2026=["2026-01-15","2026-01-26","2026-03-03","2026-03-26","2026-03-31","2026-04-03","2026-04-14","2026-05-01","2026-05-28","2026-06-26","2026-09-14","2026-10-02","2026-10-20","2026-11-10","2026-11-24","2026-12-25"];
    return ["Mon","Tue","Wed","Thu","Fri"].includes(v.weekday) && !holidays2026.includes(date) && minute>=555 && minute<930;
  }
  function cacheKey(symbol,timeframe){return "niftyscope-market-v1:"+symbol+":"+timeframe;}
  function readMarketCache(symbol,timeframe){
    try { const raw=localStorage.getItem(cacheKey(symbol,timeframe)); return raw?JSON.parse(raw):null; } catch { return null; }
  }
  function writeMarketCache(symbol,timeframe,data){
    try { localStorage.setItem(cacheKey(symbol,timeframe),JSON.stringify(data)); } catch {}
  }
  function istDate(date) {
    return new Intl.DateTimeFormat("en-CA", { timeZone:"Asia/Kolkata", year:"numeric", month:"2-digit", day:"2-digit" }).format(date);
  }
  function apiAbortError(){const e=new Error("Request superseded by a newer selection.");e.name="AbortError";return e;}
  function apiCacheTtl(url){
    if(/[?&]fresh=true(?:&|$)/.test(url))return 0;
    if(url.includes("/api/upstox/candles"))return 9000;
    if(url.includes("/api/stocks"))return 300000;
    if(url.includes("/api/universe")||url.includes("/api/model/scanner-universe"))return 3600000;
    if(url.includes("/api/upstox/quote"))return 1500;
    return 0;
  }
  function drainApiQueue(){
    if(Date.now()<apiCooldownUntil){
      if(!apiDrainTimer)apiDrainTimer=setTimeout(()=>{apiDrainTimer=null;try{localStorage.removeItem("niftyscope.upstox.cooldownUntil");}catch{}drainApiQueue();},apiCooldownUntil-Date.now());
      return;
    }
    if(apiActive<API_MAX_CONCURRENT&&apiQueue.length&&Date.now()<apiNextStartAt){
      if(!apiDrainTimer)apiDrainTimer=setTimeout(()=>{apiDrainTimer=null;drainApiQueue();},apiNextStartAt-Date.now());
      return;
    }
    while(apiActive<API_MAX_CONCURRENT&&apiQueue.length){
      if(Date.now()<apiNextStartAt){
        if(!apiDrainTimer)apiDrainTimer=setTimeout(()=>{apiDrainTimer=null;drainApiQueue();},apiNextStartAt-Date.now());
        return;
      }
      const job=apiQueue.shift();
      apiNextStartAt=Date.now()+API_MIN_START_GAP;
      if(job.signal?.aborted){job.reject(apiAbortError());continue;}
      apiActive++;
      Promise.resolve().then(job.run).then(job.resolve,job.reject).finally(()=>{apiActive--;drainApiQueue();});
    }
  }
  function enqueueApi(run,signal){
    return new Promise((resolve,reject)=>{
      if(signal?.aborted){reject(apiAbortError());return;}
      if(Date.now()<apiCooldownUntil){reject(rateLimitError());return;}
      apiQueue.push({run,signal,resolve,reject});drainApiQueue();
    });
  }
  async function requestJson(url,options={}) {
    const signal=options?.signal||null,key=String(url),ttl=apiCacheTtl(key),now=Date.now();
    if(signal?.aborted)throw apiAbortError();
    const cached=ttl?apiResponseCache.get(key):null;
    if(cached&&cached.expires>now)return JSON.parse(cached.json);
    const existingRequest=apiInflight.get(key);
    if(existingRequest&&!existingRequest.signal?.aborted)return existingRequest.promise.then(body=>JSON.parse(JSON.stringify(body)));
    const task=enqueueApi(async()=>{
      if(signal?.aborted)throw apiAbortError();
      const controller=new AbortController();
      const abort=()=>controller.abort();
      signal?.addEventListener("abort",abort,{once:true});
      const timeout=setTimeout(()=>controller.abort(),18000);
      try{
        const response=await fetch(url,{headers:{Accept:"application/json"},cache:"no-store",signal:controller.signal});
        const contentType=response.headers.get("content-type")||"";
        const rawBody=await response.text();
        let body={};
        if(rawBody){
          if(!contentType.toLowerCase().includes("json")){
            const looksHtml=/^\s*(?:<!doctype\s+html|<html|<head|<body)/i.test(rawBody);
            throw new Error("Scanner/API endpoint "+url+" returned "+(looksHtml?"an HTML page":"non-JSON content")+" (HTTP "+response.status+", content-type "+(contentType||"unknown")+", final URL "+(response.url||"unknown")+"). This usually indicates a missing Pages Function route or a Cloudflare Access/redirect response; JSON was expected.");
          }
          try{body=JSON.parse(rawBody);}
          catch(e){throw new Error("Scanner/API endpoint "+url+" returned malformed JSON (HTTP "+response.status+"): "+(e?.message||"parse failed"));}
        }else if(response.ok){
          throw new Error("Scanner/API endpoint "+url+" returned an empty response (HTTP "+response.status+").");
        }
        if(!response.ok){
          const message=body.error||body.message||("Upstox API returned HTTP "+response.status);
          if(response.status===401)throw new Error("Upstox access token is missing, expired or unauthorized. Refresh the token in GitHub secret UPSTOX_ACCESS_TOKEN and redeploy.");
          if(response.status===429){
            api429Count=Math.min(6,api429Count+1);
            const rawRetry=response.headers?.get?.("retry-after");
            const headerSeconds=Number(rawRetry);
            const headerDate=rawRetry&&!Number.isFinite(headerSeconds)?Date.parse(rawRetry):NaN;
            const headerDelay=Number.isFinite(headerSeconds)?headerSeconds*1000:(Number.isFinite(headerDate)?Math.max(0,headerDate-Date.now()):0);
            const wait=Math.max(Number.isFinite(headerDelay)?headerDelay:0,Math.min(300000,30000*Math.pow(2,api429Count-1)));
            apiCooldownUntil=Math.max(apiCooldownUntil,Date.now()+wait);
            try{localStorage.setItem("niftyscope.upstox.cooldownUntil",String(apiCooldownUntil));localStorage.setItem("niftyscope.upstox.rateLimitCount",String(api429Count));}catch{}
            rejectQueuedRateLimited();
            throw rateLimitError();
          }
          throw new Error(message);
        }
        if(body.status&&body.status!=="success")throw new Error(body.errors?.[0]?.message||"Upstox returned an unsuccessful response.");
        api429Count=0;
        try{localStorage.removeItem("niftyscope.upstox.cooldownUntil");localStorage.removeItem("niftyscope.upstox.rateLimitCount");}catch{}
        if(ttl)apiResponseCache.set(key,{expires:Date.now()+ttl,json:JSON.stringify(body)});
        while(apiResponseCache.size>500){apiResponseCache.delete(apiResponseCache.keys().next().value);}
        return body;
      }finally{clearTimeout(timeout);signal?.removeEventListener("abort",abort);}
    },signal);
    const requestEntry={promise:task,signal};apiInflight.set(key,requestEntry);
    try{return await task;}
    finally{if(apiInflight.get(key)===requestEntry)apiInflight.delete(key);}
  }
  async function getUniverse(force=false) {
    if(universeCache && !force) return universeCache;
    if(!force && Date.now()<universeFailureUntil) throw new Error(universeFailureMessage || "NSE constituent list is temporarily unavailable.");
    try {
      const body=await requestJson("/api/universe");
      if(!Array.isArray(body.stocks) || body.stocks.length<450) throw new Error("Official NSE constituent list did not return the expected Nifty 500 universe.");
      universeCache=body;
      universeFailureUntil=0;
      universeFailureMessage="";
      return body;
    } catch(e) {
      universeFailureMessage=e?.message || "NSE constituent list is temporarily unavailable.";
      universeFailureUntil=Date.now()+300000;
      throw e;
    }
  }
  async function getStockDirectory(force=false) {
    if(stockDirectoryCache && !force) return stockDirectoryCache;
    const index=await getUniverse(force);
    const stocks=index.stocks.map(x=>({symbol:x.symbol,name:x.name||x.symbol,instrumentKey:x.instrument_key||"",isin:x.isin||""}));
    stockDirectoryCache={source:"Official NSE Nifty 500 constituents; other NSE stocks are searched live through Upstox",count:stocks.length,stocks};
    return stockDirectoryCache;
  }
  async function searchStocks(query,options={}) {
    const q=String(query||"").trim();
    if(q.length<2)return [];
    const body=await requestJson("/api/stocks?q="+encodeURIComponent(q),options);
    const rows=Array.isArray(body.data)?body.data:[];
    return rows.filter(x=>x.segment==="NSE_EQ"&&x.instrument_key&&["EQ","REIT","INVIT"].includes(x.instrument_type))
      .map(x=>({symbol:String(x.trading_symbol||"").toUpperCase(),name:x.name||x.short_name||x.trading_symbol,instrumentKey:x.instrument_key,isin:x.isin||"",instrument_type:x.instrument_type}))
      .filter(x=>x.symbol);
  }
  async function resolveInstrument(symbol,options={}) {
    const normalized=String(symbol||"").trim().toUpperCase();
    if(!normalized)throw new Error("Enter an NSE trading symbol or company name.");
    if(instrumentCache.has(normalized))return instrumentCache.get(normalized);
    // Resolve the instrument key directly through Upstox. The NSE constituent
    // CSV contains names/symbols but no instrument_key, so waiting for it here
    // only delays the market-data request (especially on a cold market open).
    const rows=await searchStocks(normalized,options);
    const match=rows.find(x=>x.symbol===normalized)||rows.find(x=>x.name.toUpperCase()===normalized)||rows.find(x=>x.name.toUpperCase().includes(normalized));
    if(!match)throw new Error("No matching NSE-listed equity found for "+normalized+". Upstox instrument search returned no matching instrument.");
    const result={segment:"NSE_EQ",instrument_type:match.instrument_type||"EQ",trading_symbol:match.symbol,name:match.name,instrument_key:match.instrumentKey,isin:match.isin};
    instrumentCache.set(normalized,result);instrumentCache.set(match.symbol,result);
    return result;
  }
  function getInstrument(symbol,options={}) {
    const normalized=String(symbol||"").trim().toUpperCase();
    if(instrumentCache.has(normalized))return Promise.resolve(instrumentCache.get(normalized));
    const existing=instrumentPromises.get(normalized);
    if(existing&&!existing.signal?.aborted)return existing.promise;
    const entry={signal:options.signal||null,promise:null};
    entry.promise=resolveInstrument(normalized,options).finally(()=>{if(instrumentPromises.get(normalized)===entry)instrumentPromises.delete(normalized);});
    instrumentPromises.set(normalized,entry);
    return entry.promise;
  }
  function normalizeQuote(body, instrumentKey) {
    const rows = body?.data || {};
    const quote = rows[instrumentKey] || Object.values(rows)[0] || null;
    if (!quote || !Number.isFinite(Number(quote.last_price))) throw new Error("Upstox quote response did not contain a valid last traded price.");
    return {
      lastPrice:Number(quote.last_price),
      previousClose:Number(quote.prev_close_price ?? quote.ohlc?.close ?? NaN),
      open:Number(quote.ohlc?.open ?? NaN),
      high:Number(quote.ohlc?.high ?? NaN),
      low:Number(quote.ohlc?.low ?? NaN),
      volume:Number(quote.volume ?? NaN),
      timestamp:quote.timestamp || quote.last_trade_time || null,
      fetchedAt:nowIso()
    };
  }
  async function getScannerUniverse(options={}) {
    const body=await requestJson("/api/model/scanner-universe",options);
    if(!Array.isArray(body.stocks)||body.stocks.length<450)throw new Error("Verified Nifty 500 scanner universe is incomplete.");
    return body;
  }
  async function getScannerQuotes(stocks,options={}) {
    const list=(stocks||[]).filter(x=>x?.instrumentKey);
    const output={};
    // Upstox accepts up to 500 keys per request. Fetch the full verified Nifty 500
    // universe in one call to avoid five separate requests and reduce 429 exposure.
    for(let i=0;i<list.length;i+=500){
      if(options.signal?.aborted)throw apiAbortError();
      const batch=list.slice(i,i+500),keys=batch.map(x=>x.instrumentKey);
      const url="/api/upstox/quote?instrument_key="+encodeURIComponent(keys.join(","));
      const body=await requestJson(url,options),rows=body?.data||{};
      for(const item of batch){
        const raw=rows[item.instrumentKey]||rows[item.instrumentKey.replace("|",":")];
        if(!raw||!Number.isFinite(Number(raw.last_price)))continue;
        output[item.symbol]={...normalizeQuote({data:{[item.instrumentKey]:raw}},item.instrumentKey),symbol:item.symbol,instrumentKey:item.instrumentKey};
      }
    }
    return output;
  }
  async function getQuoteByKey(instrumentKey) {
    const body = await requestJson("/api/upstox/quote?instrument_key=" + encodeURIComponent(instrumentKey));
    return normalizeQuote(body, instrumentKey);
  }
  async function getQuote(symbol) {
    const normalized=String(symbol||"").trim().toUpperCase();
    if(!marketSession()){
      const cached=readMarketCache(normalized,"1m") || readMarketCache(normalized,"1h") || readMarketCache(normalized,"1D");
      if(cached?.quote) return {...cached.quote,symbol:normalized,source:"Local cache",cached:true};
      throw new Error("Market is closed. No Upstox request was made, and no previously cached quote exists on this device.");
    }
    const instrument = await getInstrument(normalized);
    return { ...await getQuoteByKey(instrument.instrument_key), instrumentKey:instrument.instrument_key, symbol:instrument.trading_symbol, source:"Upstox" };
  }
  async function getMarket(symbol, timeframe, options = {}) {
    const normalized=String(symbol||"").trim().toUpperCase();
    const tf = TIMEFRAMES[timeframe];
    if (!tf) throw new Error("Unsupported timeframe: " + timeframe);
    // Historical candles remain available after NSE hours. Do not block the first load merely because the market is closed.
    const sessionOpen=marketSession();
    const candlesOnly=options?.candlesOnly===true;
    const instrument = await getInstrument(normalized,options);
    const [unit, interval, days, duration] = tf;
    const now = new Date(), to = istDate(now), from = istDate(new Date(now.getTime() - days * 86_400_000));
    const url = "/api/upstox/candles?instrument_key=" + encodeURIComponent(instrument.instrument_key) +
      "&unit=" + encodeURIComponent(unit) + "&interval=" + encodeURIComponent(interval) +
      "&to_date=" + encodeURIComponent(to) + "&from_date=" + encodeURIComponent(from);
    const cachedMarket=readMarketCache(normalized,timeframe);
    let quote,candles;
    let dataQuality="LIVE";
    const mapCandles=rows=>(rows||[]).map(c=>({
      time:c[0],timestamp:Date.parse(c[0]),open:Number(c[1]),high:Number(c[2]),low:Number(c[3]),close:Number(c[4]),volume:c[5]==null?null:Number(c[5])
    })).filter(c=>Number.isFinite(c.timestamp)&&[c.open,c.high,c.low,c.close].every(Number.isFinite))
      .sort((a,b)=>a.timestamp-b.timestamp);
    if(cachedMarket?.candles?.length && ["minutes","hours","days"].includes(unit)) {
      // Refresh from Upstox, but keep the last verified local data if either endpoint is rate-limited.
      // During market hours request only today's intraday feed. After close, request the
      // full historical range: Upstox's intraday endpoint may stop serving today's session
      // once the exchange closes, while the historical endpoint contains completed candles.
      const refreshUrl=sessionOpen?url+"&intraday=true":url;
      const liveResult=await Promise.allSettled([requestJson(refreshUrl,options)]);
      const live=liveResult[0].status==="fulfilled"?liveResult[0].value:null;
      const fresh=mapCandles(live?.data?.candles);
      const prior=cachedMarket.candles.filter(c=>istDate(new Date(c.timestamp))!==to);
      const currentCached=cachedMarket.candles.filter(c=>istDate(new Date(c.timestamp))===to);
      if(sessionOpen){
        candles=[...prior,...(fresh.length?fresh:currentCached)].sort((a,b)=>a.timestamp-b.timestamp);
      }else{
        // Closed-session historical response is authoritative for the requested date range.
        candles=fresh.length?fresh:cachedMarket.candles;
      }
      quote=cachedMarket.quote||null;
      if(!live||!fresh.length||live?._niftyscope_cache_fallback){dataQuality=live?._niftyscope_cache_fallback?"CACHED FALLBACK · UPSTOX RATE LIMITED":"CACHED FALLBACK";} 
    } else if(cachedMarket?.candles?.length) {
      const quoteResult=candlesOnly?null:await Promise.allSettled([getQuoteByKey(instrument.instrument_key)]);
      quote=candlesOnly?(cachedMarket.quote||null):(quoteResult[0].status==="fulfilled"?quoteResult[0].value:cachedMarket.quote||null);
      candles=cachedMarket.candles;
      if(!candlesOnly&&quoteResult[0].status!=="fulfilled")dataQuality="CACHED FALLBACK";
    } else {
      let historyResult,quoteResult;
      if(candlesOnly){
        [historyResult]=await Promise.allSettled([requestJson(url,options)]);
        quoteResult={status:"rejected"};
      }else{
        // Candle response is sufficient for initial rendering. Live LTP arrives on the independent WebSocket.
        [historyResult]=await Promise.allSettled([requestJson(url)]);
        quoteResult={status:"rejected"};
      }
      if(historyResult.status!=="fulfilled")throw historyResult.reason;
      candles=mapCandles(historyResult.value?.data?.candles);
      if(historyResult.value?._niftyscope_cache_fallback)dataQuality="CACHED FALLBACK · UPSTOX RATE LIMITED";
      quote=quoteResult.status==="fulfilled"?quoteResult.value:null;
      if(!quote&&candles.length){
        const last=candles.at(-1);
        quote={lastPrice:last.close,previousClose:null,open:last.open,high:last.high,low:last.low,volume:last.volume,timestamp:last.time,fetchedAt:nowIso()};
        dataQuality="CANDLE-ONLY FALLBACK";
      }
    }
    const istParts = new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(now);
    const ist = Object.fromEntries(istParts.map(x=>[x.type,x.value]));
    const minuteOfDay = Number(ist.hour)*60+Number(ist.minute);
    const sessionClosed = !["Mon","Tue","Wed","Thu","Fri"].includes(ist.weekday) || minuteOfDay >= 930 || minuteOfDay < 555;
    if(!quote&&candles.length){const last=candles.at(-1);quote={lastPrice:last.close,previousClose:null,open:last.open,high:last.high,low:last.low,volume:last.volume,timestamp:last.time,fetchedAt:nowIso()};dataQuality="CANDLE-ONLY FALLBACK";}
    const completed = candles.filter(c => c.timestamp + duration <= now.getTime() || (timeframe === "1D" && sessionClosed && istDate(new Date(c.timestamp)) === to)).slice(-500);
    if (completed.length < 2) throw new Error("Upstox returned fewer than two completed candles. Try refreshing after more market data is available.");
    if (!sessionOpen && dataQuality === "LIVE") dataQuality="LATEST MARKET DATA";
    else if (!sessionOpen && dataQuality === "LIVE · INDICATORS WARMING UP") dataQuality="LATEST MARKET DATA · INDICATORS WARMING UP";
    if (completed.length < 50 && dataQuality === "LIVE") dataQuality="LIVE · INDICATORS WARMING UP";
    for (let i=1;i<completed.length;i++) {
      if (completed[i].timestamp <= completed[i-1].timestamp) throw new Error("Duplicate or unordered candle timestamps detected.");
      if (completed[i].high < Math.max(completed[i].open,completed[i].close) ||
          completed[i].low > Math.min(completed[i].open,completed[i].close) ||
          completed[i].high < completed[i].low) throw new Error("Invalid OHLC candle received from Upstox.");
    }
    connected = true;
    const result={
      status:"ok", source:dataQuality==="LIVE"?"Upstox":dataQuality, exchange:"NSE", symbol:instrument.trading_symbol,
      instrumentKey:instrument.instrument_key, timeframe, marketAsOf:now.getTime(), fetchedAt:nowIso(),
      quote, lastPrice:quote.lastPrice, quoteTimestamp:quote.timestamp,
      candles:completed, candleMode:"completed_only",
      latestCandleTime:completed.at(-1)?.time || null,marketSession:sessionOpen?"open":"closed",cached:dataQuality.includes("CACHED"),dataQuality
    };
    writeMarketCache(normalized,timeframe,result);
    return result;
  }
  async function getHistoricalMarket(symbol,timeframe,date,options={}) {
    const normalized=String(symbol||"").trim().toUpperCase();
    const tf=TIMEFRAMES[timeframe];
    if(!tf) throw new Error("Unsupported timeframe: "+timeframe);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(String(date||"")) || Number.isNaN(Date.parse(date+"T00:00:00Z"))) throw new Error("Choose a valid trading date.");
    const instrument=await getInstrument(normalized,options);
    const [unit,interval,days,duration]=tf;
    const from=istDate(new Date(Date.parse(date+"T00:00:00+05:30")-days*86_400_000));
    const url="/api/upstox/candles?instrument_key="+encodeURIComponent(instrument.instrument_key)+"&unit="+encodeURIComponent(unit)+"&interval="+encodeURIComponent(interval)+"&to_date="+encodeURIComponent(date)+"&from_date="+encodeURIComponent(from)+(options.forceRefresh?"&fresh=true":"");
    const history=await requestJson(url,options);
    const source=history?.data?.candles||[];
    const candles=source.map(c=>({time:c[0],timestamp:Date.parse(c[0]),open:Number(c[1]),high:Number(c[2]),low:Number(c[3]),close:Number(c[4]),volume:c[5]==null?null:Number(c[5])}))
      .filter(c=>Number.isFinite(c.timestamp)&&[c.open,c.high,c.low,c.close].every(Number.isFinite))
      .sort((a,b)=>a.timestamp-b.timestamp);
    for(let i=0;i<candles.length;i++){
      const c=candles[i];
      if(c.high<Math.max(c.open,c.close)||c.low>Math.min(c.open,c.close)||c.high<c.low) throw new Error("Invalid OHLC candle received from Upstox.");
      if(i&&c.timestamp<=candles[i-1].timestamp) throw new Error("Duplicate or unordered historical candles received.");
    }
    if(!candles.length) throw new Error("Upstox returned no candles for "+date+". Check the trading date, instrument and Upstox historical-data availability.");
    const result={status:"ok",source:"Upstox historical",exchange:"NSE",symbol:instrument.trading_symbol,instrumentKey:instrument.instrument_key,timeframe,date,fetchedAt:nowIso(),candles,candleMode:"historical_completed",cached:false};
    // Historical requests must never overwrite the latest-session cache used by Interfaces 01 and 02.
    return result;
  }
  window.NiftyScopePrivate = {
    getMarket, getQuote, getUniverse, getStockDirectory, getScannerUniverse, getScannerQuotes, searchStocks, getInstrument, getHistoricalMarket, getCachedMarket:(symbol,timeframe)=>readMarketCache(String(symbol||"").trim().toUpperCase(),timeframe), isMarketOpen:marketSession, hasKey:() => connected,
    forget:() => { connected = false; instrumentCache.clear(); }
  };
})();
(() => {
  const instrumentCache = new Map();
  let universeCache = null,scannerUniverseCache=null;
  let stockDirectoryCache = null;
  let stockDirectoryPromise = null;
  let connected = false;
  let upstoxCooldownUntil = 0,api429Count=0;
  const inFlightRequests = new Map(),scannerQuoteCache=new Map();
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
  async function requestJson(url,options={}) {
    const now=Date.now(),key=String(url),ttl=options.cacheTtl??(key.includes("/api/upstox/candles")?9000:key.includes("/api/model/scanner-universe")?900000:0);
    if(ttl){const hit=scannerQuoteCache.get(key);if(hit&&hit.expires>now)return JSON.parse(hit.body);}
    const isUpstoxRequest=key.startsWith("/api/upstox/");
    if(isUpstoxRequest&&now<upstoxCooldownUntil)throw new Error("Upstox rate-limit cooldown active for "+Math.ceil((upstoxCooldownUntil-now)/1000)+"s. Cached candles are retained; no additional Upstox requests will be sent.");
    if(inFlightRequests.has(key))return inFlightRequests.get(key);
    const pending=(async()=>{
      const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),18000);
      try{
        const response=await fetch(url,{headers:{Accept:"application/json"},cache:"no-store",signal:controller.signal});
        const contentType=response.headers.get("content-type")||"",raw=await response.text();
        if(!contentType.toLowerCase().includes("json"))throw new Error("API endpoint "+url+" returned non-JSON content (HTTP "+response.status+", "+(contentType||"unknown")+"). A Cloudflare Access page or missing API route may be blocking the request.");
        let body={};try{body=raw?JSON.parse(raw):{};}catch(e){throw new Error("API endpoint "+url+" returned malformed JSON: "+(e?.message||"parse error"));}
        if(!response.ok){
          const message=body.error||body.message||("Upstox API returned HTTP "+response.status);
          if(response.status===401)throw new Error("Upstox access token is missing, expired or unauthorized. Refresh UPSTOX_ACCESS_TOKEN and redeploy.");
          if(response.status===429){if(isUpstoxRequest){api429Count=Math.min(6,api429Count+1);const wait=Math.min(300000,30000*Math.pow(2,api429Count-1));upstoxCooldownUntil=Date.now()+wait;}throw new Error("Upstox rate limit reached. Upstox requests paused to protect the API quota.");}
          if(body.code==="MARKET_CLOSED")throw new Error("NSE market is closed. No live quote request was made.");
          throw new Error(message);
        }
        if(body.status&&body.status!=="success")throw new Error(body.errors?.[0]?.message||"Upstox returned an unsuccessful response.");
        if(isUpstoxRequest)api429Count=0;
        if(ttl)scannerQuoteCache.set(key,{expires:Date.now()+ttl,body:JSON.stringify(body)});
        return body;
      }finally{clearTimeout(timeout);}
    })();
    inFlightRequests.set(key,pending);
    try{return await pending;}finally{if(inFlightRequests.get(key)===pending)inFlightRequests.delete(key);}
  }
  async function getUniverse(force=false) {
    if(universeCache && !force) return universeCache;
    const body=await requestJson("/api/universe");
    if(!Array.isArray(body.stocks) || body.stocks.length<450) throw new Error("Official NSE constituent list did not return the expected Nifty 500 universe.");
    universeCache=body;
    return body;
  }
  async function getStockDirectory(force=false) {
    if(stockDirectoryCache && !force) return stockDirectoryCache;
    const index=await getUniverse(force);
    const stocks=index.stocks.map(x=>({symbol:x.symbol,name:x.name||x.symbol,instrumentKey:x.instrument_key||"",isin:x.isin||""}));
    stockDirectoryCache={source:"Official NSE Nifty 500 constituents; other NSE stocks are searched live through Upstox",count:stocks.length,stocks};
    return stockDirectoryCache;
  }
  async function searchStocks(query) {
    const q=String(query||"").trim();
    if(q.length<2)return [];
    const body=await requestJson("/api/stocks?q="+encodeURIComponent(q));
    const rows=Array.isArray(body.data)?body.data:[];
    return rows.filter(x=>x.segment==="NSE_EQ"&&x.instrument_key&&["EQ","REIT","INVIT"].includes(x.instrument_type))
      .map(x=>({symbol:String(x.trading_symbol||"").toUpperCase(),name:x.name||x.short_name||x.trading_symbol,instrumentKey:x.instrument_key,isin:x.isin||"",instrument_type:x.instrument_type}))
      .filter(x=>x.symbol);
  }
  async function getInstrument(symbol) {
    const normalized=String(symbol||"").trim().toUpperCase();
    if(!normalized)throw new Error("Enter an NSE trading symbol or company name.");
    if(instrumentCache.has(normalized))return instrumentCache.get(normalized);
    // Resolve Nifty 500 symbols from the already verified Supabase/Upstox
    // mapping first. The public NSE CSV is useful for the directory UI, but
    // must not be a hard dependency for chart/history requests.
    let directory=null;
    try{directory=await getStockDirectory();}catch{}
    const local=directory?.stocks?.find(x=>x.symbol===normalized);
    if(local?.instrumentKey){const match={segment:"NSE_EQ",instrument_type:"EQ",trading_symbol:local.symbol,name:local.name,instrument_key:local.instrumentKey,isin:local.isin};instrumentCache.set(normalized,match);return match;}
    try{
      const verified=await getScannerUniverse();
      const mapped=verified.stocks.find(x=>String(x.symbol).toUpperCase()===normalized);
      if(mapped?.instrumentKey){const match={segment:"NSE_EQ",instrument_type:"EQ",trading_symbol:mapped.symbol,name:mapped.name||mapped.symbol,instrument_key:mapped.instrumentKey,isin:mapped.isin||""};instrumentCache.set(normalized,match);return match;}
    }catch{}
    const rows=await searchStocks(normalized);
    const match=rows.find(x=>x.symbol===normalized)||rows.find(x=>x.name.toUpperCase()===normalized)||rows.find(x=>x.name.toUpperCase().includes(normalized));
    if(!match)throw new Error("No matching NSE-listed equity found for "+normalized+". Try its trading symbol or company name.");
    const result={segment:"NSE_EQ",instrument_type:match.instrument_type||"EQ",trading_symbol:match.symbol,name:match.name,instrument_key:match.instrumentKey,isin:match.isin};
    instrumentCache.set(normalized,result);instrumentCache.set(match.symbol,result);
    return result;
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
  async function getScannerUniverse(force=false){
    if(scannerUniverseCache&&!force)return scannerUniverseCache;
    const body=await requestJson("/api/model/scanner-universe",{cacheTtl:900000});
    if(!Array.isArray(body.stocks)||body.stocks.length!==500||Number(body.count)!==500)throw new Error(body.error||"Verified scanner universe is incomplete; exactly 500 Nifty 500 instrument mappings are required.");
    if(body.stocks.some(x=>!x.symbol||!/^NSE_EQ\|[A-Za-z0-9 ._-]{1,80}$/.test(x.instrumentKey)))throw new Error("Scanner universe contains an invalid or unmapped Upstox instrument key.");
    scannerUniverseCache=body;
    return body;
  }
  async function getScannerQuotes(stocks){
    const list=(stocks||[]).filter(x=>x?.instrumentKey);
    if(!list.length)throw new Error("No verified instruments were supplied for live quote screening.");
    if(list.length>500)throw new Error("Scanner quote batch exceeds the 500-instrument Upstox limit.");
    const keys=list.map(x=>x.instrumentKey),url="/api/upstox/quote?instrument_key="+encodeURIComponent(keys.join(","));
    const body=await requestJson(url,{cacheTtl:0}),rows=body?.data||{},out={};
    for(const item of list){
      const raw=rows[item.instrumentKey]||rows[item.instrumentKey.replace("|",":")];
      if(!raw||!Number.isFinite(Number(raw.last_price))||Number(raw.last_price)<=0)continue;
      const quote=normalizeQuote({data:{[item.instrumentKey]:raw}},item.instrumentKey);
      out[item.symbol]={...quote,symbol:item.symbol,instrumentKey:item.instrumentKey,turnover:(Number(raw.volume)||0)*(Number(raw.last_price)||0)};
    }
    return out;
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
  async function getMarket(symbol, timeframe, options={}) {
    const normalized=String(symbol||"").trim().toUpperCase();
    const tf = TIMEFRAMES[timeframe];
    if (!tf) throw new Error("Unsupported timeframe: " + timeframe);
    // Database-first path: never silently fall back to Upstox or browser cache.
    const dbResponse=await fetch("/api/market/candles?symbol="+encodeURIComponent(normalized)+"&timeframe="+encodeURIComponent(timeframe)+(options.date?"&date="+encodeURIComponent(options.date):""),{headers:{Accept:"application/json"},cache:"no-store"});
    const dbBody=await dbResponse.json().catch(()=>({}));
    if(!dbResponse.ok)throw new Error(dbBody.error||"Database candle request failed (HTTP "+dbResponse.status+").");
    const dbCandles=(dbBody.candles||[]).map(x=>({...x,timestamp:Number(x.timestamp)||Date.parse(x.time)})).filter(x=>Number.isFinite(x.timestamp));
    if(dbCandles.length<2)throw new Error("Database returned fewer than two valid candles for "+normalized+" "+timeframe+".");
    const dbResult={status:"ok",source:dbBody.source||"Database",exchange:"NSE",symbol:normalized,instrumentKey:dbBody.instrumentKey||"",timeframe,fetchedAt:dbBody.fetchedAt||nowIso(),quote:dbBody.quote||null,lastPrice:dbBody.quote?.lastPrice??dbCandles.at(-1).close,quoteTimestamp:dbCandles.at(-1).time,candles:dbCandles,candleMode:"database_completed",latestCandleTime:dbCandles.at(-1).time,marketSession:marketSession()?"open":"closed",cached:false,dataQuality:"DATABASE · "+(dbBody.source||"STORED CANDLES"),databaseRows:dbBody.rows||dbCandles.length};
    writeMarketCache(normalized,timeframe,dbResult);
    connected=true;
    return dbResult;
    // Historical candles remain available after NSE hours. Do not block the first load merely because the market is closed.
    const sessionOpen=marketSession();
    const instrument = options.instrumentKey&&/^NSE_EQ\|[A-Za-z0-9 ._-]{1,80}$/.test(options.instrumentKey)?{segment:"NSE_EQ",instrument_type:"EQ",trading_symbol:normalized,instrument_key:options.instrumentKey}:await getInstrument(normalized);
    const [unit, interval, days, duration] = tf;
    const now = new Date(), to = istDate(now), from = istDate(new Date(now.getTime() - days * 86_400_000));
    const url = "/api/upstox/candles?instrument_key=" + encodeURIComponent(instrument.instrument_key) +
      "&unit=" + encodeURIComponent(unit) + "&interval=" + encodeURIComponent(interval) +
      "&to_date=" + encodeURIComponent(to) + "&from_date=" + encodeURIComponent(from) + (options.force ? "&refresh_id=" + Date.now() : "");
    const cachedMarket=readMarketCache(normalized,timeframe);
    let quote,candles,refreshError=null;
    let dataQuality="LIVE";
    const mapCandles=rows=>(rows||[]).map(c=>({
      time:c[0],timestamp:Date.parse(c[0]),open:Number(c[1]),high:Number(c[2]),low:Number(c[3]),close:Number(c[4]),volume:c[5]==null?null:Number(c[5])
    })).filter(c=>Number.isFinite(c.timestamp)&&[c.open,c.high,c.low,c.close].every(Number.isFinite))
      .sort((a,b)=>a.timestamp-b.timestamp);
    if(cachedMarket?.candles?.length) {
      // During market hours refresh only intraday data. Outside hours request historical data only.
      // The latest candle supplies the price; avoid a separate quote call for every timeframe.
      try {
        const body=await requestJson(sessionOpen?url+"&intraday=true":url);
        const fresh=mapCandles(body?.data?.candles);
        if(sessionOpen) {
          const prior=cachedMarket.candles.filter(c=>istDate(new Date(c.timestamp))!==to);
          const currentCached=cachedMarket.candles.filter(c=>istDate(new Date(c.timestamp))===to);
          candles=[...prior,...(fresh.length?fresh:currentCached)].sort((a,b)=>a.timestamp-b.timestamp);
        } else candles=fresh.length?fresh:cachedMarket.candles;
        if(!fresh.length)dataQuality="CACHED FALLBACK";
      } catch(e) {
        if(options.force)throw e;
        refreshError=String(e?.message||e);
        candles=cachedMarket.candles;
        dataQuality="CACHED FALLBACK";
      }
      quote=cachedMarket.quote||null;
    } else {
      // One candle-history request per timeframe; price is derived from its latest candle.
      const body=await requestJson(url);
      candles=mapCandles(body?.data?.candles);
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
      instrumentKey:instrument.instrument_key, timeframe, fetchedAt:nowIso(),
      quote, lastPrice:quote.lastPrice, quoteTimestamp:quote.timestamp,
      candles:completed, candleMode:"completed_only",
      latestCandleTime:completed.at(-1)?.time || null,marketSession:sessionOpen?"open":"closed",cached:dataQuality.includes("CACHED"),dataQuality,refreshError
    };
    writeMarketCache(normalized,timeframe,result);
    return result;
  }
  async function getHistoricalMarket(symbol,timeframe,date) {
    const normalized=String(symbol||"").trim().toUpperCase();
    const tf=TIMEFRAMES[timeframe];
    if(!tf) throw new Error("Unsupported timeframe: "+timeframe);
    const dbResponse=await fetch("/api/market/candles?symbol="+encodeURIComponent(normalized)+"&timeframe="+encodeURIComponent(timeframe)+"&date="+encodeURIComponent(date),{headers:{Accept:"application/json"},cache:"no-store"});
    const dbBody=await dbResponse.json().catch(()=>({}));
    if(!dbResponse.ok)throw new Error(dbBody.error||"Database historical request failed (HTTP "+dbResponse.status+").");
    const dbCandles=(dbBody.candles||[]).map(x=>({...x,timestamp:Number(x.timestamp)||Date.parse(x.time)})).filter(x=>Number.isFinite(x.timestamp));
    if(!dbCandles.length)throw new Error("No database candles for "+normalized+" on "+date+".");
    return {status:"ok",source:dbBody.source||"Database",exchange:"NSE",symbol:normalized,instrumentKey:dbBody.instrumentKey||"",timeframe,date,fetchedAt:dbBody.fetchedAt||nowIso(),candles:dbCandles,candleMode:"database_historical",cached:false};
    if(!/^\d{4}-\d{2}-\d{2}$/.test(String(date||"")) || Number.isNaN(Date.parse(date+"T00:00:00Z"))) throw new Error("Choose a valid trading date.");
    const instrument=await getInstrument(normalized);
    const [unit,interval,days,duration]=tf;
    const from=istDate(new Date(Date.parse(date+"T00:00:00+05:30")-days*86_400_000));
    const url="/api/upstox/candles?instrument_key="+encodeURIComponent(instrument.instrument_key)+"&unit="+encodeURIComponent(unit)+"&interval="+encodeURIComponent(interval)+"&to_date="+encodeURIComponent(date)+"&from_date="+encodeURIComponent(from);
    const history=await requestJson(url);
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
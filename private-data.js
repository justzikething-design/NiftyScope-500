(() => {
  const instrumentCache = new Map();
  const instrumentPromises = new Map();
  let universeCache = null;
  let universeFailureUntil = 0;
  let universeFailureMessage = "";
  let stockDirectoryCache = null;
  let stockDirectoryPromise = null;
  let connected = false;
  const apiResponseCache=new Map(),apiInflight=new Map();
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
    if(url.includes("/api/stocks"))return 60000;
    if(url.includes("/api/universe")||url.includes("/api/model/scanner-universe"))return 60000;
    return 0;
  }
  async function requestJson(url,options={}) {
    const signal=options?.signal||null,key=String(url),ttl=apiCacheTtl(key),now=Date.now();
    if(signal?.aborted)throw apiAbortError();
    const cached=ttl?apiResponseCache.get(key):null;
    if(cached&&cached.expires>now)return JSON.parse(cached.json);
    const existing=apiInflight.get(key);
    if(existing&&!existing.signal?.aborted)return existing.promise.then(body=>JSON.parse(JSON.stringify(body)));
    const requestEntry={signal,promise:null};
    requestEntry.promise=(async()=>{
      const controller=new AbortController(),abort=()=>controller.abort();
      signal?.addEventListener("abort",abort,{once:true});
      const timeout=setTimeout(()=>controller.abort(),18000);
      try{
        const response=await fetch(url,{headers:{Accept:"application/json"},cache:"no-store",signal:controller.signal});
        const contentType=response.headers.get("content-type")||"",raw=await response.text();
        let body={};
        if(raw){
          if(!contentType.toLowerCase().includes("json"))throw new Error("Database API "+url+" returned non-JSON content (HTTP "+response.status+", content-type "+(contentType||"unknown")+"). Check the Pages Function route and Cloudflare Access response.");
          try{body=JSON.parse(raw);}catch(e){throw new Error("Database API "+url+" returned malformed JSON: "+e.message);}
        }else if(response.ok)throw new Error("Database API "+url+" returned an empty response.");
        if(!response.ok)throw new Error(body.error||body.message||("Database API returned HTTP "+response.status));
        if(body.status&&body.status!=="success"&&body.status!=="ok")throw new Error(body.errors?.[0]?.message||body.error||"Database API returned an unsuccessful response.");
        if(ttl)apiResponseCache.set(key,{expires:Date.now()+ttl,json:JSON.stringify(body)});
        while(apiResponseCache.size>500)apiResponseCache.delete(apiResponseCache.keys().next().value);
        return body;
      }finally{clearTimeout(timeout);signal?.removeEventListener("abort",abort);}
    })();
    apiInflight.set(key,requestEntry);
    try{return await requestEntry.promise;}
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
    stockDirectoryCache={source:"Cloudflare D1 active instrument directory",count:stocks.length,stocks};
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
    // Resolve the instrument key from the D1-backed instrument directory. The NSE constituent
    // CSV contains names/symbols but no instrument_key, so waiting for it here
    // only delays the market-data request (especially on a cold market open).
    const rows=await searchStocks(normalized,options);
    const match=rows.find(x=>x.symbol===normalized)||rows.find(x=>x.name.toUpperCase()===normalized)||rows.find(x=>x.name.toUpperCase().includes(normalized));
    if(!match)throw new Error("No matching NSE-listed equity found for "+normalized+". Cloudflare D1 instrument search returned no matching instrument.");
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
  async function getScannerUniverse(options={}) {
    const body=await requestJson("/api/model/scanner-universe",options);
    if(!Array.isArray(body.stocks)||body.stocks.length!==500||Number(body.count)!==500)throw new Error("Verified D1 Nifty 500 scanner universe is incomplete.");
    return body;
  }
  async function getQuote(symbol) {
    const normalized=String(symbol||"").trim().toUpperCase();
    if(!normalized)throw new Error("Enter a stock symbol.");
    let lastError=null;
    for(const timeframe of ["15m","1h","1D"]){
      try{
        const market=await getMarket(normalized,timeframe);
        const last=market.candles?.at(-1);
        if(!last)continue;
        return {...(market.quote||{}),lastPrice:Number(market.quote?.lastPrice??last.close),
          previousClose:market.quote?.previousClose??market.candles.at(-2)?.close??null,
          open:last.open,high:last.high,low:last.low,volume:last.volume,timestamp:last.time,
          symbol:normalized,source:market.source||"Cloudflare D1/R2",cached:false,stale:(Date.now()-(Date.parse(last.time)||0))>Math.max((TIMEFRAMES[timeframe]?.[3]||900000)*2,120000)};
      }catch(error){lastError=error;}
    }
    throw new Error("No stored D1/R2 quote or candle data is available for "+normalized+". "+(lastError?.message||""));
  }
  async function getScannerQuotes(stocks,options={}) {
    const list=(stocks||[]).filter(x=>x?.symbol);
    if(!list.length)throw new Error("No symbols were supplied for stored-quote screening.");
    const symbols=[...new Set(list.map(x=>String(x.symbol).toUpperCase()))];
    const body=await requestJson("/api/market/quotes?symbols="+encodeURIComponent(symbols.join(",")),options);
    const source=body.source||"Cloudflare D1 live_quotes",rows=body.quotes||{},output={};
    for(const item of list){
      const quote=rows[String(item.symbol).toUpperCase()];
      if(!quote||quote.stale||!Number.isFinite(Number(quote.lastPrice))||Number(quote.lastPrice)<=0)continue;
      output[item.symbol]={...quote,symbol:item.symbol,instrumentKey:item.instrumentKey||"",source,stale:false,turnover:(Number(quote.volume)||0)*Number(quote.lastPrice)};
    }
    return output;
  }
  async function getMarket(symbol,timeframe,options={}) {
    const normalized=String(symbol||"").trim().toUpperCase();
    if(!normalized)throw new Error("Enter a stock symbol.");
    if(!TIMEFRAMES[timeframe])throw new Error("Unsupported timeframe: "+timeframe);
    const params=new URLSearchParams({symbol:normalized,timeframe,limit:String(Math.min(10000,Math.max(2,Number(options.limit)||1000)))});
    if(options.date)params.set("date",options.date);
    if(options.from)params.set("from",options.from);
    if(options.to)params.set("to",options.to);
    const response=await fetch("/api/market/candles?"+params.toString(),{headers:{Accept:"application/json"},cache:"no-store",signal:options.signal});
    const body=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(body.error||"Stored market data request failed (HTTP "+response.status+").");
    const candles=(body.candles||[]).map(x=>({...x,timestamp:Number(x.timestamp)||Date.parse(x.time)})).filter(x=>Number.isFinite(x.timestamp));
    if(candles.length<2)throw new Error("Fewer than two valid stored candles were returned for "+normalized+" "+timeframe+".");
    const result={status:"ok",source:body.source||"Cloudflare D1/R2",exchange:"NSE",symbol:normalized,
      timeframe,fetchedAt:body.fetchedAt||nowIso(),quote:body.quote||null,
      lastPrice:body.quote?.lastPrice??candles.at(-1).close,quoteTimestamp:candles.at(-1).time,
      candles,candleMode:"database_completed",latestCandleTime:candles.at(-1).time,
      marketSession:marketSession()?"open":"closed",cached:false,
      dataQuality:"DATABASE · "+(body.source||"STORED CANDLES"),databaseRows:body.rows||candles.length};
    writeMarketCache(normalized,timeframe,result);connected=true;return result;
  }
  async function getHistoricalMarket(symbol,timeframe,date,options={}) {
    if(!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(String(date||""))||Number.isNaN(Date.parse(date+"T00:00:00+05:30")))throw new Error("Choose a valid trading date.");
    const lookbackDays={"1m":30,"2m":30,"3m":30,"5m":182,"10m":182,"15m":365,"30m":730,"1h":1095,"2h":1095,"4h":1095,"1D":3650,"1W":3650};
    if(!TIMEFRAMES[timeframe])throw new Error("Unsupported timeframe: "+timeframe);
    const from=istDate(new Date(Date.parse(date+"T00:00:00+05:30")-(lookbackDays[timeframe]||365)*86400000));
    return getMarket(symbol,timeframe,{...options,from,to:date,limit:10000});
  }
  window.NiftyScopePrivate = {
    getMarket, getQuote, getUniverse, getStockDirectory, getScannerUniverse, getScannerQuotes, searchStocks, getInstrument, getHistoricalMarket, getCachedMarket:(symbol,timeframe)=>readMarketCache(String(symbol||"").trim().toUpperCase(),timeframe), isMarketOpen:marketSession, hasKey:() => connected,
    forget:() => { connected = false; instrumentCache.clear(); }
  };
})();
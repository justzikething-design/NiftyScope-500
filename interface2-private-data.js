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
    // Resolve symbols from the verified Cloudflare D1 instrument directory first.
    // Stock search is also backed by D1; no browser-side Upstox lookup is used.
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
    const list=(stocks||[]).filter(x=>x?.symbol);
    if(!list.length)throw new Error("No symbols were supplied for stored-quote screening.");
    const out={};let cursor=0;
    const worker=async()=>{while(cursor<list.length){const item=list[cursor++];try{
      const quote=await getQuote(item.symbol);
      if(Number.isFinite(quote.lastPrice)&&quote.lastPrice>0)out[item.symbol]={...quote,symbol:item.symbol,instrumentKey:item.instrumentKey||"",turnover:(Number(quote.volume)||0)*quote.lastPrice};
    }catch{} }};
    await Promise.all(Array.from({length:Math.min(4,list.length)},worker));
    return out;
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
          symbol:normalized,source:market.source||market.dataQuality||"Cloudflare D1/R2",
          cached:false,stale:!marketSession()};
      }catch(error){lastError=error;}
    }
    throw new Error("No stored D1/R2 quote or candle data is available for "+normalized+". "+(lastError?.message||""));
  }
  async function getMarket(symbol, timeframe, options={}) {
    const normalized=String(symbol||"").trim().toUpperCase();
    if(!normalized)throw new Error("Enter a stock symbol.");
    if(!TIMEFRAMES[timeframe])throw new Error("Unsupported timeframe: "+timeframe);
    const params=new URLSearchParams({symbol:normalized,timeframe,limit:String(Math.min(10000,Math.max(2,Number(options.limit)||1000)))});
    if(options.date)params.set("date",options.date);
    if(options.from)params.set("from",options.from);
    if(options.to)params.set("to",options.to);
    const response=await fetch("/api/market/candles?"+params.toString(),{headers:{Accept:"application/json"},cache:"no-store"});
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
    writeMarketCache(normalized,timeframe,result);
    connected=true;
    return result;
  }
  async function getHistoricalMarket(symbol,timeframe,date) {
    if(!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(String(date||""))||Number.isNaN(Date.parse(date+"T00:00:00+05:30")))throw new Error("Choose a valid trading date.");
    const lookbackDays={"1m":30,"2m":30,"3m":30,"5m":182,"10m":182,"15m":365,"30m":730,"1h":1095,"2h":1095,"4h":1095,"1D":3650,"1W":3650};
    if(!TIMEFRAMES[timeframe])throw new Error("Unsupported timeframe: "+timeframe);
    const from=istDate(new Date(Date.parse(date+"T00:00:00+05:30")-(lookbackDays[timeframe]||365)*86400000));
    return getMarket(symbol,timeframe,{from,to:date,limit:10000});
  }
  window.NiftyScopePrivate = {
    getMarket, getQuote, getUniverse, getStockDirectory, getScannerUniverse, getScannerQuotes, searchStocks, getInstrument, getHistoricalMarket, getCachedMarket:(symbol,timeframe)=>readMarketCache(String(symbol||"").trim().toUpperCase(),timeframe), isMarketOpen:marketSession, hasKey:() => connected,
    forget:() => { connected = false; instrumentCache.clear(); }
  };
})();
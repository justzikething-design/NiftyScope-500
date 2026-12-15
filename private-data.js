(() => {
  const instrumentCache = new Map();
  let universeCache = null;
  let connected = false;
  const TIMEFRAMES = {
    "1m": ["minutes","1",30,60_000], "2m": ["minutes","2",30,120_000],
    "3m": ["minutes","3",30,180_000], "5m": ["minutes","5",30,300_000],
    "10m": ["minutes","10",30,600_000], "15m": ["minutes","15",30,900_000],
    "30m": ["minutes","30",90,1_800_000], "1h": ["hours","1",90,3_600_000],
    "2h": ["hours","2",90,7_200_000], "4h": ["hours","4",90,14_400_000],
    "1D": ["days","1",365,86_400_000], "1W": ["weeks","1",365,604_800_000]
  };
  const nowIso = () => new Date().toISOString();
  function istDate(date) {
    return new Intl.DateTimeFormat("en-CA", { timeZone:"Asia/Kolkata", year:"numeric", month:"2-digit", day:"2-digit" }).format(date);
  }
  async function requestJson(url) {
    const response = await fetch(url, { headers:{ Accept:"application/json" }, cache:"no-store" });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = body.error || body.message || ("Upstox API returned HTTP " + response.status);
      if (response.status === 401) throw new Error("Upstox access token is missing, expired or unauthorized. Refresh the token in GitHub secret UPSTOX_ACCESS_TOKEN and redeploy.");
      if (response.status === 429) throw new Error("Upstox rate limit reached. Wait before retrying.");
      throw new Error(message);
    }
    if (body.status && body.status !== "success") throw new Error(body.errors?.[0]?.message || "Upstox returned an unsuccessful response.");
    return body;
  }
  async function getUniverse(force=false) {
    if(universeCache && !force) return universeCache;
    const body=await requestJson("/api/universe");
    if(!Array.isArray(body.stocks) || body.stocks.length<450) throw new Error("Official NSE constituent list did not return the expected Nifty 500 universe.");
    universeCache=body;
    return body;
  }
  async function getInstrument(symbol) {
    const normalized = String(symbol || "").trim().toUpperCase();
    if (!normalized) throw new Error("Enter an NSE trading symbol.");
    if (instrumentCache.has(normalized)) return instrumentCache.get(normalized);
    const result = await requestJson("/api/upstox/instruments?q=" + encodeURIComponent(normalized));
    const rows = Array.isArray(result.data) ? result.data : [];
    const match = rows.find(x => x.segment === "NSE_EQ" && ["EQ","REIT","INVIT"].includes(x.instrument_type) && String(x.trading_symbol).toUpperCase() === normalized);
    if (!match) throw new Error("No matching NSE equity instrument found for " + normalized + ".");
    instrumentCache.set(normalized, match);
    return match;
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
  async function getQuoteByKey(instrumentKey) {
    const body = await requestJson("/api/upstox/quote?instrument_key=" + encodeURIComponent(instrumentKey));
    return normalizeQuote(body, instrumentKey);
  }
  async function getQuote(symbol) {
    const instrument = await getInstrument(symbol);
    return { ...await getQuoteByKey(instrument.instrument_key), instrumentKey:instrument.instrument_key, symbol:instrument.trading_symbol, source:"Upstox" };
  }
  async function getMarket(symbol, timeframe) {
    const tf = TIMEFRAMES[timeframe];
    if (!tf) throw new Error("Unsupported timeframe: " + timeframe);
    const instrument = await getInstrument(symbol);
    const [unit, interval, days, duration] = tf;
    const now = new Date(), to = istDate(now), from = istDate(new Date(now.getTime() - days * 86_400_000));
    const url = "/api/upstox/candles?instrument_key=" + encodeURIComponent(instrument.instrument_key) +
      "&unit=" + encodeURIComponent(unit) + "&interval=" + encodeURIComponent(interval) +
      "&to_date=" + encodeURIComponent(to) + "&from_date=" + encodeURIComponent(from);
    const [history, quote] = await Promise.all([requestJson(url), getQuoteByKey(instrument.instrument_key)]);
    const source = history?.data?.candles || [];
    const candles = source.map(c => ({
      time:c[0], timestamp:Date.parse(c[0]), open:Number(c[1]), high:Number(c[2]),
      low:Number(c[3]), close:Number(c[4]), volume:c[5] == null ? null : Number(c[5])
    })).filter(c => Number.isFinite(c.timestamp) && [c.open,c.high,c.low,c.close].every(Number.isFinite))
      .sort((a,b) => a.timestamp-b.timestamp);
    const istParts = new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(now);
    const ist = Object.fromEntries(istParts.map(x=>[x.type,x.value]));
    const minuteOfDay = Number(ist.hour)*60+Number(ist.minute);
    const sessionClosed = !["Mon","Tue","Wed","Thu","Fri"].includes(ist.weekday) || minuteOfDay >= 930 || minuteOfDay < 555;
    const completed = candles.filter(c => c.timestamp + duration <= now.getTime() || (timeframe === "1D" && sessionClosed && istDate(new Date(c.timestamp)) === to)).slice(-500);
    if (completed.length < 30) throw new Error("Upstox returned only " + completed.length + " completed candles. More history is required for reliable indicator calculations.");
    for (let i=1;i<completed.length;i++) {
      if (completed[i].timestamp <= completed[i-1].timestamp) throw new Error("Duplicate or unordered candle timestamps detected.");
      if (completed[i].high < Math.max(completed[i].open,completed[i].close) ||
          completed[i].low > Math.min(completed[i].open,completed[i].close) ||
          completed[i].high < completed[i].low) throw new Error("Invalid OHLC candle received from Upstox.");
    }
    connected = true;
    return {
      status:"ok", source:"Upstox", exchange:"NSE", symbol:instrument.trading_symbol,
      instrumentKey:instrument.instrument_key, timeframe, fetchedAt:nowIso(),
      quote, lastPrice:quote.lastPrice, quoteTimestamp:quote.timestamp,
      candles:completed, candleMode:"completed_only",
      latestCandleTime:completed.at(-1)?.time || null
    };
  }
  window.NiftyScopePrivate = {
    getMarket, getQuote, getUniverse, hasKey:() => connected,
    forget:() => { connected = false; instrumentCache.clear(); }
  };
})();
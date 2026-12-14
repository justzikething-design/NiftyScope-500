(() => {
  let authenticated = false;
  const TIMEFRAMES = {
    "1m": ["minutes","1",30], "2m": ["minutes","2",30], "3m": ["minutes","3",30],
    "5m": ["minutes","5",30], "10m": ["minutes","10",30], "15m": ["minutes","15",30],
    "30m": ["minutes","30",90], "1h": ["hours","1",90], "2h": ["hours","2",90],
    "4h": ["hours","4",90], "1D": ["days","1",365], "1W": ["weeks","1",365]
  };
  function istDate(date) {
    return new Intl.DateTimeFormat("en-CA", { timeZone:"Asia/Kolkata", year:"numeric", month:"2-digit", day:"2-digit" }).format(date);
  }
  async function requestJson(url) {
    const response = await fetch(url, { headers:{ Accept:"application/json" }, cache:"no-store" });
    const body = await response.json().catch(() => ({}));
    if (response.status === 401) throw new Error("Cloudflare Access login is required. Sign in with your authorized email, then retry.");
    if (!response.ok) throw new Error(body.error || body.message || ("Private API returned HTTP " + response.status));
    return body;
  }
  async function getMarket(symbol, timeframe) {
    const tf = TIMEFRAMES[timeframe];
    if (!tf) throw new Error("Unsupported timeframe: " + timeframe);
    const instruments = await requestJson("/api/upstox/instruments?q=" + encodeURIComponent(symbol));
    const rows = Array.isArray(instruments.data) ? instruments.data : [];
    const match = rows.find(x => x.segment === "NSE_EQ" && x.instrument_type === "EQ" && String(x.trading_symbol).toUpperCase() === symbol.toUpperCase());
    if (!match) throw new Error("No matching NSE equity instrument found for " + symbol + ". Try the exact NSE trading symbol.");
    const [unit, interval, days] = tf;
    const now = new Date(), to = istDate(now), from = istDate(new Date(now.getTime() - days * 86400000));
    const candleUrl = "/api/upstox/candles?instrument_key=" + encodeURIComponent(match.instrument_key) +
      "&unit=" + encodeURIComponent(unit) + "&interval=" + encodeURIComponent(interval) +
      "&to_date=" + encodeURIComponent(to) + "&from_date=" + encodeURIComponent(from);
    const quoteUrl = "/api/upstox/quote?instrument_key=" + encodeURIComponent(match.instrument_key);
    const [history, quote] = await Promise.all([requestJson(candleUrl), requestJson(quoteUrl)]);
    const source = history?.data?.candles || [];
    const candles = source.map(c => ({ time:c[0], open:Number(c[1]), high:Number(c[2]), low:Number(c[3]), close:Number(c[4]), volume:Number(c[5] ?? 0) }))
      .filter(c => [c.open,c.high,c.low,c.close,c.volume].every(Number.isFinite)).slice(-250);
    if (!candles.length) throw new Error("Upstox returned no historical candles for this symbol/timeframe.");
    const quoteData = quote?.data ? Object.values(quote.data)[0] : null;
    authenticated = true;
    return {
      status:"ok", source:"Upstox", exchange:"NSE", symbol, instrumentKey:match.instrument_key,
      timeframe, fetchedAt:new Date().toISOString(), quoteTimestamp:quoteData?.timestamp || null,
      lastPrice:quoteData?.last_price ?? null, previousClose:quoteData?.prev_close_price ?? quoteData?.ohlc?.close ?? null,
      candles, candleMode:"historical_completed"
    };
  }
  window.NiftyScopePrivate = { getMarket, hasKey:() => authenticated, connect:async()=>true, forget:()=>{ authenticated = false; } };
})();

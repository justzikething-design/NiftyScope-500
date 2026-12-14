// Private, authenticated Upstox market-data endpoint for Cloudflare Pages Functions.
// Required Pages secrets: UPSTOX_ACCESS_TOKEN and NIFTYSCOPE_ACCESS_KEY.
const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b) return false;
  const enc = new TextEncoder();
  const aa = enc.encode(a), bb = enc.encode(b);
  if (aa.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < aa.length; i++) diff |= aa[i] ^ bb[i];
  return diff === 0;
}

async function upstox(path, token) {
  const response = await fetch("https://api.upstox.com" + path, {
    headers: { Authorization: "Bearer " + token, Accept: "application/json" }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body?.errors?.[0]?.message || body?.message || "Upstox request failed");
    error.status = response.status;
    throw error;
  }
  return body;
}

function isoDate(d) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

const TF = {
  "1m": ["minutes", 1, 30], "2m": ["minutes", 2, 30], "3m": ["minutes", 3, 30],
  "5m": ["minutes", 5, 30], "10m": ["minutes", 10, 30], "15m": ["minutes", 15, 30],
  "30m": ["minutes", 30, 90], "1h": ["hours", 1, 90], "2h": ["hours", 2, 90],
  "4h": ["hours", 4, 90], "1D": ["days", 1, 365], "1W": ["weeks", 1, 365]
};

async function instrumentKey(symbol, token) {
  // Download and cache the official daily instrument master; do not guess exchange tokens.
  const cache = caches.default;
  const cacheKey = new Request("https://niftyscope-internal.invalid/instruments/nse-eq-v1");
  let response = await cache.match(cacheKey);
  if (!response) {
    response = await fetch("https://assets.upstox.com/market-quote/instruments/exchange/complete.json.gz");
    if (!response.ok) throw new Error("Unable to download Upstox instrument master");
    const raw = await response.json();
    const rows = Array.isArray(raw) ? raw : (raw.data || []);
    const equities = rows.filter(x => x.segment === "NSE_EQ" && x.instrument_type === "EQ");
    response = new Response(JSON.stringify(equities), { headers: { "content-type": "application/json", "cache-control": "public, max-age=21600" } });
    await cache.put(cacheKey, response.clone());
  }
  const rows = await response.json();
  const match = rows.find(x => String(x.trading_symbol || "").toUpperCase() === symbol);
  if (!match?.instrument_key) throw new Error("NSE equity symbol not found in today's Upstox instrument master");
  return match.instrument_key;
}

export async function onRequestGet({ request, env }) {
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\\s+/i, "") || "";
  if (!timingSafeEqual(supplied, env.NIFTYSCOPE_ACCESS_KEY)) return json({ error: "Unauthorized. Enter your private dashboard access key." }, 401);
  if (!env.UPSTOX_ACCESS_TOKEN) return json({ error: "UPSTOX_ACCESS_TOKEN is not configured in Cloudflare Pages secrets." }, 503);

  const url = new URL(request.url);
  const symbol = (url.searchParams.get("symbol") || "").trim().toUpperCase();
  const tf = url.searchParams.get("tf") || "1D";
  if (!/^[A-Z0-9&.-]{1,24}$/.test(symbol) || !TF[tf]) return json({ error: "Invalid symbol or timeframe." }, 400);

  try {
    const token = env.UPSTOX_ACCESS_TOKEN;
    const key = await instrumentKey(symbol, token);
    const [unit, interval, lookback] = TF[tf];
    const now = new Date();
    const to = isoDate(now);
    const from = isoDate(new Date(now.getTime() - lookback * 86400000));
    const candlePath = `/v3/historical-candle/${encodeURIComponent(key)}/${unit}/${interval}/${to}/${from}`;
    const [history, quote] = await Promise.all([
      upstox(candlePath, token),
      upstox(`/v3/market-quote/quotes?instrument_key=${encodeURIComponent(key)}`, token)
    ]);
    const sourceCandles = history?.data?.candles || [];
    const candles = sourceCandles.map(c => ({ time: c[0], open: Number(c[1]), high: Number(c[2]), low: Number(c[3]), close: Number(c[4]), volume: Number(c[5] || 0) }))
      .filter(c => [c.open,c.high,c.low,c.close,c.volume].every(Number.isFinite))
      .slice(-250);
    if (!candles.length) return json({ error: "Upstox returned no historical candles for this symbol/timeframe.", symbol, timeframe: tf }, 404);
    const quoteData = quote?.data ? Object.values(quote.data)[0] : null;
    return json({
      status: "ok", source: "Upstox", exchange: "NSE", symbol, instrumentKey: key, timeframe: tf,
      fetchedAt: new Date().toISOString(), quoteTimestamp: quoteData?.timestamp || null,
      lastPrice: quoteData?.last_price ?? null, previousClose: quoteData?.prev_close_price ?? quoteData?.ohlc?.close ?? null,
      candles, candleMode: "historical_completed"
    });
  } catch (error) {
    return json({ error: error.message || "Market data request failed." }, error.status && error.status >= 400 && error.status < 600 ? error.status : 502);
  }
}

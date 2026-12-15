const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" };
function reply(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS }); }
const allowed = new Set(["minutes:1","minutes:2","minutes:3","minutes:5","minutes:10","minutes:15","minutes:30","minutes:60","hours:1","hours:2","hours:3","hours:4","hours:5","days:1","weeks:1","months:1"]);
function validDate(value) { return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value + "T00:00:00Z")); }
function nseSessionOpen(now=new Date()) { const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(now); const v=Object.fromEntries(parts.map(x=>[x.type,x.value])); const m=Number(v.hour)*60+Number(v.minute); const date=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(now); const holidays=["2026-01-15","2026-01-26","2026-03-03","2026-03-26","2026-03-31","2026-04-03","2026-04-14","2026-05-01","2026-05-28","2026-06-26","2026-09-14","2026-10-02","2026-10-20","2026-11-10","2026-11-24","2026-12-25"]; return ["Mon","Tue","Wed","Thu","Fri"].includes(v.weekday) && !holidays.includes(date) && m>=555 && m<930; }
export async function onRequestGet({ request, env }) {
  if(!nseSessionOpen()) return reply({error:"NSE market is closed. Upstox API request blocked to preserve quota.",code:"MARKET_CLOSED"},403);
  const q = new URL(request.url).searchParams;
  const key = q.get("instrument_key") || "";
  const unit = q.get("unit") || "minutes";
  const interval = q.get("interval") || "15";
  const to = q.get("to_date") || new Date().toISOString().slice(0,10);
  const from = q.get("from_date") || "";
  if (!/^NSE_(EQ|INDEX)\|[A-Za-z0-9 ._-]{1,80}$/.test(key) || !allowed.has(unit + ":" + interval) || !validDate(to) || (from && !validDate(from))) {
    return reply({ error: "Invalid instrument key, interval, or date. Supported units/intervals are documented in this endpoint." }, 400);
  }
  if (from && from > to) return reply({ error: "from_date must not be later than to_date." }, 400);
  const endpoint = new URL("https://api.upstox.com/v3/historical-candle/" + encodeURIComponent(key) + "/" + unit + "/" + interval + "/" + to + (from ? "/" + from : ""));
  try {
    const response = await fetch(endpoint, { headers: { Accept: "application/json", Authorization: `Bearer ${env.UPSTOX_ACCESS_TOKEN}` } });
    const body = await response.text();
    return new Response(body, { status: response.status, headers: JSON_HEADERS });
  } catch {
    return reply({ error: "Unable to reach Upstox historical-candle service." }, 502);
  }
}

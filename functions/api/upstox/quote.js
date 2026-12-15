const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" };
function reply(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS }); }
function nseSessionOpen(now=new Date()) { const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(now); const v=Object.fromEntries(parts.map(x=>[x.type,x.value])); const m=Number(v.hour)*60+Number(v.minute); const date=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(now); const holidays=["2026-01-15","2026-01-26","2026-03-03","2026-03-26","2026-03-31","2026-04-03","2026-04-14","2026-05-01","2026-05-28","2026-06-26","2026-09-14","2026-10-02","2026-10-20","2026-11-10","2026-11-24","2026-12-25"]; return ["Mon","Tue","Wed","Thu","Fri"].includes(v.weekday) && !holidays.includes(date) && m>=555 && m<930; }
export async function onRequestGet({ request, env }) {
  if(!nseSessionOpen()) return reply({error:"NSE market is closed. Upstox API request blocked to preserve quota.",code:"MARKET_CLOSED"},403);
  const url = new URL(request.url);
  const raw = url.searchParams.get("instrument_key") || "";
  const keys = raw.split(",").map(x => x.trim()).filter(Boolean);
  if (!keys.length || keys.length > 500 || keys.some(k => !/^NSE_(EQ|INDEX)\|[A-Za-z0-9 ._-]{1,80}$/.test(k))) {
    return reply({ error: "Provide 1–500 valid NSE_EQ or NSE_INDEX instrument keys." }, 400);
  }
  const endpoint = new URL("https://api.upstox.com/v3/market-quote/quotes");
  endpoint.searchParams.set("instrument_key", keys.join(","));
  try {
    const response = await fetch(endpoint, { headers: { Accept: "application/json", Authorization: `Bearer ${env.UPSTOX_ACCESS_TOKEN}` } });
    const body = await response.text();
    return new Response(body, { status: response.status, headers: JSON_HEADERS });
  } catch {
    return reply({ error: "Unable to reach Upstox quote service." }, 502);
  }
}

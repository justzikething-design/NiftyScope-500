const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" };
function reply(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS }); }
export async function onRequestGet({ request, env }) {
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

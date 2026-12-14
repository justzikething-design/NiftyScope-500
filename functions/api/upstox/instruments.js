const HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" };
function reply(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: HEADERS }); }
export async function onRequestGet({ request, env }) {
  const q = new URL(request.url).searchParams.get("q")?.trim() || "";
  if (q.length < 2 || q.length > 50 || !/^[A-Za-z0-9 .&_-]+$/.test(q)) {
    return reply({ error: "Search with 2–50 letters or digits." }, 400);
  }
  const endpoint = new URL("https://api.upstox.com/v2/instruments/search");
  endpoint.searchParams.set("query", q);
  endpoint.searchParams.set("exchanges", "NSE");
  endpoint.searchParams.set("segments", "EQ");
  endpoint.searchParams.set("page_number", "1");
  endpoint.searchParams.set("records", "30");
  try {
    const response = await fetch(endpoint, { headers: { Accept: "application/json", Authorization: `Bearer ${env.UPSTOX_ACCESS_TOKEN}` } });
    const body = await response.text();
    return new Response(body, { status: response.status, headers: HEADERS });
  } catch {
    return reply({ error: "Unable to reach Upstox instrument search." }, 502);
  }
}

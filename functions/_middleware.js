function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" }
  });
}

// No Cloudflare Access login is required for this personal dashboard.
// The Upstox credential remains server-side in the UPSTOX_ACCESS_TOKEN secret.
export async function onRequest(context) {
  const { request, env, next } = context;
  if (!new URL(request.url).pathname.startsWith("/api/upstox/")) return next();
  if (!env.UPSTOX_ACCESS_TOKEN) {
    return json({ error: "Upstox token is not configured in Cloudflare Pages secrets." }, 503);
  }
  return next();
}

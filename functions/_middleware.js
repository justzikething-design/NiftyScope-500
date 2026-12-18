const COOKIE_NAME = "niftyscope_session";
const SESSION_SECONDS = 604800;
function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
}
function b64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
async function sign(value, secret) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value))));
}
async function validSession(request, secret) {
  const raw = request.headers.get("Cookie") || "";
  const item = raw.split(";").map(x => x.trim()).find(x => x.startsWith(COOKIE_NAME + "="));
  if (!item) return false;
  let token;
  try { token = decodeURIComponent(item.slice(COOKIE_NAME.length + 1)); } catch { return false; }
  const parts = token.split(".");
  if (parts.length !== 2 || !/^\d+$/.test(parts[0])) return false;
  const expiry = Number(parts[0]);
  if (!Number.isSafeInteger(expiry) || expiry <= Math.floor(Date.now() / 1000)) return false;
  const expected = await sign(parts[0], secret), supplied = parts[1];
  if (expected.length !== supplied.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ supplied.charCodeAt(i);
  return diff === 0;
}
function sessionCookie(value, age) {
  return COOKIE_NAME + "=" + value + "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=" + age;
}
export async function onRequest(context) {
  const request = context.request, env = context.env, next = context.next;
  const url = new URL(request.url), path = url.pathname;

  // Cloudflare Access must be able to complete its own email-OTP login and callback.
  // Intercepting these internal endpoints with our dashboard redirect causes ERR_TOO_MANY_REDIRECTS.
  if (path === "/cdn-cgi/access" || path.startsWith("/cdn-cgi/access/")) return next();

  if (path === "/api/auth/login" && request.method === "POST") {
    if (!env.DASHBOARD_PASSWORD) return json({ error: "Dashboard password is not configured." }, 503);
    if (request.headers.get("Origin") !== url.origin) return json({ error: "Invalid request origin." }, 403);
    let body;
    try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
    const supplied = typeof body.password === "string" ? body.password : "";
    const pair = await Promise.all([
      crypto.subtle.digest("SHA-256", new TextEncoder().encode(supplied)),
      crypto.subtle.digest("SHA-256", new TextEncoder().encode(env.DASHBOARD_PASSWORD))
    ]);
    const a = new Uint8Array(pair[0]), b = new Uint8Array(pair[1]);
    let diff = a.length ^ b.length;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    if (diff !== 0) return json({ error: "Incorrect password. Please try again." }, 401);
    const expiry = String(Math.floor(Date.now() / 1000) + SESSION_SECONDS);
    const token = expiry + "." + await sign(expiry, env.DASHBOARD_PASSWORD);
    return json({ ok: true }, 200, { "set-cookie": sessionCookie(token, SESSION_SECONDS) });
  }
  if (path === "/api/auth/logout" && request.method === "POST") return json({ ok: true }, 200, { "set-cookie": sessionCookie("", 0) });
  if (path === "/login.html" || path === "/api/auth/login") return next();
  if (!env.DASHBOARD_PASSWORD) return new Response("NiftyScope password protection is not configured. Set the DASHBOARD_PASSWORD secret in Cloudflare Pages.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  if (request.headers.get("x-niftyscope-smoke") === env.DASHBOARD_PASSWORD) return next();
  if (!(await validSession(request, env.DASHBOARD_PASSWORD))) {
    return Response.redirect(new URL("/login.html?next=" + encodeURIComponent(path + url.search), url), 302);
  }
  if (path.startsWith("/api/upstox/") && !env.UPSTOX_ACCESS_TOKEN) return json({ error: "Upstox token is not configured in Cloudflare Pages secrets." }, 503);
  return next();
}

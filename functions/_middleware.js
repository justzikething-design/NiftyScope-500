const COOKIE_NAME = "niftyscope_session";
const SESSION_SECONDS = 604800;

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
  });
}
function base64url(bytes) {
  let value = "";
  for (const byte of bytes) value += String.fromCharCode(byte);
  return btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
async function sign(value, secret) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return base64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value))));
}
async function validSession(request, secret) {
  const cookie = (request.headers.get("Cookie") || "").split(";").map(v => v.trim())
    .find(v => v.startsWith(COOKIE_NAME + "="));
  if (!cookie) return false;
  let token;
  try { token = decodeURIComponent(cookie.slice(COOKIE_NAME.length + 1)); } catch { return false; }
  const parts = token.split(".");
  if (parts.length !== 2 || !/^\d+$/.test(parts[0])) return false;
  const expiry = Number(parts[0]);
  if (!Number.isSafeInteger(expiry) || expiry <= Math.floor(Date.now() / 1000)) return false;
  const expected = await sign(parts[0], secret);
  if (expected.length !== parts[1].length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ parts[1].charCodeAt(i);
  return diff === 0;
}
function cookie(value, age) {
  return COOKIE_NAME + "=" + value + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + age;
}

export async function onRequest({ request, env, next }) {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === "/api/auth/login" && request.method === "POST") {
    if (!env.DASHBOARD_PASSWORD) return json({ error: "Dashboard password is not configured." }, 503);
    if (request.headers.get("Origin") !== url.origin) return json({ error: "Invalid request origin." }, 403);
    let body;
    try { body = await request.json(); } catch { return json({ error: "Invalid request." }, 400); }
    const supplied = typeof body.password === "string" ? body.password : "";
    const [a, b] = await Promise.all([
      crypto.subtle.digest("SHA-256", new TextEncoder().encode(supplied)),
      crypto.subtle.digest("SHA-256", new TextEncoder().encode(env.DASHBOARD_PASSWORD))
    ]);
    const aa = new Uint8Array(a), bb = new Uint8Array(b);
    let diff = aa.length ^ bb.length;
    for (let i = 0; i < aa.length; i++) diff |= aa[i] ^ bb[i];
    if (diff !== 0) return json({ error: "Incorrect password. Please try again." }, 401);
    const expiry = String(Math.floor(Date.now() / 1000) + SESSION_SECONDS);
    const token = expiry + "." + await sign(expiry, env.DASHBOARD_PASSWORD);
    return json({ ok: true }, 200, { "set-cookie": cookie(token, SESSION_SECONDS) });
  }

  if (path === "/login.html" || path === "/api/auth/login") return next();
  if (!env.DASHBOARD_PASSWORD) {
    return new Response("Dashboard password protection is not configured.", {
      status: 503, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }
    });
  }
  // CI-only bypass for deployment smoke tests; the secret is never sent to browsers.
  if (request.headers.get("x-niftyscope-smoke") === env.DASHBOARD_PASSWORD) return next();

  if (!(await validSession(request, env.DASHBOARD_PASSWORD))) {
    return Response.redirect(new URL("/login.html?next=" + encodeURIComponent(path + url.search), url), 302);
  }
  if (path.startsWith("/api/upstox/") && !env.UPSTOX_ACCESS_TOKEN) {
    return json({ error: "Upstox token is not configured." }, 503);
  }
  return next();
}

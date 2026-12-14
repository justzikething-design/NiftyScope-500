function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" }
  });
}
function decodeBase64Url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  return Uint8Array.from(atob(padded), c => c.charCodeAt(0));
}
async function verifyAccessJwt(token, env) {
  const team = String(env.CF_ACCESS_TEAM_DOMAIN || "").replace(/^https?:\/\//, "").replace(/\/$/, "");
  const audience = String(env.CF_ACCESS_AUD || "");
  if (!team || !audience) throw new Error("Cloudflare Access is not configured");
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Malformed Access JWT");
  const header = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[0])));
  const claims = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[1])));
  if (header.alg !== "RS256" || !header.kid) throw new Error("Unsupported Access JWT");
  const issuer = `https://${team}`;
  const now = Math.floor(Date.now() / 1000);
  if (claims.iss !== issuer || !Array.isArray(claims.aud) || !claims.aud.includes(audience) ||
      typeof claims.exp !== "number" || claims.exp <= now ||
      (typeof claims.nbf === "number" && claims.nbf > now)) {
    throw new Error("Access JWT claims rejected");
  }
  const jwksResponse = await fetch(`${issuer}/cdn-cgi/access/certs`, { cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!jwksResponse.ok) throw new Error("Unable to retrieve Access signing keys");
  const jwks = await jwksResponse.json();
  const jwk = (jwks.keys || []).find(key => key.kid === header.kid && key.kty === "RSA");
  if (!jwk) throw new Error("Access signing key not found");
  const publicKey = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const data = new TextEncoder().encode(parts[0] + "." + parts[1]);
  return crypto.subtle.verify("RSASSA-PKCS1-v1_5", publicKey, decodeBase64Url(parts[2]), data);
}
export async function onRequest(context) {
  const { request, env, next } = context;
  if (!new URL(request.url).pathname.startsWith("/api/upstox/")) return next();
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return json({ error: "Authentication required. Sign in through your private Cloudflare Access policy." }, 401);
  try {
    if (!await verifyAccessJwt(token, env)) return json({ error: "Access authentication failed." }, 401);
  } catch (error) {
    return json({ error: "Private API is locked: " + (error?.message || "Access verification failed") }, 503);
  }
  if (!env.UPSTOX_ACCESS_TOKEN) return json({ error: "Upstox token is not configured in Cloudflare Pages secrets." }, 503);
  return next();
}

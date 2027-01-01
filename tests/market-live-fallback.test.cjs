const fs=require("node:fs");
const assert=require("node:assert/strict");
const fallback=fs.readFileSync("market-live-fallback.js","utf8");
const stream=fs.readFileSync("live-stream.js","utf8");
assert.match(fallback,/\/api\/market\/quotes\?symbols=/,"fallback must check D1 live quotes first");
assert.match(fallback,/Date\.now\(\)-received<=freshMs/,"D1 quotes must pass a freshness check");
assert.match(fallback,/window\.NiftyScopeLive\?\.start\(symbol/,"stale or missing D1 quotes must start the secure WebSocket fallback");
assert.match(fallback,/window\.NiftyScopeLive\?\.stop\(\)/,"fresh D1 quotes must stop the fallback stream");
assert.match(fallback,/niftyscope:live-tick/,"live updates must be published to the interface");
assert.match(fallback,/provisional until stored in D1/,"WebSocket-only ticks must be identified as provisional");
assert.doesNotMatch(fallback,/UPSTOX_ACCESS_TOKEN|Bearer /,"the browser fallback must never contain the Upstox access token");
assert.match(stream,/\/api\/upstox\/authorize/,"the browser must obtain a short-lived server-authorized socket URL");
assert.match(stream,/"1D":86400000/,"daily candles must accept provisional live updates");
for(const file of ["index.html","live.html","original.html"]){
 const html=fs.readFileSync(file,"utf8");
 assert.match(html,/live-stream\.js/,`${file} must load the WebSocket client`);
 assert.match(html,/market-live-fallback\.js/,`${file} must load the D1-first fallback controller`);
}
for(const file of ["interface2.js","live.js","original.js"]){
 const js=fs.readFileSync(file,"utf8");
 assert.match(js,/niftyscope:live-tick/,`${file} must apply live ticks to the selected chart`);
 assert.match(js,/updateBars\(state\.bars,state\.tf,tick\)/,`${file} must build a provisional current candle from ticks`);
}
console.log("D1-first WebSocket fallback contract passed across all three interfaces.");

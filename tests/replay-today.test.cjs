const assert=require("node:assert/strict");
const fs=require("node:fs");
const replay=fs.readFileSync("replay.js","utf8");
const live=fs.readFileSync("live.js","utf8");
const html=fs.readFileSync("live.html","utf8");
const privateData=fs.readFileSync("private-data.js","utf8");
const candleApi=fs.readFileSync("functions/api/market/candles.js","utf8");

assert.ok(replay.includes("getMarket(requestedSymbol,requestedTf)"),"Model Lab latest data must come from the stored market API");
assert.ok(replay.includes("getHistoricalMarket(state.symbol,state.tf,date)"),"historical replay must use the database-backed historical loader");
assert.ok(replay.includes("const target=Date.parse(date+\"T\"+time+\":00+05:30\")"),"historical replay must apply the selected IST cutoff");
assert.ok(replay.includes("c.timestamp+duration<=target"),"historical replay must exclude candles that close after the selected time");
assert.ok(replay.includes("LATEST DATABASE DATA")&&replay.includes("HISTORICAL DATABASE DATA"));
assert.ok(replay.includes("DATABASE UNAVAILABLE"));
assert.ok(replay.includes("window.NiftyScopeLive?.stop()"),"any stale browser stream instance must be stopped");
assert.ok(!replay.includes("NiftyScopeLive.start"),"Model Lab must not start a browser-side Upstox WebSocket");
assert.ok(!replay.includes("UPSTOX CONNECTED")&&!replay.includes("UPSTOX UNAVAILABLE"));

assert.ok(privateData.includes('fetch("/api/market/candles?'));
assert.ok(privateData.includes('from,to:date,limit:10000'),"historical replay must request prior context through the selected date");
assert.ok(privateData.includes('"1m":30')&&privateData.includes('"5m":182')&&privateData.includes('"15m":365'));
assert.ok(!privateData.includes('"/api/upstox/candles?'));
assert.ok(!privateData.includes('"/api/upstox/quote?'));
assert.ok(live.includes('getMarket(symbol,scanTf)'),"Model Lab scanner must use the shared D1/R2 market loader");
assert.ok(!live.includes("search Upstox"));

assert.ok(candleApi.includes('market-data/v1/symbols/"+symbol+".jsonl.gz'),"the existing RELIANCE/TCS R2 archive path must remain readable");
assert.ok(candleApi.includes("fromD1")&&candleApi.includes("fromR2"));
assert.ok(candleApi.includes("Promise.allSettled"),"R2 history must remain readable when D1 is not populated or has an incompatible schema");
assert.ok(candleApi.includes("candleMode:\"d1_r2_only\""));

assert.ok(html.includes("Cloudflare D1/R2 stored candles"));
assert.ok(!html.includes('src="./live-stream.js"'),"Model Lab must not load the browser WebSocket feed");
assert.ok(!html.includes("UPSTOX · HISTORICAL REPLAY"));
assert.ok(html.includes("Refresh stored data"));

console.log("Model Lab database-only replay tests passed: D1/R2 latest candles, historical date/time cutoff, and no browser Upstox stream.");

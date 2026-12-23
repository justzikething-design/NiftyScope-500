const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const streamSource = fs.readFileSync("original-live-stream.js", "utf8");
const replaySource = fs.readFileSync("original-replay.js", "utf8");
const html = fs.readFileSync("original.html", "utf8");

assert.match(html, /src="\.\/original-live-stream\.js(?:\?[^"]*)?"/);
assert.match(html, /src="\.\/original-replay\.js(?:\?[^"]*)?"/);
assert.match(html, /src="\.\/original\.js(?:\?[^"]*)?"/);
assert.doesNotMatch(html, /src="\.\/live-stream\.js"|src="\.\/replay\.js"|src="\.\/live\.js"/);

const getMarketAt = replaySource.indexOf("window.NiftyScopePrivate.getMarket(requestedSymbol,requestedTf)");
const stopAt = replaySource.indexOf("window.NiftyScopeLive?.stop();", getMarketAt);
assert.ok(getMarketAt >= 0 && stopAt > getMarketAt, "Refresh must fetch candles before replacing the current WebSocket.");
assert.match(replaySource, /retaining existing chart and live connection/);

const sockets = [];
const context = {
  window: { NiftyScopePrivate: {
    isMarketOpen: () => true,
    getInstrument: async symbol => ({ instrument_key: "NSE_EQ|" + symbol })
  }},
  TextEncoder,
  TextDecoder,
  Uint8Array,
  DataView,
  BigInt,
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  fetch: async () => ({ ok: true, json: async () => ({ url: "wss://mock.upstox.test/feed" }) }),
  WebSocket: class {
    constructor(url) {
      this.url = url; this.readyState = 0; this.sent = []; sockets.push(this);
      setTimeout(() => { this.readyState = 1; this.onopen?.(); }, 1);
    }
    send(data) { this.sent.push(data); }
    close() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      setTimeout(() => this.onclose?.(), 1);
    }
  }
};
vm.runInNewContext(streamSource, context);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
(async () => {
  context.window.NiftyScopeLive.start("RELIANCE");
  await wait(20);
  assert.equal(sockets[0].readyState, 1, "Initial socket should open.");
  assert.equal(sockets[0].sent.length, 1, "Initial symbol should be subscribed.");
  assert.match(Buffer.from(sockets[0].sent[0]).toString("utf8"), /NSE_EQ\|RELIANCE/);

  context.window.NiftyScopeLive.stop();
  context.window.NiftyScopeLive.start("TCS");
  await wait(20);
  assert.equal(sockets[0].readyState, 3, "Previous socket should close.");
  assert.equal(sockets[1].readyState, 1, "Socket should reopen after refresh.");
  assert.equal(sockets[1].sent.length, 1, "New symbol should be subscribed after refresh.");
  assert.match(Buffer.from(sockets[1].sent[0]).toString("utf8"), /NSE_EQ\|TCS/);
  context.window.NiftyScopeLive.stop();
  console.log("Original live-stream regression test passed: connect → stop/refresh → reconnect → resubscribe.");
  console.log("Original refresh-failure guard and script isolation checks passed.");
})().catch(error => { console.error(error); process.exitCode = 1; });


// Regression: the Original chart must still resolve a stock when the optional
// NSE constituent CSV is unavailable, then load Upstox candles via instrument search.
const privateDataSource = fs.readFileSync("private-data.js", "utf8");
const storage = new Map();
const requests = [];
const mockNow = Date.now();
const mockInstrument = "NSE_EQ|INE002A01018";
const mockCandles = Array.from({ length: 60 }, (_, i) => {
  const close = 2500 + i * 0.5;
  const stamp = new Date(mockNow - (60 - i) * 60000).toISOString();
  return [stamp, close - 0.2, close + 0.5, close - 0.5, close, 1000 + i];
});
const dataContext = {
  window: {},
  localStorage: {
    getItem: key => storage.has(key) ? storage.get(key) : null,
    setItem: (key, value) => storage.set(key, value)
  },
  fetch: async url => {
    const value = String(url);
    requests.push(value);
    if (value.startsWith("/api/universe")) {
      return { ok: false, status: 502, json: async () => ({ error: "NSE constituent feed unavailable" }) };
    }
    if (value.startsWith("/api/stocks?q=RELIANCE")) {
      return { ok: true, status: 200, json: async () => ({ status: "success", data: [{
        segment: "NSE_EQ", instrument_type: "EQ", trading_symbol: "RELIANCE",
        name: "Reliance Industries", instrument_key: mockInstrument
      }] }) };
    }
    if (value.startsWith("/api/upstox/candles")) {
      return { ok: true, status: 200, json: async () => ({ status: "success", data: { candles: mockCandles } }) };
    }
    if (value.startsWith("/api/upstox/quote")) {
      return { ok: true, status: 200, json: async () => ({ status: "success", data: {
        [mockInstrument]: { last_price: 2529.5, prev_close_price: 2520, ohlc: { open: 2521, high: 2530, low: 2518, close: 2520 }, volume: 50000, timestamp: new Date(mockNow).toISOString() }
      } }) };
    }
    throw new Error("Unexpected mocked request: " + value);
  },
  setTimeout, clearTimeout, AbortController, Intl, Date, URL
};
vm.runInNewContext(privateDataSource, dataContext);
(async () => {
  const result = await dataContext.window.NiftyScopePrivate.getMarket("RELIANCE", "1m");
  assert.equal(result.symbol, "RELIANCE");
  assert.equal(result.candles.length, 60);
  assert.equal(result.quote.lastPrice, 2529.5);
  assert.ok(requests.some(x => x.startsWith("/api/universe")), "The optional NSE list should be attempted.");
  assert.ok(requests.some(x => x.startsWith("/api/stocks?q=RELIANCE")), "Instrument lookup must fall back to Upstox search.");
  console.log("Original market-data regression passed: NSE constituent feed unavailable → Upstox instrument fallback → candles and quote loaded.");
})().catch(error => { console.error(error); process.exitCode = 1; });

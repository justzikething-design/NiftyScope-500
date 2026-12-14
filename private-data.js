(() => {
  const KEY = "niftyscope_private_access_key";
  let accessKey = sessionStorage.getItem(KEY) || "";
  async function connect() {
    if (!accessKey) {
      const entered = window.prompt("Enter the private NiftyScope access key configured in your GitHub repository secrets. This is not your Upstox token.");
      if (!entered) return null;
      accessKey = entered.trim();
      sessionStorage.setItem(KEY, accessKey);
    }
    return accessKey;
  }
  async function getMarket(symbol, timeframe) {
    const key = await connect();
    if (!key) return null;
    const response = await fetch(`/api/market?symbol=${encodeURIComponent(symbol)}&tf=${encodeURIComponent(timeframe)}`, {
      headers: { Authorization: "Bearer " + key, Accept: "application/json" },
      cache: "no-store"
    });
    const body = await response.json().catch(() => ({}));
    if (response.status === 401) {
      sessionStorage.removeItem(KEY); accessKey = "";
      throw new Error("Access key rejected. Please reconnect with the correct private access key.");
    }
    if (!response.ok) throw new Error(body.error || "Private market-data request failed.");
    return body;
  }
  function hasKey() { return Boolean(accessKey); }
  function forget() { sessionStorage.removeItem(KEY); accessKey = ""; }
  window.NiftyScopePrivate = { connect, getMarket, hasKey, forget };
})();

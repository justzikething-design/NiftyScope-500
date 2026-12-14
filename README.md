# NiftyScope 500

Free, mobile-first Indian equity technical-analysis platform for the Nifty 500 universe.

## Two analysis interfaces

### NiftyScope 1 — Classic Technical Ratings
A TradingView-style technical-ratings view with:
- Overall Summary: Strong Buy / Buy / Neutral / Sell / Strong Sell
- Separate Oscillators and Moving Averages ratings
- Indicator-by-indicator values and actions
- Standard pivot levels (Classic, Fibonacci, Camarilla, Woodie; additional formulas where validated)
- Timeframes: 1m, 5m, 15m, 30m, 1h, 2h, 4h, 1D and 1W where data availability permits.

This is an independently implemented, formula-transparent approximation. It is not affiliated with TradingView and will not use TradingView proprietary code or data.

### NiftyScope 2 — Indian Market Technical Intelligence
A richer analysis interface with:
- Trend, momentum, volatility, volume and market-structure modules
- Relative strength versus Nifty 50 / relevant sector index
- Gap and opening-range analysis
- Liquidity and turnover context
- Delivery-volume context when a licensed/reliable data source provides it
- F&O open-interest and expiry context for eligible derivatives stocks when data is available
- Multi-timeframe alignment and disagreement
- Explainable signal contributors, data freshness and confidence/coverage indicators

## Market universe
- Official Nifty 500 constituents, refreshed from an authoritative source.
- NSE symbols and instrument identifiers must be validated against the provider's instrument master.
- Delisted, suspended, newly listed and corporate-action-affected securities require explicit handling.

## Data integrity requirements
- Use exchange-session-aware candle construction in Asia/Kolkata.
- Distinguish completed candles from forming candles.
- Validate OHLCV ordering, missing intervals, duplicates, stale data and abnormal gaps.
- Do not silently treat missing volume as zero.
- Record source, interval, timestamp and adjustment status.
- Corporate-action adjustment status must be surfaced; do not assume every provider series is adjusted.
- Ratings must disclose stale or incomplete input data.

## Initial technical indicators
Oscillators: RSI, Stochastic, CCI, ADX, Awesome Oscillator, Momentum, MACD, Stochastic RSI, Williams %R, Bull/Bear Power, Ultimate Oscillator.

Moving averages: SMA, EMA, VWMA, Hull MA, Ichimoku components, using documented periods including 10, 20, 30, 50, 100 and 200 where sufficient history exists.

Indian-market additions: ATR and volatility regime, relative volume, turnover, gap analysis, opening range, relative strength, pivot/support/resistance and (only with suitable data) delivery percentage and derivatives open interest.

## Rating methodology
- Every indicator has a documented formula, input requirements and Buy/Neutral/Sell rule.
- Aggregation uses transparent counts/weights; no hidden predictive claims.
- Avoid double-counting highly correlated indicators. The interface must show raw counts and category scores.
- Insufficient history or stale/incomplete candles produce "Insufficient data", not a fabricated Neutral.
- Oscillator, Moving Average and overall ratings remain separate.
- A rating is an indicator summary, not a guaranteed forecast or investment recommendation.

## Validation
1. Unit-test formulas against independently calculated reference fixtures.
2. Compare Classic ratings against a reference platform only when symbol, exchange, timeframe, candle close and indicator parameters match.
3. Test across large-cap, mid-cap, low-liquidity, volatile, trending, sideways and gap-heavy NSE stocks.
4. Backtest ratings as historical observations without look-ahead bias; report costs and survivorship limitations.
5. Track data coverage, freshness, missing candles and calculation errors.

## Deployment direction
- Separate GitHub repository and Cloudflare deployment.
- Prefer Cloudflare Pages + Workers; add KV/D1 only when the actual requirements justify persistent storage.
- Keep provider credentials in GitHub/Cloudflare secrets. Never commit API keys.
- This deployment is intended for the owner's personal use only.
- Upstox market data must remain private to the authenticated account holder; do not share the dashboard or its data with other users.
- Protect the entire site and all `/api/upstox/*` routes with a Cloudflare Access application restricted to the owner's email.
- Keep provider credentials in Cloudflare Pages secrets. Never commit API keys or expose them in browser JavaScript.
- Upstox market-data API calls are made server-side only, after Cloudflare Access JWT verification.

## Current implementation status

- NiftyScope 2 interactive frontend prototype is implemented in `index.html`, `styles.css` and `app.js`.\n\n- NiftyScope 1 Classic Technical Ratings is available at `classic.html` with its own `classic.js` calculations. Both interfaces share the same Cloudflare Pages domain and link; use the interface tabs to switch.
- Working interactions: stock search over a starter symbol list, timeframe switching, indicator-category filters, refresh/recalculation, chart rendering and responsive mobile layout.
- Implemented prototype calculations: SMA, EMA, RSI, MACD, ATR, simplified ADX, Bollinger %B, relative volume, OBV direction and classic pivot levels.
- Both prototypes currently use deterministic synthetic candles. The interface clearly labels this as DEMO MODE; no displayed price, rating or stock reading is live or suitable for trading.
- Indian-market fields that require exchange/provider datasets (Nifty 500 master, gap, turnover, relative index strength, delivery volume, F&O open interest and corporate-action status) remain visibly unavailable until connected and validated.
- GitHub Actions validates JavaScript and deploys the static frontend to Cloudflare Pages project `niftyscope-500`. Deployment requires `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets.
- Private Upstox Pages Functions are wired for NSE instrument search, full market quotes and historical candles. `private-data.js` now requests these endpoints from both interfaces and converts returned completed candles for indicator calculations.
- All `/api/upstox/*` routes fail closed unless a valid Cloudflare Access JWT is present. The website itself must also be protected by a Cloudflare Access application restricted to the owner email.
- The private API functions require Cloudflare Pages environment variables/secrets: `UPSTOX_ACCESS_TOKEN`, `CF_ACCESS_TEAM_DOMAIN` (the full `team-name.cloudflareaccess.com` hostname) and `CF_ACCESS_AUD` (the Access application's AUD tag).
- The site is not yet verified with live data: Cloudflare Access must be configured for the whole site and restricted to the owner email. Set `UPSTOX_ACCESS_TOKEN`, `CF_ACCESS_TEAM_DOMAIN`, and `CF_ACCESS_AUD` in GitHub Actions secrets (the deployment workflow syncs them to Pages), then test the connection against actual Upstox responses.
- Do not remove the synthetic-data warning until real candles, source timestamps, exchange session boundaries and formula calculations have been validated.

Never remove the demo warning or present synthetic data as real market data.

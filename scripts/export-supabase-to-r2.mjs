import { createWriteStream } from "node:fs";
import { mkdir, stat, readFile } from "node:fs/promises";
import { createGzip } from "node:zlib";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";

const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const bucket = process.env.R2_BUCKET || "niftyscope-market-data";
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
if (!supabaseUrl || !serviceKey || !accountId || !token) throw new Error("Missing Supabase or Cloudflare credentials.");
const baseHeaders = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` };
const pageSize = 1000;
const outDir = "r2-export";
await mkdir(outDir, { recursive: true });

async function exportTable(table, select, order, key, expectedCount = null) {
  const file = `${outDir}/${key}.jsonl.gz`;
  let offset = 0, total = 0;
  const gzip = createGzip({ level: 6 });
  const sink = createWriteStream(file);
  const done = pipeline(Readable.from((async function* () {
    while (true) {
      const url = new URL(`/rest/v1/${table}`, supabaseUrl);
      url.searchParams.set("select", select);
      url.searchParams.set("order", order);
      const response = await fetch(url, {
        headers: { ...baseHeaders, Range: `${offset}-${offset + pageSize - 1}`, Prefer: "count=exact" }
      });
      if (!response.ok) throw new Error(`${table} export failed at offset ${offset}: HTTP ${response.status} ${await response.text()}`);
      const rows = await response.json();
      if (!Array.isArray(rows)) throw new Error(`${table} returned a non-array response`);
      for (const row of rows) yield JSON.stringify(row) + "\n";
      total += rows.length;
      console.log(`${table}: ${total} rows`);
      if (rows.length < pageSize) break;
      offset += pageSize;
    }
  })()).pipe(gzip), sink);
  await done;
  const bytes = (await stat(file)).size;
  if (expectedCount !== null && total !== expectedCount) throw new Error(`${table} count mismatch: exported ${total}, expected ${expectedCount}`);
  return { key, file, rows: total, compressed_bytes: bytes };
}

const outputs = [];
outputs.push(await exportTable("market_instruments", "id,symbol,display_name,isin,instrument_key,exchange,segment,instrument_type,universe,is_active,last_price_paise,price_as_of,metadata,created_at,updated_at", "id.asc", "instruments", 550));
outputs.push(await exportTable("market_candles", "instrument_id,timeframe_minutes,candle_at,open_paise,high_paise,low_paise,close_paise,volume,source,inserted_at", "instrument_id.asc,candle_at.asc", "candles-all", 1926132));
const manifest = {
  dataset: "NiftyScope 500 market data",
  exported_at: new Date().toISOString(),
  source: "Supabase public.market_instruments and public.market_candles",
  bucket,
  format: "gzip-compressed JSON Lines",
  files: outputs
};
await import("node:fs/promises").then(fs => fs.writeFile(`${outDir}/manifest.json`, JSON.stringify(manifest, null, 2)));
await import("node:fs/promises").then(fs => fs.writeFile(`${outDir}/summary.txt`, JSON.stringify(manifest, null, 2)));
console.log(JSON.stringify(manifest, null, 2));

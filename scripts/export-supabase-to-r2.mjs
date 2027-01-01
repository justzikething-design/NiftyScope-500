import { createWriteStream } from "node:fs";
import { mkdir, stat, readFile } from "node:fs/promises";
import { createGzip } from "node:zlib";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const bucket = process.env.R2_BUCKET || "niftyscope-market-data";
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const accessKeyId = process.env.R2_ACCESS_KEY_ID;
const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
if (!supabaseUrl || !serviceKey || !accountId || !accessKeyId || !secretAccessKey) throw new Error("Missing Supabase or R2 S3 credentials. Configure R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY GitHub Actions secrets.");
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
outputs.push(await exportTable("market_instruments", "id,symbol,display_name,isin,instrument_key,exchange,segment,instrument_type,universe,is_active,last_price_paise,price_as_of,metadata,created_at,updated_at", "id.asc", "instruments"));
outputs.push(await exportTable("market_candles", "instrument_id,timeframe_minutes,candle_at,open_paise,high_paise,low_paise,close_paise,volume,source,inserted_at", "instrument_id.asc,candle_at.asc", "candles-all"));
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


const symbolRows=[];
for (const symbol of ["RELIANCE","TCS"]) {
  const iu=new URL("/rest/v1/market_instruments",supabaseUrl);
  iu.searchParams.set("select","id,symbol");iu.searchParams.set("symbol","eq."+symbol);iu.searchParams.set("limit","1");
  const ir=await fetch(iu,{headers:baseHeaders});if(!ir.ok)throw new Error("Instrument lookup failed for "+symbol+": HTTP "+ir.status);
  const instrument=(await ir.json())[0];if(!instrument)throw new Error("No Supabase instrument for "+symbol);
  const file=outDir+"/"+symbol.toLowerCase()+"-candles.jsonl.gz",gzip=createGzip({level:6}),sink=createWriteStream(file);
  let offset=0,total=0;
  const done=pipeline(Readable.from((async function*(){
    while(true){
      const u=new URL("/rest/v1/market_candles",supabaseUrl);
      u.searchParams.set("select","timeframe_minutes,candle_at,open_paise,high_paise,low_paise,close_paise,volume");
      u.searchParams.set("instrument_id","eq."+instrument.id);u.searchParams.set("order","candle_at.asc");
      const response=await fetch(u,{headers:{...baseHeaders,Range:offset+"-"+(offset+pageSize-1)}});
      if(!response.ok)throw new Error(symbol+" candle export failed at "+offset+": HTTP "+response.status);
      const rows=await response.json();for(const row of rows)yield JSON.stringify(row)+"\n";
      total+=rows.length;if(rows.length<pageSize)break;offset+=pageSize;
    }
  })()).pipe(gzip),sink);
  await done;symbolRows.push({symbol,file,rows:total,compressed_bytes:(await stat(file)).size});
  console.log(symbol+" partition ready · "+total+" candles");
}
const r2 = new S3Client({region:"auto",endpoint:`https://${accountId}.r2.cloudflarestorage.com`,credentials:{accessKeyId,secretAccessKey}});
for (const item of outputs) {
  const body = await import("node:fs").then(fs=>fs.createReadStream(item.file));
  await r2.send(new PutObjectCommand({Bucket:bucket,Key:`market-data/v1/${item.key}.jsonl.gz`,Body:body,ContentType:"application/gzip"}));
  console.log(`R2 upload verified by successful PutObject · ${item.key} · ${item.rows} rows`);
}
for(const item of symbolRows){
 const body=await import("node:fs").then(fs=>fs.createReadStream(item.file));
 await r2.send(new PutObjectCommand({Bucket:bucket,Key:"market-data/v1/symbols/"+item.symbol+".jsonl.gz",Body:body,ContentType:"application/gzip"}));
 console.log("R2 symbol partition uploaded · "+item.symbol+" · "+item.rows+" candles");
}
const manifestBody=await readFile(`${outDir}/manifest.json`);
await r2.send(new PutObjectCommand({Bucket:bucket,Key:"market-data/v1/manifest.json",Body:manifestBody,ContentType:"application/json"}));
console.log("R2 manifest uploaded · market-data/v1/manifest.json");

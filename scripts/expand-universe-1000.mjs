import fs from "node:fs";
import zlib from "node:zlib";

const BASE=(process.env.SUPABASE_URL||"https://iqsmovlrlolrdtqbgieu.supabase.co").replace(/\/$/,"");
const TOKEN=process.env.UPSTOX_ACCESS_TOKEN, KEY=process.env.SUPABASE_SERVICE_ROLE_KEY;
const MASTER_URL="https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz";
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const norm=x=>String(x||"").trim().toUpperCase();
const date=d=>d.toISOString().slice(0,10);
const shift=(s,n)=>{const d=new Date(s+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+n);return date(d)};
if(!TOKEN||!KEY)throw new Error("Missing Upstox or Supabase credentials");
const H={apikey:KEY,Authorization:"Bearer "+KEY,Accept:"application/json"};
async function get(url,headers={}){const r=await fetch(url,{headers:{Accept:"application/json,*/*","User-Agent":"Mozilla/5.0 NiftyScope/1.0",...headers}});const t=await r.text();if(!r.ok)throw new Error("HTTP "+r.status+" "+t.slice(0,500));return t?JSON.parse(t):null;}
async function supa(path,method="GET",body=null,prefer=""){const h={...H};if(body!==null)h["Content-Type"]="application/json";if(prefer)h.Prefer=prefer;const r=await fetch(BASE+"/rest/v1/"+path,{method,headers:h,body:body===null?undefined:JSON.stringify(body)});const t=await r.text();if(!r.ok)throw new Error("Supabase "+r.status+" "+t.slice(0,700));return t?JSON.parse(t):null;}
async function write(rows){for(let i=0;i<rows.length;i+=300)await supa("market_instruments?on_conflict=symbol","POST",rows.slice(i,i+300),"resolution=merge-duplicates,return=minimal");}
function parseCsv(s){const rows=[];let row=[],f="",q=false;s=s.replace(/^\uFEFF/,"");for(let i=0;i<s.length;i++){const c=s[i];if(q){if(c==='"'&&s[i+1]==='"'){f+='"';i++;}else if(c==='"')q=false;else f+=c;}else if(c==='"')q=true;else if(c===","){row.push(f.trim());f="";}else if(c==="\n"){row.push(f.trim());if(row.some(Boolean))rows.push(row);row=[];f="";}else if(c!=="\r")f+=c;}row.push(f.trim());if(row.some(Boolean))rows.push(row);const h=rows.shift()||[];return rows.map(a=>Object.fromEntries(h.map((k,i)=>[k,a[i]||""])));}
const csvUrl="https://nsearchives.nseindia.com/content/indices/ind_nifty500list.csv";
const [csvResp,masterResp]=await Promise.all([
 fetch(csvUrl,{headers:{"User-Agent":"Mozilla/5.0","Accept":"text/csv,*/*"}}),
 fetch(MASTER_URL,{headers:{"User-Agent":"Mozilla/5.0","Accept":"*/*"}})
]);
if(!csvResp.ok)throw new Error("NSE constituent CSV HTTP "+csvResp.status);
if(!masterResp.ok)throw new Error("Upstox NSE master HTTP "+masterResp.status);
const csv=parseCsv(await csvResp.text()),mb=Buffer.from(await masterResp.arrayBuffer());
const masterRaw=mb[0]===31&&mb[1]===139?zlib.gunzipSync(mb):mb;
const parsed=JSON.parse(masterRaw.toString("utf8")),master=Array.isArray(parsed)?parsed:(parsed.data||parsed.instruments||[]);
const eq=[...new Map(master.filter(x=>x.segment==="NSE_EQ"&&x.instrument_type==="EQ"&&x.trading_symbol&&x.instrument_key).map(x=>[norm(x.trading_symbol),x])).values()];
const head=Object.keys(csv[0]||{}),sf=head.find(x=>norm(x)==="SYMBOL"),inf=head.find(x=>norm(x).includes("ISIN")),cf=head.find(x=>norm(x).includes("COMPANY"));
if(!sf)throw new Error("Official NSE constituent file has no SYMBOL column");
const core=csv.map(r=>norm(r[sf])).filter(Boolean);
const existing=await supa("market_instruments?select=symbol,universe,instrument_key&is_active=eq.true&limit=2000");
const existingSet=new Set(existing.map(x=>norm(x.symbol)));
const coreSet=new Set(core);
const candidates=eq.filter(x=>!coreSet.has(norm(x.trading_symbol))&&!existingSet.has(norm(x.trading_symbol)));
console.log("CANDIDATES "+candidates.length);
const quoteMap=new Map();
for(let i=0;i<candidates.length;i+=400){
 const batch=candidates.slice(i,i+400),keys=batch.map(x=>x.instrument_key).join(",");
 const q=await get("https://api.upstox.com/v2/market-quote/quotes?instrument_key="+encodeURIComponent(keys),{Authorization:"Bearer "+TOKEN});
 for(const [k,v] of Object.entries(q?.data||{})){
  const instrumentKey=v.instrument_token||v.instrument_key||k;
  quoteMap.set(instrumentKey,{price:Number(v.last_price),volume:Number(v.volume||0),average:Number(v.average_price||0),tradedValue:Number(v.last_price||0)*Number(v.volume||0)});
 }
 console.log("QUOTE_BATCH "+Math.floor(i/400+1)+" candidates="+batch.length+" quotes="+quoteMap.size);
 await sleep(1400);
}
const scored=candidates.map(m=>{const q=quoteMap.get(m.instrument_key)||quoteMap.get(m.trading_symbol);return {m,q};})
 .filter(x=>x.q&&Number.isFinite(x.q.price)&&x.q.price>0&&x.q.volume>0&&Number.isFinite(x.q.tradedValue))
 .sort((a,b)=>{
  const ap=a.q.price<=1000?1:0,bp=b.q.price<=1000?1:0;
  return bp-ap||b.q.tradedValue-a.q.tradedValue;
 });
if(scored.length<450)throw new Error("Only "+scored.length+" quote-verified candidates; refusing to fabricate 450 names");
const chosen=scored.slice(0,450),stamp=new Date().toISOString();
const rows=chosen.map(({m,q})=>({symbol:norm(m.trading_symbol),display_name:m.name||m.trading_symbol,isin:m.isin||null,instrument_key:m.instrument_key,exchange:"NSE",segment:"NSE_EQ",instrument_type:"EQ",universe:"SUPPLEMENTAL_450",is_active:true,last_price_paise:Math.round(q.price*100),price_as_of:stamp,metadata:{source:"Upstox NSE_EQ full-market quote snapshot; excluded Nifty500 and existing supplements; ranked by traded value with <=INR1000 preference",last_price:q.price,session_volume:q.volume,traded_value:q.tradedValue,average_price:q.average}}));
await write(rows);
const verify=await supa("market_instruments?select=symbol,universe,instrument_key&is_active=eq.true&limit=2000");
const unique=new Map(verify.map(x=>[norm(x.symbol),x]));
const groups={};for(const x of unique.values())groups[x.universe]=(groups[x.universe]||0)+1;
if(unique.size!==1000)throw new Error("Post-write universe has "+unique.size+" unique active symbols; expected 1000. Groups="+JSON.stringify(groups));
const now=new Date(),today=date(now),yesterday=shift(today,-1);
const ids=await supa("market_instruments?select=id,symbol,instrument_key&universe=eq.SUPPLEMENTAL_450&is_active=eq.true&order=symbol.asc&limit=500");
if(ids.length!==450)throw new Error("Expected 450 new supplements after write; found "+ids.length);
const plans=[
 {tf:15,unit:"minutes",interval:"15",from:shift(yesterday,-6),chunk:7},
 {tf:60,unit:"minutes",interval:"60",from:shift(yesterday,-29),chunk:30},
 {tf:1440,unit:"days",interval:"1",from:shift(yesterday,-1824),chunk:1825}
];
let req=0,total=0,errors=[];
for(let n=0;n<ids.length;n++){
 const inst=ids[n];
 for(const p of plans){
  const to=yesterday;
  try{
   const u="https://api.upstox.com/v3/historical-candle/"+encodeURIComponent(inst.instrument_key)+"/"+p.unit+"/"+p.interval+"/"+to+"/"+p.from;
   const body=await get(u,{Authorization:"Bearer "+TOKEN});
   const candles=body?.data?.candles||[];req++;
   const out=candles.map(c=>({instrument_id:inst.id,timeframe_minutes:p.tf,candle_at:c[0],open_paise:Math.round(Number(c[1])*100),high_paise:Math.round(Number(c[2])*100),low_paise:Math.round(Number(c[3])*100),close_paise:Math.round(Number(c[4])*100),volume:Number.isFinite(Number(c[5]))?Math.max(0,Math.trunc(Number(c[5]))):null,source:"UPSTOX"})).filter(x=>x.candle_at&&[x.open_paise,x.high_paise,x.low_paise,x.close_paise].every(Number.isSafeInteger));
   for(let i=0;i<out.length;i+=400)await supa("market_candles?on_conflict=instrument_id,timeframe_minutes,candle_at","POST",out.slice(i,i+400),"resolution=merge-duplicates,return=minimal");
   total+=out.length;
  }catch(e){errors.push({symbol:inst.symbol,timeframe:p.tf,error:String(e).slice(0,300)});console.log("FETCH_ERROR "+JSON.stringify(errors.at(-1)));if(errors.length>=40)throw new Error("Aborting after 40 candle fetch errors");}
  await sleep(1250);
 }
 if((n+1)%10===0)console.log("FETCH_PROGRESS "+JSON.stringify({stocks:n+1,total:450,candleRows:total,requests:req,errors:errors.length}));
}
fs.mkdirSync("out",{recursive:true});
const audit={completed_at:new Date().toISOString(),universe_total:unique.size,groups,added:rows.length,added_symbols:rows.map(x=>x.symbol),under_1000:rows.filter(x=>x.last_price_paise<=100000).length,fetch:{stocks:ids.length,requests:req,candle_rows:total,errors}};
fs.writeFileSync("out/universe-1000-audit.json",JSON.stringify(audit,null,2));
console.log("UNIVERSE_1000_SUMMARY "+JSON.stringify({universe_total:unique.size,groups,added:rows.length,under_1000:audit.under_1000,fetch:audit.fetch}));
if(errors.length)process.exitCode=2;

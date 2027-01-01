import { gzipSync } from "node:zlib";
import { writeFileSync } from "node:fs";
const BASE=(process.env.SUPABASE_URL||"https://iqsmovlrlolrdtqbgieu.supabase.co").replace(/\/$/,"");
const KEY=process.env.SUPABASE_SERVICE_ROLE_KEY, TOKEN=process.env.UPSTOX_ACCESS_TOKEN;
if(!KEY||!TOKEN)throw new Error("Missing Supabase/Upstox secrets");
const H={apikey:KEY,Authorization:"Bearer "+KEY,Accept:"application/json"};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const iso=d=>d.toISOString().slice(0,10);
const shift=(s,n)=>{const d=new Date(s+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+n);return iso(d)};
const today=iso(new Date()), yesterday=shift(today,-1);
async function supa(path,method="GET",body=null,prefer=""){
 const h={...H};if(body)h["Content-Type"]="application/json";if(prefer)h.Prefer=prefer;
 const r=await fetch(BASE+"/rest/v1/"+path,{method,headers:h,body:body?JSON.stringify(body):undefined});
 const t=await r.text();if(!r.ok)throw new Error("Supabase "+r.status+" "+t.slice(0,500));return t?JSON.parse(t):null;
}
async function upstox(key,unit,interval,from,to){
 const u="https://api.upstox.com/v3/historical-candle/"+encodeURIComponent(key)+"/"+unit+"/"+interval+"/"+to+"/"+from;
 const r=await fetch(u,{headers:{Authorization:"Bearer "+TOKEN,Accept:"application/json"}});
 const t=await r.text();if(!r.ok)throw new Error("Upstox "+r.status+" "+unit+"/"+interval+" "+from+".."+to+" "+t.slice(0,350));
 return JSON.parse(t)?.data?.candles||[];
}
const symbols=["RELIANCE","TCS"];
const instruments=await supa("market_instruments?select=id,symbol,instrument_key&symbol=in.("+symbols.join(",")+")&is_active=eq.true");
if(instruments.length!==2)throw new Error("Expected exactly two mapped pilot instruments; found "+instruments.map(x=>x.symbol).join(","));
const plans=[
 {tf:1,unit:"minutes",interval:1,days:30,chunk:28},
 {tf:5,unit:"minutes",interval:5,days:180,chunk:28},
 {tf:15,unit:"minutes",interval:15,days:365,chunk:28},
 {tf:30,unit:"minutes",interval:30,days:730,chunk:85},
 {tf:60,unit:"hours",interval:1,days:1095,chunk:85},
 {tf:240,unit:"hours",interval:4,days:1095,chunk:85},
 {tf:1440,unit:"days",interval:1,days:3650,chunk:3500}
];
let total=0,requests=0;const audit=[];
for(const inst of instruments){
 for(const p of plans){
  const fromAll=shift(yesterday,-p.days+1);let cursor=fromAll,got=0,req=0;
  while(cursor<=yesterday){
   const end=shift(cursor,Math.min(p.chunk-1,99999));
   const to=end<yesterday?end:yesterday;
   const candles=await upstox(inst.instrument_key,p.unit,p.interval,cursor,to);requests++;req++;
   const rows=candles.map(c=>({instrument_id:inst.id,timeframe_minutes:p.tf,candle_at:c[0],open_paise:Math.round(Number(c[1])*100),high_paise:Math.round(Number(c[2])*100),low_paise:Math.round(Number(c[3])*100),close_paise:Math.round(Number(c[4])*100),volume:Number.isFinite(Number(c[5]))?Math.max(0,Math.trunc(Number(c[5]))):null,source:"UPSTOX"}))
    .filter(x=>x.candle_at&&[x.open_paise,x.high_paise,x.low_paise,x.close_paise].every(Number.isSafeInteger));
   for(let i=0;i<rows.length;i+=400){
    const batch=rows.slice(i,i+400),url="market_candles?on_conflict=instrument_id,timeframe_minutes,candle_at";
    await supa(url,"POST",batch,"resolution=merge-duplicates,return=minimal");
   }
   got+=rows.length;total+=rows.length;cursor=shift(to,1);await sleep(1250);
  }
  audit.push({symbol:inst.symbol,timeframe_minutes:p.tf,rows:got,requests:req,from:fromAll,to:yesterday});
  console.log("DEMO_PROGRESS "+JSON.stringify(audit[audit.length-1]));
 }
}
// Export the exact two-stock rows stored in Supabase and measure real JSONL/gzip bytes.
const ids=instruments.map(x=>x.id);
const select="instrument_id,timeframe_minutes,candle_at,open_paise,high_paise,low_paise,close_paise,volume,source";
let offset=0,exported=[];
while(true){
 const path="market_candles?select="+select+"&instrument_id=in.("+ids.join(",")+")&order=instrument_id.asc,timeframe_minutes.asc,candle_at.asc&limit=1000&offset="+offset;
 const page=await supa(path);
 exported.push(...page);
 if(page.length<1000)break;
 offset+=page.length;
}
const jsonl=exported.map(row=>JSON.stringify(row)).join("\n")+"\n";
const raw=Buffer.from(jsonl,"utf8"),gz=gzipSync(raw,{level:9});
writeFileSync("two-stock-upstox.jsonl.gz",gz);
writeFileSync("two-stock-upstox-export.jsonl",raw);
const compression={exported_rows:exported.length,jsonl_bytes:raw.length,gzip_bytes:gz.length,compression_ratio:raw.length?Number((gz.length/raw.length).toFixed(4)):null};
const summary={status:"success",symbols,instruments:2,requests,candles_upserted:total,plans:audit,compression,completed_at:new Date().toISOString()};
console.log("DEMO_SUMMARY "+JSON.stringify(summary));

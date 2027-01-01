import {mkdir,writeFile} from "node:fs/promises";
const BASE=(process.env.SUPABASE_URL||"https://iqsmovlrlolrdtqbgieu.supabase.co").replace(/\/$/,"");
const KEY=process.env.SUPABASE_SERVICE_ROLE_KEY, TOKEN=process.env.UPSTOX_ACCESS_TOKEN;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const isoDay=d=>d.toISOString().slice(0,10);
const shift=(s,n)=>{const d=new Date(s+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+n);return isoDay(d)};
const today=isoDay(new Date()),yesterday=shift(today,-1);
const headers={apikey:KEY,Authorization:"Bearer "+KEY,Accept:"application/json"};
async function supa(path,method="GET",body=null,prefer=""){const h={...headers};if(body!==null)h["Content-Type"]="application/json";if(prefer)h.Prefer=prefer;const r=await fetch(BASE+"/rest/v1/"+path,{method,headers:h,body:body===null?undefined:JSON.stringify(body)});const t=await r.text();if(!r.ok)throw new Error("Supabase "+r.status+" "+t.slice(0,500));return t?JSON.parse(t):null}
async function upstox(url){const r=await fetch(url,{headers:{Authorization:"Bearer "+TOKEN,Accept:"application/json"}});const t=await r.text();if(!r.ok)throw new Error("Upstox "+r.status+" "+t.slice(0,300));return t?JSON.parse(t):null}
function chunks(from,to,maxDays){const a=[];let cur=from;while(cur<=to){const end=shift(cur,maxDays-1)<to?shift(cur,maxDays-1):to;a.push([cur,end]);cur=shift(end,1)}return a}
const plans=[
 {tf:1,unit:"minutes",interval:"1",from:shift(yesterday,-29),days:30},
 {tf:5,unit:"minutes",interval:"5",from:shift(yesterday,-182),days:30},
 {tf:15,unit:"minutes",interval:"15",from:shift(yesterday,-364),days:30},
 {tf:30,unit:"minutes",interval:"30",from:shift(yesterday,-729),days:30},
 {tf:60,unit:"minutes",interval:"60",from:shift(yesterday,-1094),days:30},
 {tf:240,unit:"minutes",interval:"240",from:shift(yesterday,-1094),days:30},
 {tf:1440,unit:"days",interval:"1",from:shift(yesterday,-3650),days:365}
];
if(!TOKEN||!KEY)throw new Error("UPSTOX_ACCESS_TOKEN and SUPABASE_SERVICE_ROLE_KEY are required.");
await mkdir("out",{recursive:true});
const allInstruments=await supa("market_instruments?select=id,symbol,instrument_key,universe&is_active=eq.true&order=symbol.asc&limit=1200");
if(allInstruments.length!==1000)throw new Error("Expected 1,000 active instruments; found "+allInstruments.length);
const shardCount=Number(process.env.SHARD_COUNT||1),shardIndex=Number(process.env.SHARD_INDEX||0);
if(!Number.isInteger(shardCount)||shardCount<1||!Number.isInteger(shardIndex)||shardIndex<0||shardIndex>=shardCount)throw new Error("Invalid shard configuration.");
const instruments=allInstruments.filter((_,i)=>i%shardCount===shardIndex);
const audit={started_at:new Date().toISOString(),universe_instruments:1000,shard_index:shardIndex,shard_count:shardCount,instruments:instruments.length,plans:plans.map(p=>({tf:p.tf,from:p.from,to:yesterday})),rows:0,requests:0,errors:[],by_tf:{}};
let done=0;
for(const inst of instruments){
 if(!inst.instrument_key) {audit.errors.push({symbol:inst.symbol,error:"Missing Upstox instrument_key"});continue}
 for(const p of plans){
  for(const [from,to] of chunks(p.from,yesterday,p.days)){
   try{
    const url="https://api.upstox.com/v3/historical-candle/"+encodeURIComponent(inst.instrument_key)+"/"+p.unit+"/"+p.interval+"/"+to+"/"+from;
    const data=await upstox(url);audit.requests++;
    const candles=data?.data?.candles||[];
    const rows=candles.map(c=>({instrument_id:inst.id,timeframe_minutes:p.tf,candle_at:c[0],open_paise:Math.round(Number(c[1])*100),high_paise:Math.round(Number(c[2])*100),low_paise:Math.round(Number(c[3])*100),close_paise:Math.round(Number(c[4])*100),volume:Number.isFinite(Number(c[5]))?Math.max(0,Math.trunc(Number(c[5]))):null,source:"UPSTOX"})).filter(c=>c.candle_at&&[c.open_paise,c.high_paise,c.low_paise,c.close_paise].every(Number.isSafeInteger));
    for(let i=0;i<rows.length;i+=350)await supa("market_candles?on_conflict=instrument_id,timeframe_minutes,candle_at","POST",rows.slice(i,i+350),"resolution=merge-duplicates,return=minimal");
    audit.rows+=rows.length;audit.by_tf[p.tf]=(audit.by_tf[p.tf]||0)+rows.length;
   }catch(e){audit.errors.push({symbol:inst.symbol,tf:p.tf,from,to,error:String(e).slice(0,240)});console.log("CANDLE_ERROR "+JSON.stringify(audit.errors.at(-1)));if(audit.errors.length>=100)throw new Error("Stopping after 100 failed requests to avoid uncontrolled retries.")}
   await sleep(1150);
  }
 }
 done++;if(done%10===0){console.log("BACKFILL_PROGRESS "+JSON.stringify({stocks:done,total:1000,rows:audit.rows,requests:audit.requests,errors:audit.errors.length}));await writeFile("out/market-data-progress.json",JSON.stringify({...audit,progress:done},null,2))}
}
audit.finished_at=new Date().toISOString();await writeFile("out/market-data-backfill-audit.json",JSON.stringify(audit,null,2));
console.log("BACKFILL_RESULT "+JSON.stringify({universe_instruments:1000,shard_instruments:instruments.length,shard_index:shardIndex,rows:audit.rows,requests:audit.requests,by_tf:audit.by_tf,errors:audit.errors.length}));
if(audit.errors.length)process.exitCode=2;

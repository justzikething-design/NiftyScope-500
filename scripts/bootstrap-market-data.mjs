import fs from "node:fs";
import zlib from "node:zlib";

const NSE_CSV="https://nsearchives.nseindia.com/content/indices/ind_nifty500list.csv";
const MASTER_URL="https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz";
const SUPABLUE_URL=(process.env.SUPABASE_URL||"https://iqsmovlrlolrdtqbgieu.supabase.co").replace(/\/$/,"");
const TOKEN=process.env.UPSTOX_ACCESS_TOKEN;
const DBKEY=process.env.SUPABASE_SERVICE_ROLE_KEY;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function get(url,headers={}){const r=await fetch(url,{headers:{Accept:"application/json,*/*","User-Agent":"Mozilla/5.0 NiftyScope/1.0",...headers}});const t=await r.text();let b;try{b=JSON.parse(t)}catch{b=t}if(!r.ok)throw new Error("HTTP "+r.status+" "+url+" "+JSON.stringify(b).slice(0,500));return b;}
function parseCsv(s){const rows=[];let row=[],field="",quoted=false;s=s.replace(/^\uFEFF/,"");for(let i=0;i<s.length;i++){const c=s[i];if(quoted){if(c==='"'&&s[i+1]==='"'){field+='"';i++;}else if(c==='"')quoted=false;else field+=c;}else if(c==='"')quoted=true;else if(c===","){row.push(field.trim());field="";}else if(c==="\n"){row.push(field.trim());if(row.some(Boolean))rows.push(row);row=[];field="";}else if(c!=="\r")field+=c;}row.push(field.trim());if(row.some(Boolean))rows.push(row);const h=rows.shift();return rows.map(a=>Object.fromEntries(h.map((k,i)=>[k,a[i]||""])));}
const norm=x=>String(x||"").trim().toUpperCase();
function date(d){return d.toISOString().slice(0,10);}
function shiftDays(s,n){const d=new Date(s+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+n);return date(d);}
async function upstox(url){return get(url,{Authorization:"Bearer "+TOKEN});}
async function supa(path,method="GET",body=null,prefer=""){const h={apikey:DBKEY,Authorization:"Bearer "+DBKEY,Accept:"application/json"};if(body!==null)h["Content-Type"]="application/json";if(prefer)h.Prefer=prefer;const r=await fetch(SUPLUE(path),{method,headers:h,body:body===null?undefined:JSON.stringify(body)});const t=await r.text();if(!r.ok)throw new Error("Supabase "+r.status+": "+t.slice(0,800));return t?JSON.parse(t):null;}
function SUPLUE(path){return SUPABLUE_URL+"/rest/v1/"+path;}
async function writeRows(table,rows,conflict){for(let i=0;i<rows.length;i+=400){const q=table+"?on_conflict="+encodeURIComponent(conflict);await supa(q,"POST",rows.slice(i,i+400),"resolution=merge-duplicates,return=minimal");}}
async function main(){
 if(!TOKEN||!DBKEY)throw new Error("Missing UPSTOX_ACCESS_TOKEN or SUPABASE_SERVICE_ROLE_KEY GitHub secret.");
 const [csvBytes,masterRaw]=await Promise.all([
   fetch(NSE_CSV,{headers:{"User-Agent":"Mozilla/5.0","Accept":"text/csv,*/*"}}).then(async r=>{if(!r.ok)throw new Error("NSE CSV HTTP "+r.status);return Buffer.from(await r.arrayBuffer());}),
   fetch(MASTER_URL,{headers:{"User-Agent":"Mozilla/5.0","Accept":"*/*"}}).then(async r=>{if(!r.ok)throw new Error("Upstox master HTTP "+r.status);return Buffer.from(await r.arrayBuffer());})
 ]);
 const masterBytes=masterRaw[0]===31&&masterRaw[1]===139?zlib.gunzipSync(masterRaw):masterRaw;
 const raw=JSON.parse(masterBytes.toString("utf8"));const master=Array.isArray(raw)?raw:(raw.data||raw.instruments||[]);
 const cash=master.filter(x=>x.segment==="NSE_EQ"&&x.trading_symbol&&x.instrument_key);
 const bySymbol=new Map();
 for(const x of cash){const s=norm(x.trading_symbol),old=bySymbol.get(s);if(!old||(x.instrument_type==="EQ"&&old.instrument_type!=="EQ"))bySymbol.set(s,x);}
 const eq=[...bySymbol.values()].filter(x=>x.instrument_type==="EQ");
 const nseRows=parseCsv(csvBytes.toString("utf8"));const headers=Object.keys(nseRows[0]||{});
 const sf=headers.find(k=>norm(k)==="SYMBOL"),ifield=headers.find(k=>norm(k).includes("ISIN")),cf=headers.find(k=>norm(k).includes("COMPANY"));
 if(!sf)throw new Error("Official NSE constituent CSV has no SYMBOL column.");
 const core=nseRows.map(r=>{const symbol=norm(r[sf]),m=bySymbol.get(symbol);return {symbol,display_name:cf?r[cf]:m?.name||symbol,isin:(ifield?r[ifield]:"")||m?.isin||null,instrument_key:m?.instrument_key||null,exchange:"NSE",segment:"NSE_EQ",instrument_type:m?.instrument_type||"UNKNOWN",universe:"NIFTY500",is_active:true,metadata:{source:"NSE official Nifty 500 constituents"}};}).filter(x=>x.symbol);
 const missing=core.filter(x=>!x.instrument_key);if(core.length!==500||missing.length)throw new Error("Nifty 500 resolution failed: rows="+core.length+" missing="+missing.map(x=>x.symbol).join(","));
 const coreSet=new Set(core.map(x=>x.symbol));
 const quoteCandidates=eq.filter(x=>!coreSet.has(norm(x.trading_symbol)));
 const quoteByKey=new Map();
 for(let i=0;i<quoteCandidates.length;i+=500){
   const batch=quoteCandidates.slice(i,i+500);
   const keys=batch.map(x=>x.instrument_key).join(",");
   try{
     const q=await upstox("https://api.upstox.com/v2/market-quote/quotes?instrument_key="+encodeURIComponent(keys));
     for(const v of Object.values(q?.data||{})){
       const key=v.instrument_token||v.instrument_key;
       if(key)quoteByKey.set(key,{last_price:Number(v.last_price),volume:Number(v.volume||0),average_price:Number(v.average_price||0)});
     }
   }catch(e){console.log("SUPPLEMENT_QUOTE_BATCH_WARNING "+i+" "+String(e).slice(0,250));}
   await sleep(1200);
 }
 const supplements=quoteCandidates.map(m=>({m,q:quoteByKey.get(m.instrument_key)}))
   .filter(x=>x.q&&Number.isFinite(x.q.last_price)&&x.q.last_price>0&&x.q.last_price<=1000&&x.q.volume>0)
   .sort((a,b)=>b.q.volume-a.q.volume)
   .slice(0,50)
   .map(({m,q})=>({symbol:norm(m.trading_symbol),display_name:m.name||m.trading_symbol,isin:m.isin||null,instrument_key:m.instrument_key,exchange:"NSE",segment:"NSE_EQ",instrument_type:m.instrument_type||"EQ",universe:"SUPPLEMENTAL",is_active:true,last_price_paise:Math.round(q.last_price*100),price_as_of:new Date().toISOString(),metadata:{source:"Upstox full-market-quote snapshot; outside Nifty 500; price <= INR 1000; ranked by session volume",session_volume:q.volume,average_price:q.average_price}}));
 const chosen=supplements;
 if(chosen.length<50)throw new Error("Only "+chosen.length+" verified supplemental NSE equities at or below INR 1000 with quote volume were found; not fabricating missing symbols.");
 const instruments=[...core,...chosen];
 const dbRows=instruments.map(x=>({...x,last_price_paise:x.last_price_paise??null,price_as_of:x.price_as_of??null}));
 const saved=await supa("market_instruments?on_conflict=symbol&select=id,symbol,instrument_key,universe","POST",dbRows,"resolution=merge-duplicates,return=representation");
 const idMap=new Map(saved.map(x=>[x.symbol,x.id]));if(idMap.size!==550)throw new Error("Supabase instrument upsert returned "+idMap.size+" rows; expected 550.");
 fs.mkdirSync("out",{recursive:true});fs.writeFileSync("out/universe-audit.json",JSON.stringify({generated_at:new Date().toISOString(),nifty500:core.length,supplemental:chosen.length,supplemental_symbols:chosen.map(x=>x.symbol),total:instruments.length},null,2));
 const now=new Date(),today=date(now),dailyFrom=shiftDays(today,-1825),hourFrom=shiftDays(today,-30),m15From=shiftDays(today,-7);
 const jobs=[{tf:1440,unit:"days",interval:"1",from:dailyFrom,to:shiftDays(today,-1),chunk:3650},{tf:60,unit:"minutes",interval:"60",from:hourFrom,to:shiftDays(today,-1),chunk:30},{tf:15,unit:"minutes",interval:"15",from:m15From,to:shiftDays(today,-1),chunk:30}];
 let reqCount=0,totalCandles=0,errors=[];
 for(let ix=0;ix<instruments.length;ix++){
   const inst=instruments[ix],instrumentId=idMap.get(inst.symbol);
   for(const job of jobs){
     let cursor=job.from;while(cursor<=job.to){
       const end=job.chunk>1000?job.to:(shiftDays(cursor,job.chunk-1)<job.to?shiftDays(cursor,job.chunk-1):job.to);
       const url="https://api.upstox.com/v3/historical-candle/"+encodeURIComponent(inst.instrument_key)+"/"+job.unit+"/"+job.interval+"/"+end+"/"+cursor;
       try{
         const body=await upstox(url);reqCount++;
         const candles=body?.data?.candles||[];
         const rows=candles.map(c=>({instrument_id:instrumentId,timeframe_minutes:job.tf,candle_at:c[0],open_paise:Math.round(Number(c[1])*100),high_paise:Math.round(Number(c[2])*100),low_paise:Math.round(Number(c[3])*100),close_paise:Math.round(Number(c[4])*100),volume:Number.isFinite(Number(c[5]))?Math.max(0,Math.trunc(Number(c[5]))):null,source:"UPSTOX"})).filter(c=>[c.open_paise,c.high_paise,c.low_paise,c.close_paise].every(Number.isSafeInteger)&&c.candle_at);
         if(rows.length)await writeRows("market_candles",rows,"instrument_id,timeframe_minutes,candle_at");
         totalCandles+=rows.length;
       }catch(e){errors.push({symbol:inst.symbol,timeframe:job.tf,from:cursor,to:end,error:String(e).slice(0,300)});if(errors.length>30)throw new Error("Too many Upstox/DB errors. Last: "+String(e));}
       cursor=shiftDays(end,1);
       await sleep(1150);
     }
   }
   if((ix+1)%10===0)console.log("PROGRESS "+(ix+1)+"/"+instruments.length+" instruments; candles upserted="+totalCandles+"; Upstox calls="+reqCount+"; errors="+errors.length);
 }
 fs.writeFileSync("out/ingestion-audit.json",JSON.stringify({completed_at:new Date().toISOString(),instruments:instruments.length,core:core.length,supplemental:chosen.length,requests:reqCount,candles_upserted:totalCandles,errors},null,2));
 console.log(JSON.stringify({status:errors.length?"completed_with_errors":"success",instruments:instruments.length,core:core.length,supplemental:chosen.length,requests:reqCount,candles_upserted:totalCandles,errors:errors.length},null,2));
 if(errors.length)process.exitCode=2;
}
main().catch(e=>{console.error(e);process.exitCode=1;});

// Trigger verified bootstrap after correcting the Supabase URL helper.

// Database writer privileges verified; retry bootstrap.

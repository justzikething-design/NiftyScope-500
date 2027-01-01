const H={"content-type":"application/json; charset=utf-8","cache-control":"private, no-store"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:H});
const TF={"1m":1,"5m":5,"15m":15,"30m":30,"1h":60,"2h":120,"4h":240,"1D":1440,"1W":10080};
function validSymbol(s){return /^[A-Z0-9._-]{1,30}$/.test(s);}
function validate(rows){
 const out=rows.map(x=>({time:x.candle_at||x.time,timestamp:Date.parse(x.candle_at||x.time),
 open:Number(x.open_paise!=null?x.open_paise/100:x.open),high:Number(x.high_paise!=null?x.high_paise/100:x.high),
 low:Number(x.low_paise!=null?x.low_paise/100:x.low),close:Number(x.close_paise!=null?x.close_paise/100:x.close),
 volume:x.volume==null?null:Number(x.volume)})).filter(x=>Number.isFinite(x.timestamp)&&[x.open,x.high,x.low,x.close].every(Number.isFinite));
 out.sort((a,b)=>a.timestamp-b.timestamp);
 for(let i=0;i<out.length;i++){const c=out[i];if(c.low>Math.min(c.open,c.close)||c.high<Math.max(c.open,c.close)||c.high<c.low||(i&&c.timestamp<=out[i-1].timestamp))throw new Error("Stored candle validation failed: invalid OHLC or duplicate timestamp.");}
 return out;
}
async function fromD1(env,symbol,tf,from,to,limit){
 if(!env.NIFTYSCOPE_DB)return [];
 const clauses=["symbol = ?","timeframe_minutes = ?"],args=[symbol,tf];
 if(from){clauses.push("candle_at >= ?");args.push(from+"T00:00:00+05:30");}
 if(to){clauses.push("candle_at <= ?");args.push(to+"T23:59:59+05:30");}
 const result=await env.NIFTYSCOPE_DB.prepare("SELECT candle_at,open,high,low,close,volume FROM market_candles WHERE "+clauses.join(" AND ")+" ORDER BY candle_at DESC LIMIT ?").bind(...args,limit).all();
 return result.results||[];
}
async function fromR2(env,symbol,tf,from,to,limit){
 if(!env.MARKET_R2)throw new Error("R2 binding MARKET_R2 is missing.");
 const object=await env.MARKET_R2.get("market-data/v1/symbols/"+symbol+".jsonl.gz");
 if(!object)return [];
 const stream=object.body.pipeThrough(new DecompressionStream("gzip"));
 const raw=await new Response(stream).text();
 const rows=raw.split("\n").filter(Boolean).map(line=>JSON.parse(line));
 return rows.filter(x=>Number(x.timeframe_minutes)===tf&&(!from||x.candle_at>=from+"T00:00:00+05:30")&&(!to||x.candle_at<=to+"T23:59:59+05:30")).sort((a,b)=>String(a.candle_at).localeCompare(String(b.candle_at))).slice(-limit);
}
export async function onRequestGet({request,env}){
 const q=new URL(request.url).searchParams,symbol=(q.get("symbol")||"").trim().toUpperCase(),timeframe=q.get("timeframe")||"15m",tf=TF[timeframe],date=q.get("date")||"",from=q.get("from")||"",to=q.get("to")||date,limit=Math.max(2,Math.min(10000,Number(q.get("limit"))||1000));
 if(!validSymbol(symbol)||!tf)return json({error:"Valid NSE symbol and supported timeframe are required."},400);
 if((date&&!/^\d{4}-\d{2}-\d{2}$/.test(date))||(from&&!/^\d{4}-\d{2}-\d{2}$/.test(from))||(to&&!/^\d{4}-\d{2}-\d{2}$/.test(to))||(from&&to&&from>to))return json({error:"Invalid date range."},400);
 try{
  const [d1Result,r2Result]=await Promise.allSettled([
   fromD1(env,symbol,tf,from||date,to||null,limit),
   fromR2(env,symbol,tf,from||date,to||null,limit)
  ]);
  if(d1Result.status==="rejected"&&r2Result.status==="rejected")throw new Error("Both Cloudflare data stores failed. D1: "+d1Result.reason?.message+"; R2: "+r2Result.reason?.message);
  const d1Rows=d1Result.status==="fulfilled"?d1Result.value:[];
  const r2Rows=r2Result.status==="fulfilled"?r2Result.value:[];
  const storeWarnings={};
  if(d1Result.status==="rejected")storeWarnings.d1=d1Result.reason?.message||"D1 query failed";
  if(r2Result.status==="rejected")storeWarnings.r2=r2Result.reason?.message||"R2 query failed";
  const merged=new Map();
  for(const row of [...r2Rows,...d1Rows])merged.set(String(row.candle_at||row.time),row);
  const rows=[...merged.values()].sort((a,b)=>String(a.candle_at||a.time).localeCompare(String(b.candle_at||b.time))).slice(-limit);
  const source=d1Rows.length&&r2Rows.length?"Cloudflare D1 + R2":d1Rows.length?"Cloudflare D1":r2Rows.length?"Cloudflare R2":"Cloudflare D1/R2"; 
  const candles=validate(rows);
  if(!candles.length)return json({error:"No stored D1 or R2 candles found for "+symbol+" "+timeframe+(date?" on "+date:"")+".",symbol,timeframe,source,rows:0},404);
  return json({status:"ok",symbol,companyName:symbol,timeframe,source,rows:candles.length,storeWarnings:Object.keys(storeWarnings).length?storeWarnings:undefined,fetchedAt:new Date().toISOString(),candles,candleMode:"d1_r2_only",latestCandleTime:candles.at(-1).time,quote:{lastPrice:candles.at(-1).close,previousClose:candles.length>1?candles.at(-2).close:null,open:candles.at(-1).open,high:candles.at(-1).high,low:candles.at(-1).low,volume:candles.at(-1).volume,timestamp:candles.at(-1).time}});
 }catch(e){return json({error:e.message||"D1/R2 candle fetch failed."},502);}
}

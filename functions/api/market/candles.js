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
async function fromD1(env,symbol,tf,from,to){
 if(!env.NIFTYSCOPE_DB)return null;
 await env.NIFTYSCOPE_DB.prepare("CREATE TABLE IF NOT EXISTS market_candles (symbol TEXT NOT NULL, timeframe_minutes INTEGER NOT NULL, candle_at TEXT NOT NULL, open REAL NOT NULL, high REAL NOT NULL, low REAL NOT NULL, close REAL NOT NULL, volume REAL, source TEXT NOT NULL DEFAULT 'SUPABASE_MIRROR', PRIMARY KEY(symbol,timeframe_minutes,candle_at))").run();
 const clauses=["symbol = ?","timeframe_minutes = ?"],args=[symbol,tf];
 if(from){clauses.push("candle_at >= ?");args.push(from+"T00:00:00+05:30");}
 if(to){clauses.push("candle_at <= ?");args.push(to+"T23:59:59+05:30");}
 const result=await env.NIFTYSCOPE_DB.prepare("SELECT candle_at,open,high,low,close,volume FROM market_candles WHERE "+clauses.join(" AND ")+" ORDER BY candle_at DESC LIMIT 500").bind(...args).all();
 return result.results||[];
}
async function fromSupabase(env,symbol,tf,from,to){
 if(!env.SUPABASE_URL||!env.SUPABASE_SERVICE_ROLE_KEY)throw new Error("Supabase database credentials are not configured on Pages.");
 const h={apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:"Bearer "+env.SUPABASE_SERVICE_ROLE_KEY};
 const u=new URL("/rest/v1/market_instruments",env.SUPABASE_URL);u.searchParams.set("select","id,symbol,display_name,instrument_key");u.searchParams.set("symbol","eq."+symbol);u.searchParams.set("is_active","eq.true");u.searchParams.set("limit","1");
 const ir=await fetch(u,{headers:h});if(!ir.ok)throw new Error("Supabase instrument lookup failed: HTTP "+ir.status);
 const ins=(await ir.json())[0];if(!ins)throw new Error("No active database instrument found for "+symbol+".");
 const c=new URL("/rest/v1/market_candles",env.SUPABASE_URL);c.searchParams.set("select","candle_at,open_paise,high_paise,low_paise,close_paise,volume");c.searchParams.set("instrument_id","eq."+ins.id);c.searchParams.set("timeframe_minutes","eq."+tf);c.searchParams.set("order","candle_at.desc");c.searchParams.set("limit","500");
 if(from)c.searchParams.set("candle_at","gte."+from+"T00:00:00+05:30");
 if(to)c.searchParams.append("candle_at","lte."+to+"T23:59:59+05:30");
 const cr=await fetch(c,{headers:h});if(!cr.ok)throw new Error("Supabase candle query failed: HTTP "+cr.status+" "+(await cr.text()).slice(0,300));
 return {rows:await cr.json(),instrument:ins};
}
export async function onRequestGet({request,env}){
 const q=new URL(request.url).searchParams,symbol=(q.get("symbol")||"").trim().toUpperCase(),timeframe=q.get("timeframe")||"15m",tf=TF[timeframe],date=q.get("date")||"",from=q.get("from")||"";
 if(!validSymbol(symbol)||!tf)return json({error:"Valid NSE symbol and supported timeframe are required."},400);
 if(date&&!/^\d{4}-\d{2}-\d{2}$/.test(date))return json({error:"Invalid date."},400);
 try{
  let rows=null,source="",instrument=null;
  try{const d=await fromD1(env,symbol,tf,from||date,date||null);if(d&&d.length){rows=d;source="Cloudflare D1";}}catch(e){console.warn("D1 read unavailable:",e.message);}
  if(!rows&&env.MARKET_R2){
   try{
    const object=await env.MARKET_R2.get("market-data/v1/symbols/"+symbol+".jsonl.gz");
    if(object){
     const compressed=await object.arrayBuffer();
     const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip"));
     const text=await new Response(stream).text();
     const all=text.split("\\n").filter(Boolean).map(line=>JSON.parse(line));
     rows=all.filter(x=>Number(x.timeframe_minutes)===tf&&(!from||x.candle_at>=from+"T00:00:00+05:30")&&(!date||x.candle_at<=date+"T23:59:59+05:30")).slice(-500);
     source="Cloudflare R2 archive";
    }
   }catch(e){console.warn("R2 archive read unavailable:",e.message);}
  }
  if(!rows){const s=await fromSupabase(env,symbol,tf,from||date,date||null);rows=s.rows;instrument=s.instrument;source="Supabase PostgreSQL";}
  const candles=validate(rows);
  if(!candles.length)return json({error:"No stored candles found for "+symbol+" "+timeframe+(date?" on "+date:"")+".",symbol,timeframe,source,rows:0},404);
  return json({status:"ok",symbol,instrumentKey:instrument?.instrument_key||null,companyName:instrument?.display_name||symbol,timeframe,source,rows:candles.length,fetchedAt:new Date().toISOString(),candles,candleMode:"database_completed",latestCandleTime:candles.at(-1).time,quote:{lastPrice:candles.at(-1).close,previousClose:candles.length>1?candles.at(-2).close:null,open:candles.at(-1).open,high:candles.at(-1).high,low:candles.at(-1).low,volume:candles.at(-1).volume,timestamp:candles.at(-1).time}});
 }catch(e){return json({error:e.message||"Database candle fetch failed."},502);}
}

const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"private, no-store"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:HEADERS});
export async function onRequestGet({request,env}){
 const raw=new URL(request.url).searchParams.get("symbols")||"";
 const symbols=[...new Set(raw.split(",").map(x=>x.trim().toUpperCase()).filter(Boolean))];
 if(!symbols.length||symbols.length>500||symbols.some(x=>!/^[A-Z0-9&._-]{1,30}$/.test(x)))return json({error:"Provide between 1 and 500 valid NSE symbols."},400);
 try{
  if(!env.NIFTYSCOPE_DB)return json({error:"Cloudflare D1 binding NIFTYSCOPE_DB is missing."},503);
  const schema=await env.NIFTYSCOPE_DB.prepare("PRAGMA table_info(live_quotes)").all();
  const columns=new Set((schema.results||[]).map(x=>String(x.name||"")));
  for(const required of ["symbol","ltp","received_at"])if(!columns.has(required))return json({error:"D1 live_quotes is missing required column: "+required},503);
  const expr=(column,alias)=>columns.has(column)?column+" AS "+alias:"NULL AS "+alias;
  const placeholders=symbols.map(()=>"?").join(",");
  const cutoff=new Date(Date.now()-120000).toISOString();
  const sql="SELECT symbol, ltp AS last_price, "+expr("open","open")+", "+expr("high","high")+", "+expr("low","low")+", "+expr("prev_close","previous_close")+", "+expr("volume","volume")+", "+expr("exchange_ts","exchange_ts")+", received_at FROM live_quotes WHERE symbol IN ("+placeholders+") AND datetime(received_at) >= datetime(?) ORDER BY received_at DESC";
  const result=await env.NIFTYSCOPE_DB.prepare(sql).bind(...symbols,cutoff).all();
  const quotes={};
  for(const row of result.results||[]){
   const symbol=String(row.symbol||"").toUpperCase(),lastPrice=Number(row.last_price),receivedAt=Date.parse(row.received_at);
   if(!symbols.includes(symbol)||quotes[symbol]||!Number.isFinite(lastPrice)||lastPrice<=0||!Number.isFinite(receivedAt)||Date.now()-receivedAt>120000)continue;
   quotes[symbol]={symbol,lastPrice,previousClose:row.previous_close==null?null:Number(row.previous_close),open:row.open==null?null:Number(row.open),high:row.high==null?null:Number(row.high),low:row.low==null?null:Number(row.low),volume:row.volume==null?null:Number(row.volume),timestamp:row.exchange_ts||row.received_at,receivedAt:new Date(receivedAt).toISOString(),source:"Cloudflare D1 live_quotes",stale:false};
  }
  return json({status:"ok",source:"Cloudflare D1 live_quotes",requested:symbols.length,found:Object.keys(quotes).length,staleAfterMs:120000,quotes});
 }catch(e){return json({error:"Unable to read fresh D1 live quotes: "+String(e?.message||e)},502);}
}

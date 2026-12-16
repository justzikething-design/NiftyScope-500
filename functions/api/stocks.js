const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"public, max-age=21600, stale-while-revalidate=86400"};
function reply(data,status=200){return new Response(JSON.stringify(data),{status,headers:HEADERS});}
export async function onRequestGet({request}){
  const cacheKey=new Request(new URL("/api/stocks",request.url).toString());
  try{
    const cache=typeof caches!=="undefined"?caches.default:null;
    if(cache){const hit=await cache.match(cacheKey);if(hit)return hit;}
    const upstream=await fetch("https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz",{headers:{accept:"application/json"}});
    if(!upstream.ok)return reply({error:"Upstox NSE instrument master unavailable",status:upstream.status},502);
    const raw=await upstream.arrayBuffer();const bytes=new Uint8Array(raw);
    const text=bytes[0]===0x1f&&bytes[1]===0x8b?await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip"))).text():new TextDecoder().decode(raw);
    const rows=JSON.parse(text);
    const unique=new Map();
    for(const x of rows){
      if(x.segment!=="NSE_EQ"||x.instrument_type!=="EQ"||!x.trading_symbol||!x.instrument_key)continue;
      const symbol=String(x.trading_symbol).toUpperCase();
      if(!/^[A-Z0-9&._-]+$/.test(symbol))continue;
      if(!unique.has(symbol))unique.set(symbol,{symbol,name:x.name||x.short_name||symbol,instrumentKey:x.instrument_key,isin:x.isin||"",securityType:x.security_type||"UNKNOWN"});
    }
    const stocks=[...unique.values()].sort((a,b)=>a.symbol.localeCompare(b.symbol));
    if(stocks.length<1000)return reply({error:"NSE equity master returned an unexpectedly small universe",count:stocks.length},502);
    const result=reply({source:"Upstox official NSE equity instrument master",updatedAt:new Date().toISOString(),count:stocks.length,stocks});
    if(cache)await cache.put(cacheKey,result.clone());
    return result;
  }catch(e){return reply({error:"Unable to load the NSE equity instrument master",detail:String(e?.message||e)},502);}
}

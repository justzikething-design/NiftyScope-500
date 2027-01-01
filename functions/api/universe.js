const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"private, max-age=60"};
function reply(data,status=200){return new Response(JSON.stringify(data),{status,headers:HEADERS});}
export async function onRequestGet({env}){
 try{
  if(!env.NIFTYSCOPE_DB)throw new Error("Cloudflare D1 binding NIFTYSCOPE_DB is missing.");
  const schema=await env.NIFTYSCOPE_DB.prepare("PRAGMA table_info(market_instruments)").all();
  const columns=new Set((schema.results||[]).map(x=>String(x.name||"")));
  for(const required of ["symbol","instrument_key","is_active"])if(!columns.has(required))throw new Error("D1 market_instruments is missing required column: "+required);
  const nameColumn=columns.has("name")?"name":columns.has("display_name")?"display_name":"symbol";
  const isinExpr=columns.has("isin")?"isin":"''";
  const universeExpr=columns.has("universe")?"universe":"'UNIVERSE'";
  const result=await env.NIFTYSCOPE_DB.prepare(
   "SELECT symbol, "+nameColumn+" AS name, "+isinExpr+" AS isin, "+universeExpr+" AS universe, instrument_key FROM market_instruments WHERE is_active = 1 AND instrument_key IS NOT NULL AND instrument_key <> '' ORDER BY symbol ASC LIMIT 1200"
  ).all();
  const stocks=[...new Map((result.results||[]).filter(x=>x.symbol&&x.instrument_key).map(x=>[String(x.symbol).toUpperCase(),{
   symbol:String(x.symbol).toUpperCase(),name:x.name||x.symbol,isin:x.isin||"",universe:x.universe||"",instrument_key:x.instrument_key
  }])).values()].sort((a,b)=>a.symbol.localeCompare(b.symbol));
  if(stocks.length<450)throw new Error("D1 returned only "+stocks.length+" active mapped instruments; at least 450 are required for the stock directory.");
  return reply({source:"Cloudflare D1 active instrument directory",updatedAt:new Date().toISOString(),count:stocks.length,stocks});
 }catch(e){return reply({error:"Cloudflare D1 stock universe unavailable: "+String(e?.message||e)},502);}
}

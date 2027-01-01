const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"private, max-age=60"};
function reply(data,status=200){return new Response(JSON.stringify(data),{status,headers:HEADERS});}
export async function onRequestGet({env}){
 try{
  if(!env.NIFTYSCOPE_DB)throw new Error("Cloudflare D1 binding NIFTYSCOPE_DB is missing.");
  const schema=await env.NIFTYSCOPE_DB.prepare("PRAGMA table_info(market_instruments)").all();
  const columns=new Set((schema.results||[]).map(x=>String(x.name||"")));
  for(const required of ["symbol","instrument_key","universe","is_active"])if(!columns.has(required))throw new Error("D1 market_instruments is missing required column: "+required);
  const nameColumn=columns.has("name")?"name":columns.has("display_name")?"display_name":"symbol";
  const isinExpr=columns.has("isin")?"isin":"''";
  const result=await env.NIFTYSCOPE_DB.prepare(
   "SELECT symbol, "+nameColumn+" AS name, "+isinExpr+" AS isin, instrument_key FROM market_instruments WHERE is_active = 1 AND universe = 'NIFTY500' AND instrument_key IS NOT NULL AND instrument_key <> '' ORDER BY symbol ASC LIMIT 501"
  ).all();
  const unique=[...new Map((result.results||[]).filter(x=>x.symbol&&x.instrument_key).map(x=>[String(x.symbol).toUpperCase(),{
   symbol:String(x.symbol).toUpperCase(),name:x.name||x.symbol,isin:x.isin||"",instrumentKey:x.instrument_key
  }])).values()].sort((a,b)=>a.symbol.localeCompare(b.symbol));
  if(unique.length!==500)throw new Error("D1 contains "+unique.length+" verified active NIFTY500 instrument mappings; expected exactly 500. Scanner will not scan an incomplete universe.");
  if(unique.some(x=>!/^NSE_EQ\\|[A-Za-z0-9 ._-]{1,80}$/.test(x.instrumentKey)))throw new Error("D1 NIFTY500 directory contains an invalid NSE_EQ instrument key.");
  return reply({source:"Cloudflare D1 verified NIFTY500 instrument directory",updatedAt:new Date().toISOString(),count:unique.length,stocks:unique});
 }catch(e){const detail=String(e?.message||e);return reply({error:"Unable to build the verified Nifty 500 scanner universe: "+detail,detail},502);}
}

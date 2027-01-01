const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"private, max-age=60"};
function reply(data,status=200){return new Response(JSON.stringify(data),{status,headers:HEADERS});}
export async function onRequestGet({request,env}){
 const q=new URL(request.url).searchParams.get("q")?.trim()||"";
 if(q.length<2||q.length>50||!/^[A-Za-z0-9 .&_-]+$/.test(q))return reply({error:"Search with at least 2 letters or digits."},400);
 try{
  if(!env.NIFTYSCOPE_DB)throw new Error("Cloudflare D1 binding NIFTYSCOPE_DB is missing.");
  const schema=await env.NIFTYSCOPE_DB.prepare("PRAGMA table_info(market_instruments)").all();
  const columns=new Set((schema.results||[]).map(x=>String(x.name||"")));
  for(const required of ["symbol","instrument_key","is_active"])if(!columns.has(required))throw new Error("D1 market_instruments is missing required column: "+required);
  const nameColumn=columns.has("name")?"name":columns.has("display_name")?"display_name":"symbol";
  const isinExpr=columns.has("isin")?"isin":"''";
  const like="%"+q.toUpperCase()+"%";
  const result=await env.NIFTYSCOPE_DB.prepare(
   "SELECT symbol AS trading_symbol, "+nameColumn+" AS name, "+isinExpr+" AS isin, instrument_key, 'NSE_EQ' AS segment, 'EQ' AS instrument_type FROM market_instruments WHERE is_active = 1 AND instrument_key IS NOT NULL AND instrument_key <> '' AND (UPPER(symbol) LIKE ? OR UPPER("+nameColumn+") LIKE ?) ORDER BY symbol ASC LIMIT 30"
  ).bind(like,like).all();
  return reply({status:"success",source:"Cloudflare D1 instrument directory",data:result.results||[]});
 }catch(e){return reply({error:"D1 instrument search unavailable: "+String(e?.message||e)},502);}
}

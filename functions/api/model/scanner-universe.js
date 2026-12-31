const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"public, max-age=900, stale-while-revalidate=3600"};
function reply(data,status=200){return new Response(JSON.stringify(data),{status,headers:HEADERS});}
const CACHE_KEY="https://niftyscope-500.pages.dev/api/model/scanner-universe";
export async function onRequestGet({request,env}){
 const cache=typeof caches!=="undefined"?caches.default:null;
 const key=new Request(new URL("/api/model/scanner-universe",request.url).toString());
 if(cache){const hit=await cache.match(key);if(hit)return hit;}
 try{
  // The verified instrument_key mapping is already maintained in market_instruments
  // by the scheduled bootstrap. Do not download Upstox's public instrument-master CDN
  // at request time: that asset can return HTTP 403 from Pages Functions.
  const base=String(env.SUPABASE_URL||"https://iqsmovlrlolrdtqbgieu.supabase.co").replace(/\\/$/,"");
  const secret=env.SUPABASE_SERVICE_ROLE_KEY;
  if(!secret)throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured on Cloudflare Pages.");
  const url=new URL(base+"/rest/v1/market_instruments");
  url.searchParams.set("select","symbol,display_name,isin,instrument_key,universe");
  url.searchParams.set("exchange","eq.NSE");
  url.searchParams.set("segment","eq.NSE_EQ");
  url.searchParams.set("instrument_type","eq.EQ");
  url.searchParams.set("is_active","eq.true");
  url.searchParams.set("universe","eq.NIFTY500");
  url.searchParams.set("order","symbol.asc");
  const response=await fetch(url,{headers:{apikey:secret,Authorization:"Bearer "+secret,Accept:"application/json"}});
  if(!response.ok)throw new Error("Supabase instrument directory returned HTTP "+response.status+": "+(await response.text()).slice(0,350));
  const rows=await response.json();
  const unique=[...new Map((Array.isArray(rows)?rows:[]).filter(x=>x.symbol&&x.instrument_key).map(x=>[String(x.symbol).toUpperCase(),{
   symbol:String(x.symbol).toUpperCase(),name:x.display_name||x.symbol,isin:x.isin||"",
   instrumentKey:x.instrument_key
  }])).values()].sort((a,b)=>a.symbol.localeCompare(b.symbol));
  if(unique.length!==500)throw new Error("Supabase contains "+unique.length+" verified active NIFTY500 EQ mappings; expected exactly 500. Scanner will not silently scan an incomplete universe.");
  const result=reply({source:"Supabase verified NIFTY500 instrument directory (seeded from NSE constituents and Upstox master)",updatedAt:new Date().toISOString(),count:unique.length,stocks:unique});
  if(cache)await cache.put(key,result.clone());
  return result;
 }catch(e){const detail=String(e?.message||e);return reply({error:"Unable to build the verified Nifty 500 scanner universe: "+detail,detail},502);}
}

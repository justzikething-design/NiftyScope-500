const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"public, max-age=300, stale-while-revalidate=600"};
function reply(data,status=200){return new Response(JSON.stringify(data),{status,headers:HEADERS});}
export async function onRequestGet({request,env}){
 const q=new URL(request.url).searchParams.get("q")?.trim()||"";
 if(q.length<2||q.length>50||!/^[A-Za-z0-9 .&_-]+$/.test(q))return reply({error:"Search with at least 2 letters or digits."},400);
 if(!env.UPSTOX_ACCESS_TOKEN)return reply({error:"Upstox access token is not configured."},503);
 const cache=typeof caches!=="undefined"?caches.default:null;
 const cacheKey=new Request(new URL("/api/stocks?q="+encodeURIComponent(q.toUpperCase()),request.url).toString());
 if(cache){const hit=await cache.match(cacheKey);if(hit)return hit;}
 const url=new URL("https://api.upstox.com/v2/instruments/search");
 url.searchParams.set("query",q);url.searchParams.set("exchanges","NSE");url.searchParams.set("segments","EQ");
 url.searchParams.set("page_number","1");url.searchParams.set("records","30");
 try{
  const upstream=await fetch(url,{headers:{Accept:"application/json",Authorization:"Bearer "+env.UPSTOX_ACCESS_TOKEN}});
  const body=await upstream.text();
  const response=new Response(body,{status:upstream.status,headers:HEADERS});
  if(cache&&upstream.ok)await cache.put(cacheKey,response.clone());
  return response;
 }catch(e){return reply({error:"Unable to reach Upstox instrument search.",detail:String(e?.message||e)},502);}
}

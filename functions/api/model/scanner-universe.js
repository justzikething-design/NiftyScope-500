const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"public, max-age=3600, stale-while-revalidate=86400"};
const CACHE_KEY="https://niftyscope-500.pages.dev/api/model/scanner-universe";
function reply(data,status=200){return new Response(JSON.stringify(data),{status,headers:HEADERS});}
async function readGzipJson(response,url){
 const source=url||response.url||"Upstox instrument master";
 if(!response.ok||!response.body)throw new Error(source+" download failed: HTTP "+response.status);
 const bytes=await response.arrayBuffer(),decoder=new TextDecoder();
 if(!bytes.length)throw new Error(source+" returned an empty response.");
 const prefix=decoder.decode(bytes.slice(0,96)).trimStart();
 if(prefix.startsWith("<")||/^(<!doctype|<html)/i.test(prefix))
  throw new Error(source+" returned an HTML page instead of instrument JSON (HTTP "+response.status+", content-type "+(response.headers.get("content-type")||"unknown")+", final URL "+(response.url||"unknown")+"). The upstream asset/CDN response is not usable.");
 // Some runtimes transparently decompress HTTP gzip responses; accept plain JSON too.
 if(prefix.startsWith("{")||prefix.startsWith("[")){
  try{return JSON.parse(decoder.decode(bytes));}
  catch(e){throw new Error(source+" returned malformed JSON: "+(e?.message||"parse failed"));}
 }
 const isGzip=bytes.length>=2&&bytes[0]===0x1f&&bytes[1]===0x8b;
 if(!isGzip)throw new Error(source+" returned neither JSON nor a gzip file (content-type "+(response.headers.get("content-type")||"unknown")+").");
 if(typeof DecompressionStream==="undefined")throw new Error("This runtime cannot decompress the Upstox instrument master.");
 try{
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  const decoded=await new Response(stream).text();
  if(!decoded.trimStart().startsWith("[")&&!decoded.trimStart().startsWith("{"))throw new Error("decompressed content is not JSON");
  return JSON.parse(decoded);
 }catch(e){throw new Error(source+" gzip/JSON decoding failed: "+(e?.message||"unknown error"));}
}
async function fetchInstrumentMaster(){
 const urls=[
  "https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz",
  "https://assets.upstox.com/market-quote/instruments/exchange/complete.json.gz"
 ];
 const failures=[];
 for(const url of urls){
  try{
   const response=await fetch(url,{headers:{Accept:"application/json, application/gzip;q=0.9, */*;q=0.8"}});
   const master=await readGzipJson(response,url);
   const instruments=Array.isArray(master)?master:(Array.isArray(master.data)?master.data:(Array.isArray(master.instruments)?master.instruments:[]));
   if(!instruments.length)throw new Error("valid JSON but no instrument array was present");
   return instruments;
  }catch(e){failures.push((url.includes("/NSE.")?"NSE master":"complete master")+": "+(e?.message||"download failed"));}
 }
 throw new Error("Upstox instrument master unavailable. Tried the NSE-specific and complete official files. "+failures.join(" | "));
}
function parseNseCsv(text){
 const rows=[];let row=[],cell="",quoted=false;
 for(let i=0;i<text.length;i++){const ch=text[i],next=text[i+1];
  if(ch==='"'&&quoted&&next==='"'){cell+='"';i++;}
  else if(ch==='"')quoted=!quoted;
  else if(ch===","&&!quoted){row.push(cell.trim());cell="";}
  else if((ch==="\n"||ch==="\r")&&!quoted){if(ch==="\r"&&next==="\n")i++;row.push(cell.trim());if(row.some(Boolean))rows.push(row);row=[];cell="";}
  else cell+=ch;
 }
 row.push(cell.trim());if(row.some(Boolean))rows.push(row);
 const headers=(rows.shift()||[]).map(x=>x.toLowerCase().replace(/[^a-z]/g,""));
 return rows.map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]||""])));
}
export async function onRequestGet({request}){
 const cache=typeof caches!=="undefined"?caches.default:null;
 const key=new Request(new URL("/api/model/scanner-universe",request.url).toString());
 if(cache){const hit=await cache.match(key);if(hit)return hit;}
 try{
  // Reuse the existing NSE-universe endpoint that powers the main stock selector,
  // rather than independently scraping NSE a second time from the scanner route.
  const nseResponse=await fetch(new URL("/api/universe",request.url).toString(),{headers:{Accept:"application/json"}});
  if(!nseResponse.ok)throw new Error("Nifty 500 universe endpoint failed: HTTP "+nseResponse.status);
  const nseType=nseResponse.headers.get("content-type")||"";
  if(!nseType.toLowerCase().includes("json"))throw new Error("Nifty 500 universe endpoint returned "+(nseType||"an unknown content type")+" instead of JSON (HTTP "+nseResponse.status+"). Check Pages Functions routing; an HTML fallback page is not a valid universe response.");
  let nseBody;
  try{nseBody=await nseResponse.json();}
  catch(e){throw new Error("Nifty 500 universe endpoint returned invalid JSON: "+(e?.message||"parse failed"));}

  const nseStocks=Array.isArray(nseBody.stocks)?nseBody.stocks:[];
  if(nseStocks.length<450)throw new Error("Nifty 500 source returned only "+nseStocks.length+" stocks: "+(nseBody.detail||nseBody.error||"unknown source error"));
  const constituents=new Map(nseStocks.map(x=>[String(x.symbol||"").toUpperCase(),{symbol:String(x.symbol||"").toUpperCase(),name:x.name||"",industry:x.industry||""}]).filter(([symbol])=>symbol));
  if(constituents.size<450)throw new Error("Official NSE list returned only "+constituents.size+" equity constituents.");
  const instruments=await fetchInstrumentMaster();
  const stocks=instruments.filter(x=>x.segment==="NSE_EQ"&&x.instrument_type==="EQ"&&x.trading_symbol&&x.instrument_key)
   .map(x=>{const c=constituents.get(String(x.trading_symbol).toUpperCase());return c?{symbol:c.symbol,name:c.name||x.name||c.symbol,industry:c.industry,instrumentKey:x.instrument_key,isin:x.isin||""}:null;})
   .filter(Boolean);
  const unique=[...new Map(stocks.map(x=>[x.symbol,x])).values()].sort((a,b)=>a.symbol.localeCompare(b.symbol));
  if(unique.length<450)throw new Error("Only "+unique.length+" NSE Nifty 500 instruments matched the Upstox equity master.");
  const response=reply({source:"Official NSE Nifty 500 EQ constituents matched to Upstox NSE instrument master",updatedAt:new Date().toISOString(),count:unique.length,stocks:unique});
  if(cache)await cache.put(key,response.clone());
  return response;
 }catch(e){const detail=String(e?.message||e);return reply({error:"Unable to build the verified Nifty 500 scanner universe: "+detail,detail},502);}
}
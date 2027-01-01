const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"private, no-store"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:HEADERS});
const ALLOWED=new Set(["RELIANCE","TCS"]);
export async function onRequestGet({request,env}){
 const symbol=(new URL(request.url).searchParams.get("symbol")||"").trim().toUpperCase();
 if(!ALLOWED.has(symbol))return json({error:"Audit is limited to RELIANCE and TCS."},400);
 if(!env.MARKET_R2)return json({error:"R2 binding MARKET_R2 is missing."},503);
 try{
  const key="market-data/v1/symbols/"+symbol+".jsonl.gz";
  const object=await env.MARKET_R2.get(key);
  if(!object)return json({symbol,found:false,key},404);
  const stream=object.body.pipeThrough(new DecompressionStream("gzip"));
  const raw=await new Response(stream).text();
  const rows=raw.split("\n").filter(Boolean).map((line,index)=>{try{return JSON.parse(line);}catch{throw new Error("Invalid JSONL at line "+(index+1));}});
  const timeframes={},seen=new Set(),duplicates=[],invalid=[];
  for(const row of rows){
   const tf=Number(row.timeframe_minutes),at=String(row.candle_at||"");
   if(!Number.isFinite(tf)||!at||!Number.isFinite(Date.parse(at))){invalid.push({timeframe_minutes:tf,candle_at:at,reason:"invalid timeframe or timestamp"});continue;}
   const o=Number(row.open_paise)/100,h=Number(row.high_paise)/100,l=Number(row.low_paise)/100,c=Number(row.close_paise)/100;
   if(![o,h,l,c].every(Number.isFinite)||h<Math.max(o,c)||l>Math.min(o,c)||h<l){invalid.push({timeframe_minutes:tf,candle_at:at,reason:"invalid OHLC"});continue;}
   const id=tf+"|"+at;if(seen.has(id))duplicates.push(id);seen.add(id);
   timeframes[tf]??={count:0,first:at,last:at};const stat=timeframes[tf];stat.count++;if(at<stat.first)stat.first=at;if(at>stat.last)stat.last=at;
  }
  return json({symbol,found:true,key,etag:object.httpEtag||null,uploaded:object.uploaded||null,compressedBytes:object.size??null,totalRows:rows.length,timeframes,duplicateCount:duplicates.length,invalidCount:invalid.length,invalidSamples:invalid.slice(0,5)});
 }catch(e){return json({error:"Unable to audit R2 object: "+String(e?.message||e),symbol},502);}
}

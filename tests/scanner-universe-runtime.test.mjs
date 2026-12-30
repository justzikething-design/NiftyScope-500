import assert from "node:assert/strict";
import {onRequestGet} from "../functions/api/model/scanner-universe.js";

const makeCsv=(count=500)=>{
 const rows=["Company Name,Industry,Symbol,Series"];
 for(let i=0;i<count;i++)rows.push("Company "+i+",Industry "+(i%12)+",TEST"+String(i).padStart(3,"0")+",EQ");
 return rows.join("\n");
};
const makeMaster=async(count=500)=>{
 const rows=[];
 for(let i=0;i<count;i++)rows.push({segment:"NSE_EQ",instrument_type:"EQ",trading_symbol:"TEST"+String(i).padStart(3,"0"),instrument_key:"NSE_EQ|INE"+String(i).padStart(9,"0"),isin:"INE"+String(i).padStart(9,"0")});
 const stream=new Blob([JSON.stringify(rows)]).stream().pipeThrough(new CompressionStream("gzip"));
 return new Response(await new Response(stream).arrayBuffer(),{status:200,headers:{"content-type":"application/gzip"}});
};
async function run(csvResponse,masterResponses){
 const calls=[];
 global.fetch=async url=>{
  const target=String(url);calls.push(target);
  if(target.includes("nsearchives.nseindia.com"))return csvResponse;
  if(target.includes("assets.upstox.com"))return masterResponses.shift();
  throw new Error("Unexpected network request: "+target);
 };
 const response=await onRequestGet({request:new Request("https://example.pages.dev/api/model/scanner-universe")});
 return {response,body:await response.json(),calls};
}
(async()=>{
 const goodMaster=await makeMaster();
 const success=await run(new Response(makeCsv(),{status:200,headers:{"content-type":"text/csv"}}),[goodMaster.clone()]);
 assert.equal(success.response.status,200,JSON.stringify(success.body));
 assert.equal(success.body.count,500);
 assert.equal(success.body.stocks.length,500);
 assert.equal(new Set(success.body.stocks.map(x=>x.instrumentKey)).size,500);
 assert.ok(success.body.stocks.every(x=>x.instrumentKey.startsWith("NSE_EQ|")));
 assert.equal(success.calls.length,2,"scanner fetches NSE and Upstox sources only; no Pages self-fetch");

 const fallback=await run(new Response(makeCsv(),{status:200,headers:{"content-type":"text/csv"}}),[
  new Response("<!doctype html><html>blocked</html>",{status:200,headers:{"content-type":"text/html"}}),
  goodMaster.clone()
 ]);
 assert.equal(fallback.response.status,200);
 assert.equal(fallback.body.count,500);
 assert.equal(fallback.calls.length,3,"complete instrument master fallback is used after HTML from NSE-specific URL");

 const badMaster=await run(new Response(makeCsv(),{status:200,headers:{"content-type":"text/csv"}}),[
  new Response("<!doctype html><html>blocked</html>",{status:200,headers:{"content-type":"text/html"}}),
  new Response("<!doctype html><html>blocked</html>",{status:200,headers:{"content-type":"text/html"}})
 ]);
 assert.equal(badMaster.response.status,502);
 assert.match(badMaster.body.error,/HTML page instead of instrument JSON/);
 assert.doesNotMatch(badMaster.body.error,/Unexpected token/);

 const badNse=await run(new Response("<!doctype html><html>Access denied</html>",{status:200,headers:{"content-type":"text/html"}}),[]);
 assert.equal(badNse.response.status,502);
 assert.match(badNse.body.error,/HTML\/empty content instead of CSV/);

 console.log("Scanner universe runtime tests passed: 500 verified matches, no self-fetch, gzip decoding, fallback, and safe HTML failure handling.");
})().catch(error=>{console.error(error);process.exitCode=1;});

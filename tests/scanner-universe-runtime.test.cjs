const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const zlib=require("node:zlib");

const source=fs.readFileSync("functions/api/model/scanner-universe.js","utf8")
 .replace("export async function onRequestGet","async function onRequestGet");
const compiled=source+"\n;globalThis.__scannerHandler=onRequestGet;";
function makeCsv(count=500){
 const rows=["Symbol,Company Name,Industry"];
 for(let i=1;i<=count;i++)rows.push("STK"+String(i).padStart(3,"0")+",Company "+i+",Industry");
 return rows.join("\n");
}
function makeMaster(count=500){
 return Array.from({length:count},(_,i)=>({
  segment:"NSE_EQ",instrument_type:"EQ",trading_symbol:"STK"+String(i+1).padStart(3,"0"),
  instrument_key:"NSE_EQ|INE"+String(i+1).padStart(10,"0"),isin:"INE"+String(i+1).padStart(10,"0")
 }));
}
function response(body,status=200,type="application/json"){
 return new Response(body,{status,headers:{"content-type":type}});
}
async function runScenario({nseBody,masterResponses}){
 let masterIndex=0;
 const calls=[];
 const context={
  Response,Request,URL,TextDecoder,TextEncoder,Blob,DecompressionStream,Uint8Array,
  Date,Map,Set,String,Array,Object,JSON,RegExp,Error,Math,Promise,
  fetch:async(url,options)=>{
   calls.push(String(url));
   if(String(url).includes("nsearchives.nseindia.com"))return response(nseBody,200,"text/csv");
   const next=masterResponses[masterIndex++];
   return next;
  }
 };
 vm.runInNewContext(source+"\n;globalThis.__scannerHandler=onRequestGet;",context);
 const result=await context.__scannerHandler({request:new Request("https://test.pages.dev/api/model/scanner-universe")});
 return {result,calls};
}
(async()=>{
 const csv=makeCsv(500);
 const gzip=zlib.gzipSync(Buffer.from(JSON.stringify(makeMaster(500))));
 const valid=await runScenario({nseBody:csv,masterResponses:[response(gzip,200,"application/gzip")]});
 assert.equal(valid.result.status,200,"valid official NSE + Upstox sources should return HTTP 200");
 const body=await valid.result.json();
 assert.equal(body.count,500);
 assert.equal(body.stocks.length,500);
 assert.equal(new Set(body.stocks.map(x=>x.symbol)).size,500);
 assert.equal(new Set(body.stocks.map(x=>x.instrumentKey)).size,500);
 assert.ok(body.stocks.every(x=>x.instrumentKey.startsWith("NSE_EQ|")));
 assert.ok(valid.calls.some(x=>x.includes("/NSE.json.gz")));

 const fallback=await runScenario({nseBody:csv,masterResponses:[
  response("<!DOCTYPE html><html>CDN error</html>",200,"text/html"),
  response(gzip,200,"application/gzip")
 ]});
 assert.equal(fallback.result.status,200,"HTML from NSE-specific master must fall back to complete master");
 assert.equal((await fallback.result.json()).count,500);
 assert.ok(fallback.calls.some(x=>x.includes("/complete.json.gz")));

 const broken=await runScenario({nseBody:csv,masterResponses:[
  response("<!DOCTYPE html><html>blocked</html>",200,"text/html"),
  response("<!DOCTYPE html><html>blocked</html>",200,"text/html")
 ]});
 assert.equal(broken.result.status,502);
 const brokenBody=await broken.result.json();
 assert.match(brokenBody.error,/Upstox instrument master unavailable/);
 assert.doesNotMatch(JSON.stringify(brokenBody),/Unexpected token/);

 const blockedNse=await runScenario({nseBody:"<!DOCTYPE html><html>Access denied</html>",masterResponses:[]});
 assert.equal(blockedNse.result.status,502);
 const blockedBody=await blockedNse.result.json();
 assert.match(blockedBody.error,/NSE Nifty 500 source returned HTML/);
 assert.doesNotMatch(JSON.stringify(blockedBody),/Unexpected token/);

 console.log("Scanner universe runtime tests passed: 500-stock mapping, unique keys, gzip parsing, complete-master fallback, and safe JSON errors for HTML/Access responses.");
})().catch(error=>{console.error(error);process.exitCode=1;});

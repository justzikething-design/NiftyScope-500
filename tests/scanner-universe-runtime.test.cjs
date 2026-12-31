const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");

const source=fs.readFileSync("functions/api/model/scanner-universe.js","utf8")
 .replace("export async function onRequestGet","async function onRequestGet");
function response(body,status=200,type="application/json"){
 return new Response(typeof body==="string"?body:JSON.stringify(body),{status,headers:{"content-type":type}});
}
function makeRows(count=500){
 return Array.from({length:count},(_,i)=>({
  symbol:"STK"+String(i+1).padStart(3,"0"),display_name:"Company "+(i+1),
  isin:"INE"+String(i+1).padStart(10,"0"),
  instrument_key:"NSE_EQ|INE"+String(i+1).padStart(10,"0"),
  universe:"NIFTY500"
 }));
}
async function runScenario({rows,status=200,secret="test-service-role-key"}){
 const calls=[];
 const context={Response,Request,URL,Date,Map,Set,String,Array,Object,JSON,RegExp,Error,Math,Promise,
  fetch:async(url,options)=>{calls.push({url:String(url),headers:options?.headers||{}});return response(rows,status);}
 };
 vm.runInNewContext(source+"\\n;globalThis.__scannerHandler=onRequestGet;",context);
 const result=await context.__scannerHandler({
  request:new Request("https://test.pages.dev/api/model/scanner-universe"),
  env:{SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:secret}
 });
 return {result,calls};
}
(async()=>{
 const valid=await runScenario({rows:makeRows(500)});
 assert.equal(valid.result.status,200,"500 verified Supabase mappings should return HTTP 200");
 const body=await valid.result.json();
 assert.equal(body.count,500);
 assert.equal(body.stocks.length,500);
 assert.equal(new Set(body.stocks.map(x=>x.symbol)).size,500);
 assert.equal(new Set(body.stocks.map(x=>x.instrumentKey)).size,500);
 assert.ok(body.stocks.every(x=>x.instrumentKey.startsWith("NSE_EQ|")));
 assert.ok(valid.calls[0].url.includes("/rest/v1/market_instruments"));
 assert.ok(valid.calls[0].url.includes("universe=eq.NIFTY500"));
 assert.equal(valid.calls[0].headers.apikey,"test-service-role-key");

 const incomplete=await runScenario({rows:makeRows(499)});
 assert.equal(incomplete.result.status,502,"incomplete universe must fail closed");
 assert.match((await incomplete.result.json()).error,/expected exactly 500/);

 const unavailable=await runScenario({rows:{message:"denied"},status:403});
 assert.equal(unavailable.result.status,502);
 assert.match((await unavailable.result.json()).error,/HTTP 403/);

 const missingSecret=await runScenario({rows:makeRows(500),secret:""});
 assert.equal(missingSecret.result.status,502);
 assert.match((await missingSecret.result.json()).error,/SUPABASE_SERVICE_ROLE_KEY is not configured/);

 console.log("Scanner universe runtime tests passed: 500 verified Supabase mappings, unique instrument keys, secure server-side auth, and fail-closed handling for incomplete/blocked data.");
})().catch(error=>{console.error(error);process.exitCode=1;});

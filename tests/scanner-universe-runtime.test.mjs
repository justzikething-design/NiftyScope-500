import assert from "node:assert/strict";
import {onRequestGet} from "../functions/api/model/scanner-universe.js";

const makeRows=(count=500)=>Array.from({length:count},(_,i)=>({
 symbol:"TEST"+String(i).padStart(3,"0"),
 display_name:"Company "+i,
 isin:"INE"+String(i).padStart(9,"0"),
 instrument_key:"NSE_EQ|INE"+String(i).padStart(9,"0"),
 universe:"NIFTY500",
 instrument_type:i===0?"BE":i<4?"RR":"EQ"
}));
const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});
async function run(rows,status=200,secret="service-role-test"){
 const calls=[];
 globalThis.fetch=async(url,options)=>{
  calls.push({url:String(url),headers:options?.headers||{}});
  return response(rows,status);
 };
 const result=await onRequestGet({
  request:new Request("https://example.pages.dev/api/model/scanner-universe"),
  env:{SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:secret}
 });
 return {result,body:await result.json(),calls};
}
(async()=>{
 const success=await run(makeRows());
 assert.equal(success.result.status,200,JSON.stringify(success.body));
 assert.equal(success.body.count,500);
 assert.equal(success.body.stocks.length,500);
 assert.equal(new Set(success.body.stocks.map(x=>x.instrumentKey)).size,500);
 assert.ok(success.body.stocks.every(x=>x.instrumentKey.startsWith("NSE_EQ|")));
 assert.ok(success.calls[0].url.includes("/rest/v1/market_instruments"));
 assert.ok(success.calls[0].url.includes("universe=eq.NIFTY500"));
 assert.ok(!success.calls[0].url.includes("instrument_type"));
 assert.equal(success.calls[0].headers.apikey,"service-role-test");

 const incomplete=await run(makeRows(499));
 assert.equal(incomplete.result.status,502);
 assert.match(incomplete.body.error,/expected exactly 500/);

 const denied=await run({message:"denied"},403);
 assert.equal(denied.result.status,502);
 assert.match(denied.body.error,/HTTP 403/);

 const missingSecret=await run(makeRows(),200,"");
 assert.equal(missingSecret.result.status,502);
 assert.match(missingSecret.body.error,/SUPABASE_SERVICE_ROLE_KEY is not configured/);

 console.log("Scanner universe runtime tests passed: all 500 Nifty 500 instruments including BE/RR series, unique keys, secure Supabase access, and fail-closed errors.");
})().catch(error=>{console.error(error);process.exitCode=1;});

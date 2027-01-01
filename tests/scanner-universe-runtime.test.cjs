const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const source=fs.readFileSync("functions/api/model/scanner-universe.js","utf8").replace("export async function onRequestGet","async function onRequestGet");
function makeRows(count=500){return Array.from({length:count},(_,i)=>({symbol:"STK"+String(i+1).padStart(3,"0"),name:"Company "+(i+1),isin:"INE"+String(i+1).padStart(10,"0"),instrument_key:"NSE_EQ|INE"+String(i+1).padStart(10,"0"),universe:"NIFTY500",is_active:1}));}
function makeDb(rows,columns=["symbol","name","display_name","isin","instrument_key","universe","is_active"]){
 return {prepare(sql){return {all:async()=>({results:sql.startsWith("PRAGMA")?columns.map(name=>({name})):rows})};}};
}
async function run(rows,{columns,missingDb=false}={}){
 const context={Response,Request,URL,Date,Map,Set,String,Array,Object,JSON,RegExp,Error,Math,Promise};
 vm.runInNewContext(source+"\n;globalThis.__handler=onRequestGet;",context);
 const result=await context.__handler({env:{NIFTYSCOPE_DB:missingDb?undefined:makeDb(rows,columns)}});
 return {result,body:await result.json()};
}
(async()=>{
 const valid=await run(makeRows());
 assert.equal(valid.result.status,200,JSON.stringify(valid.body));
 assert.equal(valid.body.count,500);
 assert.equal(valid.body.stocks.length,500);
 assert.equal(new Set(valid.body.stocks.map(x=>x.symbol)).size,500);
 assert.equal(new Set(valid.body.stocks.map(x=>x.instrumentKey)).size,500);
 assert.ok(valid.body.stocks.every(x=>x.instrumentKey.startsWith("NSE_EQ|")));
 assert.match(valid.body.source,/Cloudflare D1/);

 const incomplete=await run(makeRows(499));
 assert.equal(incomplete.result.status,502);
 assert.match(incomplete.body.error,/expected exactly 500/);

 const invalidKeyRows=makeRows();invalidKeyRows[0].instrument_key="BSE_EQ|INE0000000001";
 const invalidKey=await run(invalidKeyRows);
 assert.equal(invalidKey.result.status,502);
 assert.match(invalidKey.body.error,/invalid NSE_EQ instrument key/);

 const missingColumns=await run(makeRows(),{columns:["symbol","instrument_key"]});
 assert.equal(missingColumns.result.status,502);
 assert.match(missingColumns.body.error,/missing required column/);

 const missingDb=await run([],{missingDb:true});
 assert.equal(missingDb.result.status,502);
 assert.match(missingDb.body.error,/D1 binding NIFTYSCOPE_DB is missing/);

 console.log("D1 scanner universe runtime tests passed: exact 500 mapped stocks, unique NSE_EQ keys, schema checks and fail-closed errors.");
})().catch(error=>{console.error(error);process.exitCode=1;});

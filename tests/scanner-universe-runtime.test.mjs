import assert from "node:assert/strict";
import {onRequestGet} from "../functions/api/model/scanner-universe.js";

const makeRows=(count=500)=>Array.from({length:count},(_,i)=>({
 symbol:"TEST"+String(i).padStart(3,"0"),
 name:"Company "+i,
 isin:"INE"+String(i).padStart(9,"0"),
 instrument_key:"NSE_EQ|INE"+String(i).padStart(9,"0"),
 universe:"NIFTY500",
 is_active:1
}));
const columns=["symbol","name","display_name","isin","instrument_key","universe","is_active"];
function db(rows,cols=columns){return {prepare(sql){return {all:async()=>({results:sql.startsWith("PRAGMA")?cols.map(name=>({name})):rows})};}};}
async function run(rows,{cols=columns,missing=false}={}){
 const result=await onRequestGet({env:{NIFTYSCOPE_DB:missing?undefined:db(rows,cols)}});
 return {result,body:await result.json()};
}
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

const invalid=makeRows();invalid[0].instrument_key="BSE_EQ|BAD";
const invalidKey=await run(invalid);
assert.equal(invalidKey.result.status,502);
assert.match(invalidKey.body.error,/invalid NSE_EQ instrument key/);

const missingColumns=await run(makeRows(),{cols:["symbol","instrument_key"]});
assert.equal(missingColumns.result.status,502);
assert.match(missingColumns.body.error,/missing required column/);

const missingDb=await run([],{missing:true});
assert.equal(missingDb.result.status,502);
assert.match(missingDb.body.error,/D1 binding NIFTYSCOPE_DB is missing/);

console.log("D1 scanner universe runtime tests passed: exact 500 mapped stocks, unique NSE_EQ keys, schema checks and fail-closed errors.");

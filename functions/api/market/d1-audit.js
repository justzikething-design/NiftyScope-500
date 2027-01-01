const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"private, no-store"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:HEADERS});
const TABLES=["market_instruments","market_candles","live_quotes","indicator_states","live_scores","opportunity_candidates","ingestion_status","archive_manifest"];
export async function onRequestGet({env}){
 if(!env.NIFTYSCOPE_DB)return json({error:"D1 binding NIFTYSCOPE_DB is missing."},503);
 try{
  const tableRows=await env.NIFTYSCOPE_DB.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all();
  const existing=new Set((tableRows.results||[]).map(x=>x.name));
  const schema={},counts={};
  for(const table of TABLES){
   if(!existing.has(table)){schema[table]={exists:false};continue;}
   const columns=await env.NIFTYSCOPE_DB.prepare("PRAGMA table_info("+table+")").all();
   schema[table]={exists:true,columns:(columns.results||[]).map(x=>({name:x.name,type:x.type,notnull:x.notnull,pk:x.pk}))};
   const count=await env.NIFTYSCOPE_DB.prepare("SELECT COUNT(*) AS count FROM "+table).first();
   counts[table]=Number(count?.count||0);
  }
  let priorityStocks=[];
  if(schema.market_instruments?.exists&&schema.market_instruments.columns.some(x=>x.name==="symbol")){
   const nameCol=schema.market_instruments.columns.some(x=>x.name==="name")?"name":schema.market_instruments.columns.some(x=>x.name==="display_name")?"display_name":"symbol";
   const universeCol=schema.market_instruments.columns.some(x=>x.name==="universe")?"universe":"'' AS universe";
   const keyCol=schema.market_instruments.columns.some(x=>x.name==="instrument_key")?"instrument_key":"'' AS instrument_key";
   priorityStocks=await env.NIFTYSCOPE_DB.prepare("SELECT symbol, "+nameCol+" AS name, "+universeCol+", "+keyCol+" FROM market_instruments WHERE symbol IN ('RELIANCE','TCS')").all().then(x=>x.results||[]);
  }
  return json({checkedAt:new Date().toISOString(),binding:"NIFTYSCOPE_DB",tables:[...existing],schema,counts,priorityStocks});
 }catch(e){return json({error:"D1 binding audit failed: "+String(e?.message||e)},502);}
}

const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;
if(!account||!token)throw new Error("CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are required.");
const base="https://api.cloudflare.com/client/v4";
async function api(path,options={}){
 const response=await fetch(base+path,{...options,headers:{Authorization:"Bearer "+token,Accept:"application/json","Content-Type":"application/json",...(options.headers||{})}});
 const body=await response.json().catch(()=>({}));
 if(!response.ok||body.success===false)throw new Error("Cloudflare API "+response.status+" "+path+": "+JSON.stringify(body.errors||body.messages||[]).slice(0,700));
 return body.result;
}
const project=await api("/accounts/"+account+"/pages/projects/niftyscope-500");
const configs=project.deployment_configs||{};
const bindings=[];
for(const [environment,config] of Object.entries(configs)){
 const entries=config?.d1_databases;
 if(Array.isArray(entries)){for(const item of entries)bindings.push({...item,environment});}
 else if(entries&&typeof entries==="object"){for(const [bindingName,item] of Object.entries(entries))bindings.push({binding:bindingName,...item,environment});}
}
let binding=bindings.find(x=>x.binding==="NIFTYSCOPE_DB");
if(!binding){
 const dbs=await api("/accounts/"+account+"/d1/database");
 const list=Array.isArray(dbs)?dbs:[];
 console.log("PAGES_D1_BINDINGS "+JSON.stringify(bindings.map(x=>({binding:x.binding,database_name:x.database_name,environment:x.environment}))));
 console.log("ACCOUNT_D1_DATABASES "+JSON.stringify(list.map(x=>({name:x.name,uuid:x.uuid}))));
 throw new Error("Could not resolve the NIFTYSCOPE_DB binding from Pages project configuration.");
}
const databaseId=binding.id||binding.database_id;
if(!databaseId)throw new Error("NIFTYSCOPE_DB binding did not expose a database ID.");
async function query(sql){
 const result=await api("/accounts/"+account+"/d1/database/"+databaseId+"/query",{method:"POST",body:JSON.stringify({sql})});
 const first=Array.isArray(result)?result[0]:result;
 if(first?.success===false)throw new Error("D1 query failed: "+JSON.stringify(first.errors||[]));
 return first?.results||first?.result||[];
}
const tables=await query("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name");
const tableNames=tables.map(x=>x.name);
const schema={};
for(const name of ["market_instruments","market_candles","live_quotes","indicator_states","live_scores","opportunity_candidates","ingestion_status","archive_manifest"]){
 if(!tableNames.includes(name)){schema[name]={exists:false};continue;}
 const columns=await query("PRAGMA table_info("+name+")");
 schema[name]={exists:true,columns:columns.map(x=>({name:x.name,type:x.type,notnull:x.notnull,pk:x.pk}))};
}
const counts={};
for(const name of ["market_instruments","market_candles","live_quotes","indicator_states","live_scores","opportunity_candidates","ingestion_status","archive_manifest"]){
 if(schema[name]?.exists){const rows=await query("SELECT COUNT(*) AS count FROM "+name);counts[name]=Number(rows[0]?.count||0);}
}
let symbols=[];
if(schema.market_instruments?.exists)symbols=await query("SELECT symbol,universe,instrument_key FROM market_instruments WHERE is_active=1 AND symbol IN ('RELIANCE','TCS') ORDER BY symbol");
const report={checked_at:new Date().toISOString(),project:project.name,d1Binding:binding.binding,databaseName:binding.database_name||null,databaseId,tableNames,schema,counts,priorityStocks:symbols};
console.log("D1_AUDIT "+JSON.stringify(report));

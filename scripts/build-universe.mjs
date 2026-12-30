import fs from "node:fs";
import zlib from "node:zlib";

const NSE_CSV = "https://nsearchives.nseindia.com/content/indices/ind_nifty500list.csv";
const MASTER_URL = "https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz";

async function get(url) {
  const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 NiftyScope/1.0", Accept: "*/*" } });
  if (!response.ok) throw new Error("HTTP " + response.status + " fetching " + url);
  return Buffer.from(await response.arrayBuffer());
}
function parseCsv(input) {
  const rows=[]; let row=[], field="", quoted=false;
  const s=input.replace(/^\uFEFF/,"");
  for(let i=0;i<s.length;i++){
    const ch=s[i];
    if(quoted){
      if(ch==='"' && s[i+1]==='"'){field+='"';i++;}
      else if(ch==='"') quoted=false;
      else field+=ch;
    } else if(ch==='"') quoted=true;
    else if(ch===","){row.push(field.trim());field="";}
    else if(ch==="\n"){row.push(field.trim());if(row.some(Boolean))rows.push(row);row=[];field="";}
    else if(ch!=="\r") field+=ch;
  }
  row.push(field.trim());if(row.some(Boolean))rows.push(row);
  const headers=rows.shift().map(x=>x.trim());
  return rows.map(values=>Object.fromEntries(headers.map((h,i)=>[h,values[i]||""])));
}
function norm(v){return String(v||"").trim().toUpperCase();}
async function main(){
  const [csvBytes,masterBytes0]=await Promise.all([get(NSE_CSV),get(MASTER_URL)]);
  const masterBytes=masterBytes0[0]===0x1f&&masterBytes0[1]===0x8b?zlib.gunzipSync(masterBytes0):masterBytes0;
  const parsed=JSON.parse(masterBytes.toString("utf8"));
  const master=Array.isArray(parsed)?parsed:(parsed.data||parsed.instruments||[]);
  if(!master.length)throw new Error("Upstox NSE instrument master is empty");
  const nseEq=master.filter(x=>x.segment==="NSE_EQ"&&x.trading_symbol&&x.instrument_key);
  const bySymbol=new Map(),byIsin=new Map();
  for(const x of nseEq){
    const symbol=norm(x.trading_symbol),prior=bySymbol.get(symbol);
    if(!prior||x.instrument_type==="EQ")bySymbol.set(symbol,x);
    if(x.isin)byIsin.set(norm(x.isin),x);
  }
  const rows=parseCsv(csvBytes.toString("utf8"));
  if(!rows.length)throw new Error("Official NSE constituent CSV has no rows");
  const keys=Object.keys(rows[0]);
  const symbolField=keys.find(k=>norm(k)==="SYMBOL");
  if(!symbolField)throw new Error("No Symbol column in NSE CSV: "+keys.join("|"));
  const isinField=keys.find(k=>norm(k).includes("ISIN"));
  const companyField=keys.find(k=>norm(k).includes("COMPANY"));
  const core=rows.map(row=>{
    const symbol=norm(row[symbolField]),isin=norm(isinField?row[isinField]:"");
    const match=(isin&&byIsin.get(isin))||bySymbol.get(symbol);
    return {symbol,company:companyField?row[companyField]:"",isin:isin||match?.isin||null,instrument_key:match?.instrument_key||null,instrument_type:match?.instrument_type||null,segment:match?.segment||null,universe:"NIFTY500"};
  }).filter(x=>x.symbol);
  const missing=core.filter(x=>!x.instrument_key);
  if(core.length<490||core.length>510)throw new Error("Unexpected official constituent count "+core.length);
  fs.mkdirSync("out",{recursive:true});
  fs.writeFileSync("out/nifty500-core.json",JSON.stringify(core,null,2));
  fs.writeFileSync("out/nifty500-core.csv",["symbol,company,isin,instrument_key,instrument_type,universe",...core.map(x=>[x.symbol,'"'+String(x.company).replace(/"/g,'""')+'"',x.isin||"",x.instrument_key||"",x.instrument_type||"",x.universe].join(","))].join("\n"));
  fs.writeFileSync("out/universe-audit.json",JSON.stringify({source:NSE_CSV,generated_at:new Date().toISOString(),official_constituent_rows:core.length,resolved_upstox_instruments:core.length-missing.length,missing_symbols:missing.map(x=>x.symbol),nse_eq_master_rows:nseEq.length},null,2));
  console.log(JSON.stringify({official_constituent_rows:core.length,resolved:core.length-missing.length,missing:missing.map(x=>x.symbol),nse_eq_master_rows:nseEq.length},null,2));
  if(missing.length)process.exitCode=2;
}
main().catch(e=>{console.error(e);process.exitCode=1;});

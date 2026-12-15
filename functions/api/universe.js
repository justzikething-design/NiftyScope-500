const HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=3600, stale-while-revalidate=86400" };
const SOURCE = "https://nsearchives.nseindia.com/content/indices/ind_nifty500list.csv";
function reply(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: HEADERS }); }
function parseCsv(text) {
  const rows=[]; let row=[], cell="", quoted=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i], next=text[i+1];
    if(ch==='"' && quoted && next==='"'){cell+='"';i++;}
    else if(ch==='"'){quoted=!quoted;}
    else if(ch==="," && !quoted){row.push(cell.trim());cell="";}
    else if((ch==="\n"||ch==="\r")&&!quoted){if(ch==="\r"&&next==="\n")i++;row.push(cell.trim());if(row.some(Boolean))rows.push(row);row=[];cell="";}
    else cell+=ch;
  }
  row.push(cell.trim()); if(row.some(Boolean))rows.push(row);
  const headers=(rows.shift()||[]).map(x=>x.toLowerCase().replace(/[^a-z]/g,""));
  return rows.map(r=>Object.fromEntries(headers.map((h,i)=>[h,r[i]||""])));
}
export async function onRequestGet() {
  try {
    const response=await fetch(SOURCE,{headers:{Accept:"text/csv","User-Agent":"Mozilla/5.0 NiftyScope500/1.0"}});
    if(!response.ok) return reply({error:"NSE constituent list unavailable",status:response.status},502);
    const raw=await response.text();
    const rows=parseCsv(raw);
    const list=rows.map(r=>({
      symbol:(r.symbol||r.tradingsymbol||"").toUpperCase(),
      name:r.companyname||r.company||r.name||"",
      industry:r.industry||"",
      series:(r.series||"EQ").toUpperCase()
    })).filter(x=>x.symbol && x.symbol!=="DUMMYHEG" && /^[A-Z0-9&._-]+$/.test(x.symbol));
    const unique=[...new Map(list.map(x=>[x.symbol,x])).values()].sort((a,b)=>a.symbol.localeCompare(b.symbol));
    if(unique.length<450) return reply({error:"NSE list parsed but constituent count is unexpectedly low",count:unique.length,headers:Object.keys(rows[0]||{})},502);
    return reply({source:"NSE Indices official Nifty 500 constituents CSV",updatedAt:new Date().toISOString(),count:unique.length,stocks:unique});
  } catch(e) {
    return reply({error:"Unable to retrieve the official NSE Nifty 500 constituent list",detail:String(e?.message||e)},502);
  }
}

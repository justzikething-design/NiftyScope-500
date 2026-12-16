const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"private, no-store"};
function reply(data,status=200){return new Response(JSON.stringify(data),{status,headers:HEADERS});}
function marketOpen(now=new Date()){
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(now).map(x=>[x.type,x.value]));
 const m=Number(p.hour)*60+Number(p.minute);
 return ["Mon","Tue","Wed","Thu","Fri"].includes(p.weekday)&&m>=555&&m<930;
}
export async function onRequestGet({env}){
 if(!env.UPSTOX_ACCESS_TOKEN)return reply({error:"Upstox access token is not configured."},503);
 if(!marketOpen())return reply({error:"NSE continuous market session is closed. The live stream will reconnect during market hours.",code:"MARKET_CLOSED"},403);
 try{
  const r=await fetch("https://api.upstox.com/v3/feed/market-data-feed/authorize",{headers:{Accept:"application/json",Authorization:"Bearer "+env.UPSTOX_ACCESS_TOKEN}});
  const body=await r.json().catch(()=>({}));
  if(!r.ok||!body?.data?.authorized_redirect_uri)return reply({error:body?.errors?.[0]?.message||body?.message||"Upstox did not return a WebSocket authorization URL."},r.status||502);
  const u=body.data.authorized_redirect_uri;
  if(!/^wss:\/\/[a-z0-9.-]+\//i.test(u))return reply({error:"Upstox returned an invalid WebSocket endpoint."},502);
  return reply({url:u,expires:"single-use"});
 }catch(e){return reply({error:"Unable to authorize the Upstox live feed",detail:String(e?.message||e)},502);}
}

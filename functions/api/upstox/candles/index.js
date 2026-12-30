const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" };
function reply(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS }); }
async function cachedReply(request,data,status=200,ttl=15) {
  const response=reply(data,status);
  if(status===200 && typeof caches!=="undefined" && caches.default) {
    try {
      const key=new Request(new URL(request.url).toString(),{method:"GET"});
      const stored=new Response(JSON.stringify(data),{status,headers:{
        "content-type":"application/json; charset=utf-8",
        "cache-control":"public, max-age="+ttl
      }});
      await caches.default.put(key,stored);
    } catch {}
  }
  return response;
}
const allowed = new Set(["minutes:1","minutes:2","minutes:3","minutes:5","minutes:10","minutes:15","minutes:30","minutes:60","hours:1","hours:2","hours:3","hours:4","hours:5","days:1","weeks:1","months:1"]);
function validDate(value) { return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value + "T00:00:00Z")); }
function nseSessionOpen(now=new Date()) { const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(now); const v=Object.fromEntries(parts.map(x=>[x.type,x.value])); const m=Number(v.hour)*60+Number(v.minute); const date=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(now); const holidays=["2026-01-15","2026-01-26","2026-03-03","2026-03-26","2026-03-31","2026-04-03","2026-04-14","2026-05-01","2026-05-28","2026-06-26","2026-09-14","2026-10-02","2026-10-20","2026-11-10","2026-11-24","2026-12-25"]; return ["Mon","Tue","Wed","Thu","Fri"].includes(v.weekday) && !holidays.includes(date) && m>=555 && m<930; }
function istDate(date=new Date()) { return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(date); }
function previousDate(date) { return new Date(Date.parse(date+"T00:00:00Z")-86_400_000).toISOString().slice(0,10); }
async function upstream(url,token) {
  const response=await fetch(url,{headers:{Accept:"application/json",Authorization:"Bearer "+token}});
  const text=await response.text();
  let body;try{body=JSON.parse(text)}catch{body={error:text||"Upstox returned an invalid response"}}
  if(!response.ok)return {ok:false,status:response.status,body};
  return {ok:true,status:response.status,body};
}
async function upstreamCached(url,token,ttlSeconds) {
  const cache=typeof caches!=="undefined"?caches.default:null;
  const key=new Request(url,{method:"GET"});
  const staleUrl=new URL(url);staleUrl.searchParams.set("__niftyscope_stale","1");
  const staleKey=new Request(staleUrl.toString(),{method:"GET"});
  if(cache) {
    try {
      const hit=await cache.match(key);
      if(hit)return {ok:true,status:200,body:await hit.json(),cached:true};
    } catch {}
  }
  const result=await upstream(url,token);
  if(result.ok&&cache) {
    try {
      const payload=JSON.stringify(result.body);
      await cache.put(key,new Response(payload,{status:200,headers:{
        "content-type":"application/json; charset=utf-8",
        "cache-control":"public, max-age="+ttlSeconds
      }}));
      const staleTtl=ttlSeconds<=10?120:86400;
      await cache.put(staleKey,new Response(payload,{status:200,headers:{
        "content-type":"application/json; charset=utf-8",
        "cache-control":"public, max-age="+staleTtl
      }}));
    } catch {}
  }
  if(!result.ok&&result.status===429&&cache) {
    try {
      const stale=await cache.match(staleKey);
      if(stale)return {ok:true,status:200,body:{...(await stale.json()),_niftyscope_cache_fallback:true,_niftyscope_upstream_status:429},cached:true,stale:true,upstreamStatus:429};
    } catch {}
  }
  return result;
}
export async function onRequestGet({ request, env }) {
  const q=new URL(request.url).searchParams;
  const key=q.get("instrument_key")||"";
  const unit=q.get("unit")||"minutes";
  const interval=q.get("interval")||"15";
  const to=q.get("to_date")||istDate();
  const from=q.get("from_date")||"";
  const intradayOnly=q.get("intraday")==="true";
  const forceFresh=q.get("fresh")==="true";
  const edgeCache=typeof caches!=="undefined"?caches.default:null;
  const edgeKey=new Request(new URL(request.url).toString(),{method:"GET"});
  if(edgeCache&&!forceFresh) {
    try { const hit=await edgeCache.match(edgeKey); if(hit)return reply(await hit.json(),200); } catch {}
  }
  if(!/^NSE_(EQ|INDEX)\|[A-Za-z0-9 ._-]{1,80}$/.test(key)||!allowed.has(unit+":"+interval)||!validDate(to)||(from&&!validDate(from))) {
    return reply({error:"Invalid instrument key, interval, or date. Supported units/intervals are documented in this endpoint."},400);
  }
  if(from&&from>to)return reply({error:"from_date must not be later than to_date."},400);
  if(intradayOnly&&!["minutes","hours","days"].includes(unit))return reply({error:"Intraday refresh supports minutes, hours and days only."},400);
  const base="https://api.upstox.com/v3/historical-candle/";
  const intradayUrl=base+"intraday/"+encodeURIComponent(key)+"/"+unit+"/"+interval;
  try {
    if(intradayOnly) {
      const live=await upstreamCached(intradayUrl,env.UPSTOX_ACCESS_TOKEN,5);
      if(!live.ok)return reply(live.body,live.status);
      return await cachedReply(request,live.body,200,10);
    }
    const today=istDate();
    // V3 historical-candle is end-date based; the current session's candles come from the intraday route.
    if(to===today&&["minutes","hours","days"].includes(unit)) {
      const sessionOpen=nseSessionOpen();
      const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date());
      const values=Object.fromEntries(parts.map(x=>[x.type,x.value]));
      const minute=Number(values.hour)*60+Number(values.minute);
      const beforeOpen=["Mon","Tue","Wed","Thu","Fri"].includes(values.weekday)&&minute<555;
      if(beforeOpen) {
        // Before 09:15 IST, today's intraday endpoint has no session candles.
        // Return the most recent completed session without spending a request on today's empty feed.
        const historicalTo=previousDate(today);
        const historicalUrl=base+encodeURIComponent(key)+"/"+unit+"/"+interval+"/"+historicalTo+(from&&from<=historicalTo?"/"+from:"");
        const history=forceFresh
          ? await upstream(historicalUrl,env.UPSTOX_ACCESS_TOKEN)
          : await upstreamCached(historicalUrl,env.UPSTOX_ACCESS_TOKEN,21600);
        return history.ok?(forceFresh?reply(history.body):await cachedReply(request,history.body,200,300)):reply(history.body,history.status);
      }
      // During the session AND after the close, today's candles come from the
      // intraday endpoint. The historical endpoint can lag the current session
      // and otherwise make a closed-market refresh appear to stop on yesterday.
      const prior=previousDate(today);
      // Historical backfill and today's intraday feed are independent sources.
      // A failure in either source must not discard valid candles from the other.
      let historicalCandles=[],historyIssue=null,liveCandles=[],liveIssue=null;
      if(!from||from<=prior) {
        const historicalUrl=base+encodeURIComponent(key)+"/"+unit+"/"+interval+"/"+prior+(from?"/"+from:"");
        const history=await upstreamCached(historicalUrl,env.UPSTOX_ACCESS_TOKEN,21600);
        if(history.ok) historicalCandles=history.body?.data?.candles||[];
        else historyIssue={status:history.status,message:history.body?.errors?.[0]?.message||history.body?.error||"Historical backfill unavailable"};
      }
      const live=forceFresh
        ? await upstream(intradayUrl,env.UPSTOX_ACCESS_TOKEN)
        : await upstreamCached(intradayUrl,env.UPSTOX_ACCESS_TOKEN,5);
      if(live.ok) liveCandles=live.body?.data?.candles||[];
      else liveIssue={status:live.status,message:live.body?.errors?.[0]?.message||live.body?.error||"Current-session candles unavailable"};
      if(historyIssue&&liveIssue) {
        return reply({error:"Both historical backfill and current-session candle requests failed.",details:{historical:historyIssue,live:liveIssue}},liveIssue.status||historyIssue.status||502);
      }
      const merged=[...historicalCandles,...liveCandles];
      const unique=[...new Map(merged.map(c=>[String(c[0]),c])).values()].sort((a,b)=>Date.parse(a[0])-Date.parse(b[0]));
      const liveWasCached=Boolean(live?.stale||live?.body?._niftyscope_cache_fallback);
      return await cachedReply(request,{status:"success",data:{candles:unique},partial:Boolean(historyIssue||liveIssue||liveWasCached),_niftyscope_cache_fallback:liveWasCached,warnings:[historyIssue?.message,liveIssue?.message,liveWasCached?"Current-session candles served from recent cache after Upstox rate limit":null].filter(Boolean)},200,10);
    }
    const historicalUrl=base+encodeURIComponent(key)+"/"+unit+"/"+interval+"/"+to+(from?"/"+from:"");
    const history=await upstream(historicalUrl,env.UPSTOX_ACCESS_TOKEN);
    return history.ok?(forceFresh?reply(history.body):await cachedReply(request,history.body,200,21600)):reply(history.body,history.status);
  } catch {
    return reply({error:"Unable to reach Upstox historical or intraday candle service."},502);
  }
}

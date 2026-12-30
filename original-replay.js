// Model Lab: live Upstox refresh plus explicit historical date/time replay.
// This module owns its replay state; it does not modify Interface 01 or 02 calculations.
let modelReplayCandles=[];
let modelReplaySymbol="",modelReplayTimeframe="";
let modelReplayGroups={};
let modelReplayBusy=false;
let modelLoadRequestId=0;
let modelCurrentLoadController=null;
let modelReplayTimer=null;
let modelReplayAutoTimer=null;
let modelLastSignal="";
const modelDuration={"1m":60000,"5m":300000,"15m":900000,"30m":1800000,"1h":3600000,"2h":7200000,"4h":14400000,"1D":86400000,"1W":604800000};
const model$=id=>document.getElementById(id);
function modelIstDate(ts){return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(ts));}
function modelIstTime(ts){return new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(ts));}
function modelSetStatus(message,isError=false){const el=model$("replayStatus");if(el){el.textContent=message;el.style.color=isError?"var(--red)":"";}const badge=model$("replayDataStatus");if(badge)badge.textContent=isError?"DATA UNAVAILABLE":"UPSTOX · "+(state.replayMode==="historical"?"HISTORICAL":"LIVE / CACHED");}
const MODEL_SCROLL_KEY="niftyscope.model-lab.scroll.v1";
let modelInitialScrollRestore=(()=>{try{const v=JSON.parse(sessionStorage.getItem(MODEL_SCROLL_KEY)||"null");return Number.isFinite(v?.y)?{x:Number(v.x)||0,y:Number(v.y)}:null;}catch{return null;}})();
function modelSaveScrollPosition(){try{sessionStorage.setItem(MODEL_SCROLL_KEY,JSON.stringify({x:window.scrollX||0,y:window.scrollY||0,at:Date.now()}));}catch{}}
window.addEventListener("scroll",modelSaveScrollPosition,{passive:true});
window.addEventListener("pagehide",modelSaveScrollPosition);
function modelCaptureScrollAnchor(){
 if(modelInitialScrollRestore)return {pageRestore:true,x:modelInitialScrollRestore.x,y:modelInitialScrollRestore.y};
 const probeY=Math.max(90,Math.min(160,(window.innerHeight||700)*.24));
 const node=document.elementFromPoint(Math.min(24,Math.max(1,(window.innerWidth||400)-1)),probeY);
 const anchor=node?.closest("#tradePlan, .panel, section")||node;
 return {element:anchor||null,top:anchor?.getBoundingClientRect?.().top??probeY,x:window.scrollX||0,y:window.scrollY||0};
}
function modelRestoreScrollAnchor(anchor){
 if(!anchor)return;
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  if(anchor.pageRestore){
   window.scrollTo(anchor.x,anchor.y);
   modelInitialScrollRestore=null;
  }else if(anchor.element?.isConnected){
   const delta=anchor.element.getBoundingClientRect().top-anchor.top;
   window.scrollTo(anchor.x,Math.max(0,(window.scrollY||0)+delta));
  }else window.scrollTo(anchor.x,anchor.y);
  modelSaveScrollPosition();
 }));
}

function modelMoney(v){return Number.isFinite(Number(v))?"₹"+Number(v).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2}):"—";}
function modelUpdateInspector(c){
 const put=(id,value)=>{const el=model$(id);if(el)el.textContent=value;};
 put("inspectOpen",modelMoney(c.open));put("inspectHigh",modelMoney(c.high));put("inspectLow",modelMoney(c.low));put("inspectClose",modelMoney(c.close));
 const range=c.high-c.low,body=c.close-c.open;put("inspectRange",modelMoney(range)+" · "+(c.open>0?(range/c.open*100).toFixed(2)+"%":"—"));put("inspectBody",(body>=0?"+":"")+modelMoney(Math.abs(body)));put("inspectVolume",c.volume==null?"Not supplied":Number(c.volume).toLocaleString("en-IN"));
 const stamp=c.timestamp||Date.parse(c.time);put("inspectTimestamp",new Date(stamp).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"}));
 put("inspectState",c.forming?"FORMING · LIVE":state.replayMode==="historical"?"HISTORICAL":"COMPLETED");
}
function modelUpdateSessionStats(){
 const bars=state.bars||[];if(!bars.length)return;const last=bars.at(-1),day=modelIstDate(last.timestamp||Date.parse(last.time));
 const today=bars.filter(x=>modelIstDate(x.timestamp||Date.parse(x.time))===day);if(!today.length)return;
 const high=Math.max(...today.map(x=>x.high)),low=Math.min(...today.map(x=>x.low));
 const volumes=today.map(x=>x.volume);const complete=volumes.every(v=>v!=null&&Number.isFinite(Number(v)));
 const volume=complete?volumes.reduce((a,v)=>a+Number(v),0):null;
 const weighted=complete?today.reduce((a,x)=>a+((x.high+x.low+x.close)/3)*Number(x.volume),0):null;
 const vwap=complete&&volume>0?weighted/volume:null;
 const put=(id,value)=>{const el=model$(id);if(el)el.textContent=value;};
 put("sessionHigh",modelMoney(high));put("sessionLow",modelMoney(low));put("sessionVolume",volume==null?"Incomplete":volume.toLocaleString("en-IN"));put("sessionVwap",vwap==null?"Unavailable":modelMoney(vwap));
}
function modelRecordSignal(){
 if(state.replayMode!=="live")return;
 const signal=model$("overallSignal")?.textContent||"",score=model$("scoreValue")?.textContent||"—";
 if(!signal||signal==="AWAITING DATA"||signal===modelLastSignal)return;
 modelLastSignal=signal;const root=model$("signalHistory");if(!root)return;
 const empty=root.querySelector(".method-note");if(empty)empty.remove();
 const row=document.createElement("div");row.className="signal-event";
 const label=document.createElement("b");label.textContent=new Date().toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata"})+" · "+signal;
 const value=document.createElement("span");value.textContent="Score "+score+"/100";
 row.append(label,value);root.prepend(row);while(root.children.length>10)root.lastElementChild.remove();
}
function modelSetIndex(i){
  if(!modelReplayCandles.length)return;
  i=Math.max(0,Math.min(modelReplayCandles.length-1,Number(i)||0));
  const c=modelReplayCandles[i];
  state.bars=modelReplayCandles.slice(0,i+1).map(x=>({...x}));
  render();
  modelUpdateInspector(c);modelUpdateSessionStats();modelRecordSignal();
  if(state.replayMode==="live" && i===modelReplayCandles.length-1 && state.liveQuote?.lastPrice){const q=state.liveQuote;model$("lastPrice").textContent="₹"+Number(q.lastPrice).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});if(Number.isFinite(q.previousClose)&&q.previousClose>0){const pct=(q.lastPrice/q.previousClose-1)*100;const ch=model$("priceChange");ch.textContent=(pct>=0?"+":"")+pct.toFixed(2)+"% vs previous close · live quote";ch.className=pct>=0?"positive":"negative";}}
  const stamp=c.timestamp||Date.parse(c.time);
  model$("replaySlider").value=String(i);
  model$("replayTime").textContent=new Date(stamp).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"medium"});
  model$("calcStatus").textContent=state.replayMode==="historical"?"HISTORICAL AS-OF":state.replayMode==="replay"?"REPLAY · NO LOOKAHEAD":"LIVE / LATEST COMPLETED";
  model$("asOf").textContent=(state.replayMode==="historical"?"Requested historical snapshot · ":"Latest candle · ")+model$("replayTime").textContent+" IST";
  model$("replayPrev").disabled=i===0;
  model$("replayNext").disabled=i===modelReplayCandles.length-1;
  model$("replayStatus").textContent="Candle "+(i+1)+" of "+modelReplayCandles.length+". Indicators use only candles at or before this point; no future candles are included.";
}
function modelShowCandles(candles,mode){
  modelReplaySymbol=state.symbol;modelReplayTimeframe=state.tf;
  modelReplayCandles=(candles||[]).filter(c=>Number.isFinite(c.timestamp||Date.parse(c.time))).map(c=>({...c,timestamp:c.timestamp||Date.parse(c.time)})).sort((a,b)=>a.timestamp-b.timestamp);
  if(!modelReplayCandles.length){state.bars=[];render();modelSetStatus("No verified candles were returned for this request.",true);return;}
  state.replayMode=mode;
  const dates=[...new Set(modelReplayCandles.map(c=>modelIstDate(c.timestamp)))].sort();
  modelReplayGroups={};for(const d of dates)modelReplayGroups[d]=modelReplayCandles.filter(c=>modelIstDate(c.timestamp)===d);
  const today=modelIstDate(Date.now());
  const selectableDates=[...new Set([...dates,today])].sort();
  const dateSelect=model$("replayDate");
  dateSelect.innerHTML=selectableDates.map(d=>'<option value="'+d+'">'+d+(d===today?" · TODAY":"")+'</option>').join("");
  dateSelect.value=dates.includes(today)?today:(dates.at(-1)||today);
  const slider=model$("replaySlider");
  slider.disabled=false;slider.min="0";slider.max=String(modelReplayCandles.length-1);
  model$("replayPlay").disabled=false;
  model$("replayPrev").disabled=false;model$("replayNext").disabled=false;
  modelSetIndex(modelReplayCandles.length-1);
  model$("replayDataStatus").textContent=mode==="historical"?"HISTORICAL UPSTOX DATA":"UPSTOX · LIVE / CACHED";
}
const modelTradePlanCache=new Map();
async function modelLoadTradePlanVariants(symbol,requestId,mainTf,mainData,signal){
 const stateRef=state;
 if(!stateRef.tradePlanBars)stateRef.tradePlanBars={intraday:[],swing:[]};
 stateRef.tradePlanBars={intraday:[],swing:[]};
 const specs=[["intraday","15m"],["swing","1D"]];
 const results=await Promise.allSettled(specs.map(async([kind,tf])=>{
  if(mainTf===tf&&mainData?.candles?.length)return mainData;
  const key=symbol+":"+tf,now=Date.now(),cached=modelTradePlanCache.get(key);
  const ttl=tf==="1D"?6*60*60*1000:60*1000;
  if(cached&&now-cached.at<ttl)return cached.data;
  const local=window.NiftyScopePrivate.getCachedMarket?.(symbol,tf);
  if(local?.candles?.length&&local.fetchedAt&&now-Date.parse(local.fetchedAt)<ttl){modelTradePlanCache.set(key,{at:Date.parse(local.fetchedAt),data:local});return local;}
  const fresh=await window.NiftyScopePrivate.getMarket(symbol,tf,{candlesOnly:true,signal});
  modelTradePlanCache.set(key,{at:Date.now(),data:fresh});
  return fresh;
 }));
 if(requestId!==modelLoadRequestId||stateRef.symbol!==symbol)return;
 for(let i=0;i<specs.length;i++){
  const [kind]=specs[i],result=results[i];
  if(result.status==="fulfilled")stateRef.tradePlanBars[kind]=result.value.candles||[];
 }
 if(typeof window.updateTradePlan==="function")window.updateTradePlan(typeof window.calc==="function"?window.calc():null,typeof window.score==="function"&&typeof window.calc==="function"?window.score(window.calc()):null);
}
function modelStartStream(){
 if(state.replayMode!=="live"||!window.NiftyScopeLive)return;
 window.NiftyScopeLive.start(state.symbol,{
  onStatus:(status,detail)=>{const el=model$("liveStreamState");if(el)el.textContent=status.toUpperCase();const note=model$("liveStreamDetail");if(note)note.textContent=detail||"Waiting for exchange updates";const badge=model$("marketStatus");if(badge)badge.innerHTML="<i></i> "+(status==="connected"?"LIVE STREAM":status==="closed"?"MARKET CLOSED":"STREAM "+status.toUpperCase());},
  onTick:tick=>{if(modelReplayBusy||modelReplaySymbol!==state.symbol||modelReplayTimeframe!==state.tf||tick.symbol!==state.symbol)return false;state.marketAsOf=Math.max(Number(state.marketAsOf)||0,Number(tick.lastTradeTime)||Number(tick.receivedAt)||Date.now());state.liveQuote={lastPrice:tick.lastPrice,previousClose:tick.previousClose,fetchedAt:new Date(tick.receivedAt).toISOString(),timestamp:tick.lastTradeTime};modelReplayCandles=window.NiftyScopeLive.updateBars(modelReplayCandles,state.tf,tick);if(modelReplayCandles.length)modelSetIndex(modelReplayCandles.length-1);const count=model$("liveTickCount");if(count){const n=(Number(count.dataset.count)||0)+1;count.dataset.count=String(n);count.textContent=String(n);}const qty=model$("lastTradeQty");if(qty)qty.textContent=String(tick.lastTradeQty||"—");const time=model$("lastTradeTime");if(time)time.textContent=tick.lastTradeTime?new Date(Number(tick.lastTradeTime)).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata"}):"—";const age=model$("tickAge");if(age)age.textContent="Tick processed just now";return true;},
  onPulse:(tick,meta)=>{if(!meta.newTick&&!modelReplayBusy&&state.replayMode==="live"&&modelReplayCandles.length)modelSetIndex(modelReplayCandles.length-1);const age=model$("tickAge");if(age)age.textContent="Last exchange tick "+Math.max(0,Math.floor((Date.now()-tick.receivedAt)/1000))+"s ago · 1s processing";}
 });
}

// Automatic NSE session lifecycle: data retry, pre-open refresh, live reconnect and post-close refresh.
let modelLifecycleTimer=null,modelRetryTimer=null,modelRetryDelay=15000;
let modelLastSuccessfulLoadAt=0,modelPreOpenRefreshDate="",modelAfterCloseRefreshDate="";
function modelSessionClock(){
 const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date());
 const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
 return {date:modelIstDate(Date.now()),weekday:p.weekday,minute:Number(p.hour)*60+Number(p.minute)};
}
function modelIsTradingDay(clock){
 const holidays=["2026-01-15","2026-01-26","2026-03-03","2026-03-26","2026-03-31","2026-04-03","2026-04-14","2026-05-01","2026-05-28","2026-06-26","2026-09-14","2026-10-02","2026-10-20","2026-11-10","2026-11-24","2026-12-25"];
 return ["Mon","Tue","Wed","Thu","Fri"].includes(clock.weekday)&&!holidays.includes(clock.date);
}
function modelScheduleDataRetry(){
 if(modelRetryTimer||state.replayMode!=="live")return;
 const wait=Math.min(300000,modelRetryDelay);
 modelRetryTimer=setTimeout(()=>{modelRetryTimer=null;if(!modelReplayBusy)modelLoadLatest();},wait);
 modelRetryDelay=Math.min(300000,modelRetryDelay*2);
 const detail=model$("liveStreamDetail");if(detail)detail.textContent="Candle request failed; automatic retry in "+Math.ceil(wait/1000)+" seconds.";
}
function modelAutoLifecycleTick(){
 if(state.replayMode!=="live"||!window.NiftyScopeLive)return;
 const now=Date.now(),clock=modelSessionClock(),tradingDay=modelIsTradingDay(clock);
 if(window.NiftyScopePrivate.isMarketOpen()){
  modelStartStream();
  const feed=window.NiftyScopeLive.getStatus?.()||{};
  const tickAge=feed.lastTickAt?now-feed.lastTickAt:Infinity;
  if(!modelReplayCandles.length&&!modelReplayBusy&&!modelRetryTimer)modelLoadLatest();
  else if(modelReplayCandles.length&&tickAge>120000&&now-modelLastSuccessfulLoadAt>180000&&!modelReplayBusy&&!modelRetryTimer)modelLoadLatest();
  return;
 }
 if(feedStopNeeded()){
  window.NiftyScopeLive.stop();
 }
 // Refresh the previous completed session before the open, then refresh the final
 // current-session candles after the close. Each phase runs once per NSE trading day.
 if(tradingDay&&clock.minute>=540&&clock.minute<555&&modelPreOpenRefreshDate!==clock.date&&!modelReplayBusy&&!modelRetryTimer){
  modelPreOpenRefreshDate=clock.date;modelLoadLatest();
 }else if(tradingDay&&clock.minute>=935&&modelAfterCloseRefreshDate!==clock.date&&!modelReplayBusy&&!modelRetryTimer){
  modelAfterCloseRefreshDate=clock.date;modelLoadLatest();
 }
 function feedStopNeeded(){const s=window.NiftyScopeLive.getStatus?.();return !!s?.connected;}
}
function modelStartMarketLifecycle(){
 if(modelLifecycleTimer)clearInterval(modelLifecycleTimer);
 modelAutoLifecycleTick();
 modelLifecycleTimer=setInterval(modelAutoLifecycleTick,15000);
 document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")modelAutoLifecycleTick();});
}

async function modelLoadLatest(){
  const scrollAnchor=modelCaptureScrollAnchor();
  let tradePlanPromise=Promise.resolve();
  // Re-read the per-browser preference immediately before the first data request.
  // This also covers returning to the page after the browser restored an old tab.
  try{
    const saved=JSON.parse(localStorage.getItem("niftyscope.original.last-selection.v1")||"null");
    if(saved&&typeof saved.symbol==="string"&&/^[A-Z0-9&_-]{1,30}$/.test(saved.symbol))state.symbol=saved.symbol;
    if(saved&&["1m","5m","15m","30m","1h","2h","4h","1D","1W"].includes(saved.tf))state.tf=saved.tf;
  }catch{}
  const symbolInput=model$("symbolInput");if(symbolInput)symbolInput.value=state.symbol;
  document.querySelectorAll("[data-tf]").forEach(b=>b.classList.toggle("selected",b.dataset.tf===state.tf));
  if(modelCurrentLoadController)modelCurrentLoadController.abort();
  const loadController=new AbortController();modelCurrentLoadController=loadController;
  const requestId=++modelLoadRequestId;
  state.tradePlanBars={intraday:[],swing:[]};
  modelReplayBusy=true;
  const button=model$("loadLatestBtn"),top=model$("refreshBtn");
  if(top){top.disabled=true;top.querySelector(".refresh-symbol")?.classList.add("is-refreshing");}
  if(button){button.disabled=true;button.textContent="Loading data…";}
  modelSetStatus("Loading the latest available "+state.symbol+" · "+state.tf+" candles…");
  const connection=model$("connectionText");if(connection)connection.textContent="Loading latest market candles";
  try{
    const requestedSymbol=state.symbol, requestedTf=state.tf;
    // Start the independent WebSocket path before REST candle loading. A REST 429 must not prevent live ticks.
    state.replayMode="live";
    modelStartStream();
    const data=await window.NiftyScopePrivate.getMarket(requestedSymbol,requestedTf,{signal:loadController.signal});
    if(requestId!==modelLoadRequestId)return;
    if(!Array.isArray(data.candles)||data.candles.length<2)throw new Error("Upstox returned no usable completed candles for "+requestedSymbol+" · "+requestedTf+". Automatic retry is enabled.");
    state.marketAsOf=Number(data.marketAsOf)||Date.now();
    let todayRefreshIssue="";
    const today=modelIstDate(Date.now());
    const hasToday=(data.candles||[]).some(c=>modelIstDate(c.timestamp||Date.parse(c.time))===today);
    // If cache/history stops before today, make a date-pinned request for today's completed session.
    if(!hasToday){
      try{
        const todaysHistory=await window.NiftyScopePrivate.getHistoricalMarket(requestedSymbol,requestedTf,today,{signal:loadController.signal});
        if(requestId!==modelLoadRequestId)return;
        const merged=new Map([...(data.candles||[]),...(todaysHistory.candles||[])].map(c=>[Number(c.timestamp||Date.parse(c.time)),c]));
        data.candles=[...merged.values()].sort((a,b)=>Number(a.timestamp||Date.parse(a.time))-Number(b.timestamp||Date.parse(b.time)));
        const marketOpen=window.NiftyScopePrivate.isMarketOpen();
        const duration=modelDuration[requestedTf]||60000;
        data.candles=data.candles.filter(c=>{
          const stamp=Number(c.timestamp)||Date.parse(c.time);
          return stamp+duration<=state.marketAsOf||(requestedTf==="1D"&&!marketOpen&&modelIstDate(stamp)===today);
        });
        data.latestCandleTime=data.candles.at(-1)?.time||data.latestCandleTime;
        const confirmedToday=data.candles.some(c=>modelIstDate(Number(c.timestamp||Date.parse(c.time)))===today);
        if(confirmedToday){data.dataQuality="UPSTOX TODAY HISTORICAL REFRESH";data.latestCandleTime=data.candles.at(-1)?.time||data.latestCandleTime;data.cached=false;}
        else todayRefreshIssue="Upstox historical request returned no candles dated "+today+".";
      }catch(refreshError){todayRefreshIssue=refreshError?.message||"Today's historical refresh failed.";}
    }
    tradePlanPromise=modelLoadTradePlanVariants(requestedSymbol,requestId,requestedTf,data,loadController.signal).catch(e=>console.warn("Trade plan data unavailable:",e?.message||e));
    if(data.symbol)state.symbol=data.symbol;
    // Keep the independently running live stream while candles and indicators refresh.
    state.liveQuote=data.quote||null;
    modelShowCandles(data.candles,"live");
    const source=data.dataQuality|| (data.cached?"CACHED DATA":"UPSTOX DATA");
    const latestCandle=data.candles.at(-1);const latestDate=latestCandle?modelIstDate(latestCandle.timestamp||Date.parse(latestCandle.time)):"unknown";modelSetStatus(source+" · "+data.symbol+" · "+state.tf+" · latest candle "+new Date(data.latestCandleTime||latestCandle?.time||data.fetchedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})+" IST."+(latestDate!==today?" · TODAY DATA NOT CONFIRMED"+(todayRefreshIssue?" · "+todayRefreshIssue:""):""));
    const connection=model$("connectionText");if(connection)connection.textContent=source+" · "+data.candles.length+" candles loaded";
    const priceStatus=model$("priceDataStatus");if(priceStatus)priceStatus.textContent=source;
    modelLastSuccessfulLoadAt=Date.now();if(modelRetryTimer){clearTimeout(modelRetryTimer);modelRetryTimer=null;}const usingCachedData=Boolean(data.cached)||String(data.dataQuality||"").includes("CACHED");if(usingCachedData)modelScheduleDataRetry();else modelRetryDelay=15000;
    const sessionClock=modelSessionClock();if(todayRefreshIssue)modelScheduleDataRetry();if(sessionClock.minute>=935&&modelIsTradingDay(sessionClock)&&requestedTf!=="1W"&&latestDate!==sessionClock.date){modelAfterCloseRefreshDate="";modelScheduleDataRetry();const detail=model$("liveStreamDetail");if(detail)detail.textContent="Waiting for Upstox to publish today’s completed candles; automatic retry is active.";}else if(sessionClock.minute>=935)modelAfterCloseRefreshDate=sessionClock.date;if(sessionClock.minute>=540&&sessionClock.minute<555)modelPreOpenRefreshDate=sessionClock.date;
    // WebSocket status is owned by modelStartStream onStatus; do not overwrite it with a generic HTTP-data status.
  }catch(e){if(requestId===modelLoadRequestId&&e?.name!=="AbortError"){const cooldownMatch=String(e?.message||"").match(/for (\d+) seconds/);if(/rate limit/i.test(String(e?.message||""))&&cooldownMatch)modelRetryDelay=Math.max(modelRetryDelay,Number(cooldownMatch[1])*1000);const hasExistingCandles=modelReplayCandles.length>0&&modelReplaySymbol===state.symbol&&modelReplayTimeframe===state.tf;if(!hasExistingCandles){state.bars=[];render();}modelSetStatus((hasExistingCandles?"Refresh failed; retaining existing chart and live connection: ":"Live data unavailable: ")+e.message,!hasExistingCandles);const status=model$("marketStatus");if(status)status.innerHTML="<i></i> "+(hasExistingCandles?"LIVE FEED RETAINED":"UPSTOX UNAVAILABLE");const priceStatus=model$("priceDataStatus");if(priceStatus&&!hasExistingCandles)priceStatus.textContent="DATA UNAVAILABLE";const connection=model$("connectionText");if(connection)connection.textContent=e.message;modelScheduleDataRetry();}}
  finally{if(requestId===modelLoadRequestId){modelCurrentLoadController=null;modelReplayBusy=false;if(button){button.disabled=false;button.textContent="Refresh live data";}if(top){top.disabled=false;top.querySelector(".refresh-symbol")?.classList.remove("is-refreshing");}modelRestoreScrollAnchor(scrollAnchor);tradePlanPromise.finally(()=>modelRestoreScrollAnchor(scrollAnchor));}}
}
async function modelLoadHistorical(){
  if(modelReplayBusy)return;
  const date=model$("historyDate").value,time=model$("historyTime").value||"15:29";
  if(!date){modelSetStatus("Choose a trading date first.",true);return;}
  modelReplayBusy=true;window.NiftyScopeLive?.stop();const button=model$("loadHistoryBtn");button.disabled=true;button.textContent="Loading…";
  try{
    const data=await window.NiftyScopePrivate.getHistoricalMarket(state.symbol,state.tf,date);
    const target=Date.parse(date+"T"+time+":00+05:30");
    const duration=modelDuration[state.tf]||60000;
    const eligible=data.candles.filter(c=>c.timestamp+duration<=target).slice(-1000);
    if(!eligible.length)throw new Error("No completed candles exist at or before "+time+" IST on "+date+".");
    modelShowCandles(eligible,"historical");
    modelSetStatus("Historical snapshot · "+data.symbol+" · "+date+" "+time+" IST · "+eligible.length+" completed candles available. Calculations exclude all later candles.");
    const status=model$("marketStatus");if(status)status.innerHTML="<i></i> HISTORICAL REPLAY";
  }catch(e){state.bars=[];render();modelSetStatus("Historical data unavailable: "+e.message,true);}
  finally{modelReplayBusy=false;button.disabled=false;button.textContent="Load requested date";}
}
function modelPauseLiveForReplay(){
 if(state.replayMode!=="live")return;
 window.NiftyScopeLive?.stop();state.replayMode="replay";
 modelSetStatus("Live stream paused for candle replay. Move through prior candles without the slider jumping forward; choose Return to live when ready.");
 const badge=model$("replayDataStatus");if(badge)badge.textContent="REPLAY · LIVE STREAM PAUSED";
 const stream=model$("liveStreamState");if(stream)stream.textContent="PAUSED FOR REPLAY";
}
model$("replaySlider").addEventListener("input",e=>{if(Number(e.target.value)<modelReplayCandles.length-1)modelPauseLiveForReplay();modelSetIndex(e.target.value);});
model$("replayPrev").addEventListener("click",()=>{modelPauseLiveForReplay();modelSetIndex(Number(model$("replaySlider").value)-1);});
model$("replayNext").addEventListener("click",()=>{modelPauseLiveForReplay();modelSetIndex(Number(model$("replaySlider").value)+1);});
model$("replayDate").addEventListener("change",async e=>{
 const selected=e.target.value,group=modelReplayGroups[selected];
 const isToday=selected===modelIstDate(Date.now());
 modelPauseLiveForReplay();
 // TODAY must always be refreshed from Upstox; local groups may contain stale/partial live candles.
 if(group?.length&&!isToday){modelShowCandles(group,"replay");return;}
 if(modelReplayBusy)return;
 const requestId=++modelLoadRequestId;modelReplayBusy=true;
 const dateSelect=model$("replayDate");dateSelect.disabled=true;
 modelSetStatus("Loading "+selected+" candles for "+state.symbol+" · "+state.tf+"…");
 try{
  const data=await window.NiftyScopePrivate.getHistoricalMarket(state.symbol,state.tf,selected,{forceRefresh:true});
  if(requestId!==modelLoadRequestId)return;
  const requested=(data.candles||[]).filter(c=>modelIstDate(c.timestamp||Date.parse(c.time))===selected);
  if(!requested.length)throw new Error("Upstox returned no candles dated "+selected+" for "+state.symbol+" · "+state.tf+". The selected date remains available; check the Upstox response and instrument availability.");
  modelShowCandles(requested,"historical");
  modelSetStatus("Loaded "+selected+" · "+requested.length+" candles. Move the slider to inspect earlier candles without future data.");
 }catch(err){modelSetStatus("Could not load "+selected+": "+(err?.message||"historical data unavailable"),true);}
 finally{modelReplayBusy=false;dateSelect.disabled=false;}
});
model$("loadHistoryBtn").addEventListener("click",modelLoadHistorical);
const historyToggle=model$("historyToggleBtn"),historyFields=model$("replayHistoryFields");
historyToggle?.addEventListener("click",()=>{const open=historyToggle.getAttribute("aria-expanded")!=="true";historyToggle.setAttribute("aria-expanded",String(open));historyToggle.textContent=open?"⌃ Hide date & time options":"⌄ Choose a specific date & time";historyFields?.classList.toggle("hidden",!open);historyFields?.setAttribute("aria-hidden",String(!open));historyFields?.querySelectorAll("input,button").forEach(el=>{if(el.id!=="loadLatestBtn")el.disabled=!open;});if(open&&!model$("historyDate").value)model$("historyDate").value=modelIstDate(Date.now());});
model$("loadLatestBtn").addEventListener("click",modelLoadLatest);
model$("resumeLiveBtn")?.addEventListener("click",modelLoadLatest);
model$("refreshBtn").onclick=modelLoadLatest;
model$("symbolInput").addEventListener("change",()=>{const sym=model$("symbolInput").value.trim().toUpperCase();if(sym){state.symbol=sym;modelLoadLatest();}});
model$("symbolInput").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();const sym=e.target.value.trim().toUpperCase();if(sym){state.symbol=sym;modelLoadLatest();}}});
// Timeframe changes are loaded by the single handler in live.js.
model$("historyDate").value=modelIstDate(Date.now());
model$("replayPlay").onclick=()=>{
  if(modelReplayTimer){clearInterval(modelReplayTimer);modelReplayTimer=null;model$("replayPlay").textContent="Play";return;}
  model$("replayPlay").textContent="Pause";
  modelReplayTimer=setInterval(()=>{const n=Number(model$("replaySlider").value)+1;if(n>=modelReplayCandles.length){clearInterval(modelReplayTimer);modelReplayTimer=null;model$("replayPlay").textContent="Play";return;}modelSetIndex(n);},500);
};
modelLoadLatest();
modelStartMarketLifecycle();

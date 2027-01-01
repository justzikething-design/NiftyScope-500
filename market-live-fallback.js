/* D1-first live data with a secure Upstox WebSocket fallback.
   The browser never receives the Upstox access token. WebSocket ticks are provisional
   and remain visibly distinguished from D1-persisted quotes/candles. */
(()=>{
 const $=id=>document.getElementById(id);
 let activeSymbol="",streamSymbol="",timer=null,lastTickKey="",lastQuoteAt=0,checking=false;
 const freshMs=120000;
 function paint(state,detail){
  const a=$("liveStreamState"),b=$("liveStreamDetail"),c=$("tickAge"),d=$("connectionText");
  if(a){a.textContent=state;a.classList.toggle("muted",state!=="LIVE · WEBSOCKET");}
  if(b)b.textContent=detail;
  if(c)c.textContent=detail;
  if(d)d.textContent=detail;
 }
 function emit(tick,source){
  const symbol=String(tick.symbol||activeSymbol).toUpperCase();
  const at=Number(tick.lastTradeTime)||Number(tick.receivedAt)||Date.parse(tick.timestamp)||Date.now();
  const key=[symbol,tick.lastPrice,at,source].join("|");
  if(key===lastTickKey)return;lastTickKey=key;
  window.dispatchEvent(new CustomEvent("niftyscope:live-tick",{detail:{...tick,symbol,lastTradeTime:at,receivedAt:at,source}}));
  const price=$("lastPrice");if(price&&Number(tick.lastPrice)>0)price.textContent="₹"+Number(tick.lastPrice).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
  const change=$("priceChange");if(change&&Number(tick.previousClose)>0){const pct=(Number(tick.lastPrice)/Number(tick.previousClose)-1)*100;change.textContent=(pct>=0?"+":"")+pct.toFixed(2)+"% · "+(source==="Upstox WebSocket"?"PROVISIONAL":"D1");change.className=pct>=0?"positive":"negative";}
 }
 async function check(){
  if(checking||!window.NiftyScopePrivate)return;checking=true;
  try{
   const symbol=String($("symbolInput")?.value||"RELIANCE").trim().toUpperCase();
   if(!symbol)return;
   if(symbol!==activeSymbol){activeSymbol=symbol;streamSymbol="";lastTickKey="";try{window.NiftyScopeLive?.stop();}catch{}}
   if(!window.NiftyScopePrivate.isMarketOpen()){
    if(streamSymbol){window.NiftyScopeLive?.stop();streamSymbol="";}
    paint("MARKET CLOSED","NSE session closed · waiting for next market session");return;
   }
   const response=await fetch("/api/market/quotes?symbols="+encodeURIComponent(symbol),{headers:{Accept:"application/json"},cache:"no-store"});
   const body=await response.json().catch(()=>({}));
   const quote=body?.quotes?.[symbol];
   const received=Date.parse(quote?.receivedAt||"");
   const isFresh=response.ok&&body.status==="ok"&&quote&&Number.isFinite(received)&&Date.now()-received<=freshMs&&Number(quote.lastPrice)>0;
   if(isFresh){
    if(streamSymbol){window.NiftyScopeLive?.stop();streamSymbol="";}
    const tick={...quote,lastTradeTime:Date.parse(quote.timestamp)||received,receivedAt:received,lastTradeQty:0};
    emit(tick,"Cloudflare D1 live_quotes");
    paint("LIVE · D1","Fresh D1 quote · "+symbol+" · received "+new Date(received).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata"})+" IST");
   }else{
    const reason=!response.ok?"D1 quote endpoint unavailable":!quote?"No fresh D1 quote": "D1 quote older than 120 seconds";
    if(streamSymbol!==symbol){
     streamSymbol=symbol;
     paint("SWITCHING TO WEBSOCKET",reason+" · requesting secure Upstox fallback");
     window.NiftyScopeLive?.start(symbol,{
      onTick:tick=>{emit(tick,"Upstox WebSocket");paint("LIVE · WEBSOCKET","Live Upstox WebSocket tick · "+symbol+" · provisional until stored in D1");},
      onStatus:(status,detail)=>{if(status==="connected")paint("LIVE · WEBSOCKET","Upstox WebSocket connected · "+symbol+" · "+detail);else if(status==="closed")paint("MARKET CLOSED",detail);else paint("WEBSOCKET "+status.toUpperCase(),detail);}
     });
    }else{
     const ws=window.NiftyScopeLive?.getStatus?.();
     if(ws?.lastTick&&Date.now()-ws.lastTick<15000)paint("LIVE · WEBSOCKET","Live Upstox WebSocket tick · "+symbol+" · provisional until stored in D1");
     else paint("WEBSOCKET FALLBACK",reason+" · waiting for an exchange tick");
    }
   }
  }catch(error){paint("LIVE DATA CHECK FAILED",String(error?.message||error));}
  finally{checking=false;}
 }
 function start(){if(timer)clearInterval(timer);check();timer=setInterval(()=>{if(document.visibilityState==="visible")check();},15000);}
 document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")check();});
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
})();
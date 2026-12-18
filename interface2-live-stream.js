/* Shared Upstox Market Data Feed V3 client. The one-time socket URL is issued server-side; the access token never enters browser code. */
(()=>{
 let socket=null,activeSymbol="",manual=false,retryTimer=null,retryDelay=1000,pulseTimer=null,sessionTimer=null,firstTickTimer=null,latest=null,lastDelivered=null,handlers={onTick:null,onStatus:null},instrumentKey="";
 function status(s,detail=""){handlers.onStatus?.(s,detail);}
 function fields(bytes){
  const out=[];let i=0;
  const varint=()=>{let n=0n,shift=0n,b;do{if(i>=bytes.length)throw new Error("Truncated protobuf varint");b=bytes[i++];n|=BigInt(b&127)<<shift;shift+=7n;}while(b&128);return Number(n);};
  while(i<bytes.length){const tag=varint(),field=tag>>>3,wire=tag&7;if(!field)break;
   if(wire===0)out.push({field,wire,value:varint()});
   else if(wire===1){if(i+8>bytes.length)break;out.push({field,wire,value:new DataView(bytes.buffer,bytes.byteOffset+i,8).getFloat64(0,true)});i+=8;}
   else if(wire===2){const len=varint(),end=Math.min(bytes.length,i+len);out.push({field,wire,bytes:bytes.subarray(i,end)});i=end;}
   else if(wire===5){if(i+4>bytes.length)break;out.push({field,wire,value:new DataView(bytes.buffer,bytes.byteOffset+i,4).getFloat32(0,true)});i+=4;}
   else throw new Error("Unsupported protobuf wire type "+wire);
  }return out;
 }
 function decodeLtpc(bytes){
  const o={};for(const f of fields(bytes)){
   if(f.field===1&&f.wire===1)o.lastPrice=f.value;
   if(f.field===2&&f.wire===0)o.lastTradeTime=f.value;
   if(f.field===3&&f.wire===0)o.lastTradeQty=f.value;
   if(f.field===4&&f.wire===1)o.previousClose=f.value;
  }return o;
 }
 function decodeFeed(bytes){
  let result=null;
  for(const f of fields(bytes))if(f.field===1&&f.wire===2){result=decodeLtpc(f.bytes);break;}
  return result;
 }
 function decodeResponse(bytes){
  const out=[];for(const f of fields(bytes)){
   if(f.field!==2||f.wire!==2)continue;
   const entry=fields(f.bytes);let key="",feed=null;
   for(const e of entry){if(e.field===1&&e.wire===2)key=new TextDecoder().decode(e.bytes);if(e.field===2&&e.wire===2)feed=decodeFeed(e.bytes);}
   if(key&&feed?.lastPrice>0)out.push({instrumentKey:key,...feed});
  }return out;
 }
 async function open(){
  if(manual||!activeSymbol)return;
  status("authorizing","Requesting a secure Upstox stream URL");
  try{
   const ins=await window.NiftyScopePrivate.getInstrument(activeSymbol);instrumentKey=ins.instrument_key;
   const r=await fetch("/api/upstox/authorize",{headers:{accept:"application/json"},cache:"no-store"});
   const auth=await r.json();if(auth.code==="MARKET_CLOSED"){status("closed",auth.error||"Market closed");return;}if(!r.ok)throw new Error(auth.error||"Feed authorization failed");
   await new Promise((resolve,reject)=>{
    socket=new WebSocket(auth.url);socket.binaryType="arraybuffer";
    const timeout=setTimeout(()=>{try{socket?.close();}catch{}reject(new Error("WebSocket connection timed out"));},12000);
    socket.onopen=()=>{clearTimeout(timeout);retryDelay=1000;socket.send(JSON.stringify({guid:"niftyscope-"+Date.now(),method:"sub",data:{mode:"ltpc",instrumentKeys:[instrumentKey]}}));status("subscribing","WebSocket connected; waiting for the first exchange tick");firstTickTimer=setTimeout(()=>{if(socket&&socket.readyState===1&&!latest){status("no-ticks","Socket opened but no valid exchange tick arrived; reconnecting");socket.close();}},15000);resolve();};
    socket.onmessage=async ev=>{try{const buffer=ev.data instanceof Blob?await ev.data.arrayBuffer():ev.data;for(const q of decodeResponse(new Uint8Array(buffer))){if(q.instrumentKey!==instrumentKey)continue;latest={...q,symbol:activeSymbol,receivedAt:Date.now(),source:"Upstox WebSocket"};if(firstTickTimer){clearTimeout(firstTickTimer);firstTickTimer=null;}status("connected","Receiving live Upstox exchange ticks");}}catch(e){status("decode-error",e.message);}};
    socket.onerror=()=>{clearTimeout(timeout);status("error","WebSocket transport error");};
    socket.onclose=()=>{clearTimeout(timeout);if(firstTickTimer){clearTimeout(firstTickTimer);firstTickTimer=null;}socket=null;if(!manual){status("reconnecting","Stream disconnected; retrying automatically");schedule();}};
   });
  }catch(e){status("reconnecting",e.message);schedule();}
 }
 function schedule(){if(manual||retryTimer)return;retryTimer=setTimeout(()=>{retryTimer=null;retryDelay=Math.min(30000,retryDelay*2);open();},retryDelay);}
 function stop(){manual=true;if(retryTimer)clearTimeout(retryTimer);retryTimer=null;if(firstTickTimer)clearTimeout(firstTickTimer);firstTickTimer=null;if(pulseTimer)clearInterval(pulseTimer);pulseTimer=null;if(sessionTimer)clearInterval(sessionTimer);sessionTimer=null;if(socket){const s=socket;socket=null;s.close();}latest=null;lastDelivered=null;}
 function start(symbol,callbacks={}){
  const sym=String(symbol||"").trim().toUpperCase();if(!sym)return;
  if(activeSymbol===sym&&socket&&socket.readyState<=1){handlers=callbacks;return;}
  stop();manual=false;activeSymbol=sym;handlers=callbacks;retryDelay=1000;
  if(window.NiftyScopePrivate.isMarketOpen())open();else status("closed","Waiting for the next NSE market session");
  pulseTimer=setInterval(()=>{if(!latest)return;const newTick=latest!==lastDelivered;if(newTick){lastDelivered=latest;handlers.onTick?.(latest);}handlers.onPulse?.(latest,{newTick,at:Date.now()});},1000);
  sessionTimer=setInterval(()=>{if(manual)return;if(window.NiftyScopePrivate.isMarketOpen()){if(!socket||socket.readyState>1)open();}else if(socket){socket.close();status("closed","NSE market session ended");}},60000);
 }
 const durations={"1m":60000,"2m":120000,"3m":180000,"5m":300000,"10m":600000,"15m":900000,"30m":1800000,"1h":3600000,"2h":7200000,"4h":14400000};
 function updateBars(bars,timeframe,tick){
  const duration=durations[timeframe];if(!duration||!Array.isArray(bars)||!bars.length)return bars||[];
  const ts=Number(tick.lastTradeTime)||Number(tick.receivedAt);if(!Number.isFinite(ts))return bars;
  const day=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(ts));
  const session=Date.parse(day+"T09:15:00+05:30");if(ts<session)return bars;
  const bucket=session+Math.floor((ts-session)/duration)*duration;const out=bars.slice();const last=out[out.length-1];
  const lastTs=Number(last.timestamp)||Date.parse(last.time);if(lastTs>bucket)return bars;
  const px=Number(tick.lastPrice);if(!(px>0))return bars;const qty=Number(tick.lastTradeQty)||0;
  if(lastTs===bucket){out[out.length-1]={...last,high:Math.max(last.high,px),low:Math.min(last.low,px),close:px,volume:last.volume==null?null:Number(last.volume)+qty,forming:true};}
  else{out.push({time:new Date(bucket).toISOString(),timestamp:bucket,open:px,high:px,low:px,close:px,volume:qty||null,forming:true});}
  return out.slice(-500);
 }
 window.NiftyScopeLive={start,stop,updateBars,getStatus:()=>({symbol:activeSymbol,connected:!!socket&&socket.readyState===1,lastTick:latest?.receivedAt||null})};
})();
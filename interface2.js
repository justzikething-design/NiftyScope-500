let STOCKS=[["RELIANCE","Reliance Industries Ltd."],["HDFCBANK","HDFC Bank Ltd."],["ICICIBANK","ICICI Bank Ltd."],["INFY","Infosys Ltd."],["TCS","Tata Consultancy Services"],["SBIN","State Bank of India"],["BHARTIARTL","Bharti Airtel Ltd."],["ITC","ITC Ltd."],["LT","Larsen & Toubro Ltd."],["AXISBANK","Axis Bank Ltd."],["TATAMOTORS","Tata Motors Ltd."],["MARUTI","Maruti Suzuki India Ltd."],["SUNPHARMA","Sun Pharmaceutical Industries"],["BAJFINANCE","Bajaj Finance Ltd."],["KOTAKBANK","Kotak Mahindra Bank Ltd."]];
const SCANNER_TARGET=100,SCANNER_PRICE_CEILING=1000;
const ALIGNMENT_SYMBOLS=["RELIANCE","HDFCBANK","ICICIBANK","INFY","TCS","SBIN","BHARTIARTL","ITC","LT","AXISBANK","TATAMOTORS","MARUTI","SUNPHARMA","BAJFINANCE","KOTAKBANK","HINDUNILVR","HCLTECH","WIPRO","ASIANPAINT","NTPC"];
const rememberedSymbol=(()=>{try{return localStorage.getItem("niftyscope-last-symbol")||"RELIANCE"}catch{return "RELIANCE"}})();
const rememberedTf=(()=>{try{return localStorage.getItem("niftyscope-last-timeframe")||"1m"}catch{return "1m"}})();
const state={symbol:rememberedSymbol,tf:rememberedTf,filter:"all",bars:[],liveConnected:false,liveQuote:null};
const $=id=>document.getElementById(id);
function sma(a,n){return a.length<n?null:a.slice(-n).reduce((s,x)=>s+x,0)/n}
function emaSeries(a,n){let k=2/(n+1),out=[],v=a[0];for(let i=0;i<a.length;i++){v=i===0?a[i]:a[i]*k+v*(1-k);out.push(v)}return out}
function rsi(a,n=14){if(a.length<=n)return null;let g=0,l=0;for(let i=a.length-n;i<a.length;i++){let d=a[i]-a[i-1];if(d>0)g+=d;else l-=d}let ag=g/n,al=l/n;return al===0?100:100-100/(1+ag/al)}
function atr(b,n=14){if(b.length<=n)return null;let tr=[];for(let i=1;i<b.length;i++)tr.push(Math.max(b[i].high-b[i].low,Math.abs(b[i].high-b[i-1].close),Math.abs(b[i].low-b[i-1].close)));return sma(tr,n)}
function macd(a){let f=emaSeries(a,12),s=emaSeries(a,26),m=f.map((v,i)=>v-s[i]),aligned=m.slice(25),sig=emaSeries(aligned,9);return {line:m.at(-1),signal:sig.at(-1),hist:aligned.at(-1)-sig.at(-1),histPrevious:aligned.at(-2)-sig.at(-2)}}
function adx(b,n=14){if(b.length<2*n+2)return null;let trs=[],pdm=[],mdm=[];for(let i=1;i<b.length;i++){let up=b[i].high-b[i-1].high,down=b[i-1].low-b[i].low;trs.push(Math.max(b[i].high-b[i].low,Math.abs(b[i].high-b[i-1].close),Math.abs(b[i].low-b[i-1].close)));pdm.push(up>down&&up>0?up:0);mdm.push(down>up&&down>0?down:0)}let tr=sma(trs,n),p=sma(pdm,n),m=sma(mdm,n);if(!tr)return null;let dx=100*Math.abs(100*p/tr-100*m/tr)/(100*p/tr+100*m/tr||1);return dx}
function calc(){const b=state.bars;if(!Array.isArray(b)||b.length<2)return null;const c=b.map(x=>x.close),last=b.at(-1),prev=b.at(-2),e20=emaSeries(c,20),e50=emaSeries(c,50),r=rsi(c),a=atr(b),m=macd(c),d=adx(b),avgVol=sma(b.map(x=>x.volume),20),rv=last.volume/avgVol,mid=sma(c,20),sd=Math.sqrt(c.slice(-20).reduce((s,x)=>s+(x-mid)**2,0)/20),upper=mid+2*sd,lower=mid-2*sd;
const indicators=[
{name:"EMA 20",value:e20.at(-1),cat:"trend",reading:last.close>e20.at(-1)?"Buy":"Sell",desc:"Price relative to short-term trend"},
{name:"EMA 50",value:e50.at(-1),cat:"trend",reading:last.close>e50.at(-1)?"Buy":"Sell",desc:"Price relative to medium-term trend"},
{name:"SMA 20",value:sma(c,20),cat:"trend",reading:last.close>sma(c,20)?"Buy":"Sell",desc:"20-period average price"},
{name:"SMA 50",value:sma(c,50),cat:"trend",reading:last.close>sma(c,50)?"Buy":"Sell",desc:"50-period average price"},
{name:"RSI (14)",value:r,cat:"momentum",reading:r<30?"Buy":r>70?"Sell":r>=50?"Buy":"Sell",desc:r<30?"Oversold zone":r>70?"Overbought zone":"Momentum midpoint"},
{name:"MACD histogram",value:m.hist,cat:"momentum",reading:m.hist>0?"Buy":"Sell",desc:"MACD momentum vs signal line"},
{name:"ADX (14)",value:d,cat:"momentum",reading:d>25?"Buy":"Neutral",desc:d>25?"Trend strength elevated":"Trend strength not established"},
{name:"ATR (14)",value:a,cat:"volatility",reading:"Context",desc:"Average true range; not directional"},
{name:"Bollinger %B",value:(last.close-lower)/(upper-lower),cat:"volatility",reading:last.close<lower?"Buy":last.close>upper?"Sell":"Neutral",desc:"Close position within 20-period bands"},
{name:"Relative volume",value:rv,cat:"volume",reading:rv>1.5?"Buy":rv<.7?"Sell":"Neutral",desc:"Latest volume vs 20-bar average"},
{name:"OBV trend",value:obvSlope(b),cat:"volume",reading:obvSlope(b)>0?"Buy":"Sell",desc:"Recent on-balance volume direction"}
];return {b,last,prev,e20,e50,r,a,m,d,rv,indicators,mid,upper,lower}}
function obvSlope(b){let o=0,arr=[];for(let i=1;i<b.length;i++){o+=Math.sign(b[i].close-b[i-1].close)*b[i].volume;arr.push(o)}return arr.at(-1)-arr.at(-11)}
function score(x){let groups={trend:0,momentum:0,participation:0,structure:0};let counts={trend:0,momentum:0,participation:0,structure:0};for(let q of x.indicators){let g=q.cat==="trend"?"trend":q.cat==="momentum"?"momentum":q.cat==="volume"?"participation":null;if(!g||!["Buy","Sell"].includes(q.reading))continue;groups[g]+=q.reading==="Buy"?1:-1;counts[g]++}let close=x.last.close,trend=50+(groups.trend/(counts.trend||1))*38,momentum=50+(groups.momentum/(counts.momentum||1))*35,participation=50+(groups.participation/(counts.participation||1))*28,structure=close>x.e50.at(-1)?68:38;let overall=Math.round(trend*.34+momentum*.25+participation*.18+structure*.23);return {trend:clamp(trend),momentum:clamp(momentum),participation:clamp(participation),structure,overall}}
function extensionRisk(x){
 const av=Number(x.a)||0,close=Number(x.last.close),ema=Number(x.e20.at(-1)),distance=av>0?Math.abs(close-ema)/av:0,r=Number(x.r);
 let risk=Math.min(45,Math.max(0,(distance-.8)*22));
 if(Number.isFinite(r))risk+=r>75?Math.min(25,(r-75)*1.25):r<25?Math.min(25,(25-r)*1.25):0;
 const hist=Number(x.m.hist),prior=Number(x.m.histPrevious??hist);
 if(Number.isFinite(hist)&&Math.sign(hist)===Math.sign(prior)&&Math.abs(hist)<Math.abs(prior))risk+=15;
 const range=Number(x.last.high)-Number(x.last.low),body=Math.abs(Number(x.last.close)-Number(x.last.open));
 if(range>0&&body/range<.25&&distance>1)risk+=10;
 return clamp(risk);
}
function scoreDifference(x){
 const s=score(x),extension=extensionRisk(x);
 return {trend:s.trend,extension,reading:extension>=65?"HIGH EXTENSION · RETRACEMENT RISK":extension>=40?"EXTENDED · WAIT FOR PULLBACK":s.trend>=65?"TREND STRONG · CONTINUATION BIAS":"TREND NOT CLEAR"};
}

function clamp(n){return Math.max(0,Math.min(100,Math.round(n)))}
const tradePlanData=new Map();
let tradePlanRequest=0;
function renderTradePlanVariant(profile,bars,liveQuote=null){
 const el=$("tradePlan"+(profile==="intraday"?"Intraday":"Swing"));
 if(!el)return;
 const cfg=profile==="intraday"?{tf:"5m",label:"INTRADAY · 5M",minBars:65,maxRisk:2.2,minRoom:1.2,targets:[1,1.5,2],buffer:.2,minStop:.65,hold:"Same session"}:{tf:"2h",label:"2–5 DAYS · 2H",minBars:65,maxRisk:3.5,minRoom:1.8,targets:[1.5,2,3],buffer:.3,minStop:1,hold:"2–5 trading days"};
 const empty=(title,reason)=>{el.innerHTML='<div class="trade-plan-empty"><b>'+title+'</b><span>'+reason+'</span></div>';};
 if(!Array.isArray(bars)||bars.length<cfg.minBars){empty("INSUFFICIENT DATA","Need at least "+cfg.minBars+" completed "+cfg.tf+" candles. Refresh market data to calculate this plan.");return;}
 const clean=bars.filter(z=>[z.open,z.high,z.low,z.close].every(v=>Number.isFinite(Number(v))));
 if(clean.length<cfg.minBars){empty("INSUFFICIENT DATA","Not enough valid completed candles for "+cfg.tf+".");return;}
 const closes=clean.map(z=>Number(z.close)),livePrice=Number(liveQuote?.lastPrice),isLive=liveQuote&&!liveQuote.cached&&Number.isFinite(livePrice)&&livePrice>0,entry=isLive?livePrice:closes.at(-1),a=atr(clean,14);
 const trend=independentTrend(clean).signal;
 if(!Number.isFinite(a)||a<=0||!["BUY","SELL"].includes(trend)){empty("NO DIRECTIONAL SETUP","The "+cfg.tf+" trend is MIXED or INSUFFICIENT. No forced entry, stop or target is shown.");return;}
 const bullish=trend==="BUY",side=trend,lookback=clean.slice(-83,-3),pivots=[];
 for(let i=3;i<lookback.length-3;i++){
  const p=lookback[i],prior=lookback.slice(i-3,i),next=lookback.slice(i+1,i+4);
  if(prior.every(z=>p.low<=z.low)&&next.every(z=>p.low<z.low))pivots.push({type:"LOW",price:p.low});
  if(prior.every(z=>p.high>=z.high)&&next.every(z=>p.high>z.high))pivots.push({type:"HIGH",price:p.high});
 }
 const supports=pivots.filter(p=>p.type==="LOW"&&p.price<entry).sort((x,y)=>y.price-x.price);
 const resistances=pivots.filter(p=>p.type==="HIGH"&&p.price>entry).sort((x,y)=>x.price-y.price);
 const pivot=bullish?supports[0]:resistances[0],obstacle=bullish?resistances[0]:supports[0];
 if(!pivot){empty("NO CONFIRMED SWING","No confirmed protective swing exists. Wait for price structure rather than inventing a stop.");return;}
 const buffer=Math.max(a*cfg.buffer,entry*.0005),stop=bullish?Math.min(pivot.price-buffer,entry-a*cfg.minStop):Math.max(pivot.price+buffer,entry+a*cfg.minStop);
 const risk=Math.abs(entry-stop),riskAtr=risk/a;
 if(!Number.isFinite(risk)||risk<=0||riskAtr>cfg.maxRisk){empty("STOP TOO WIDE","Structural stop needs "+riskAtr.toFixed(2)+" ATR; "+profile+" limit is "+cfg.maxRisk+" ATR. Skip rather than tighten the stop.");return;}
 const room=obstacle?(bullish?obstacle.price-entry:entry-obstacle.price):Infinity,clear=a*.2,roomR=(room-clear)/risk;
 if(obstacle&&roomR<cfg.minRoom){empty("INSUFFICIENT TARGET ROOM","Nearest opposing swing leaves only "+Math.max(0,roomR).toFixed(2)+"R after clearance; minimum is "+cfg.minRoom+"R.");return;}
 const targets=cfg.targets.filter(r=>r<=roomR+1e-9);
 if(!targets.length){empty("NO CLEAN TARGET","No target remains before the nearest confirmed opposing swing.");return;}
 const money=v=>"₹"+Number(v).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
 el.innerHTML='<div class="trade-plan-head"><span class="trade-plan-side '+(bullish?"buy":"sell")+'">'+side+' BIAS</span><small>'+cfg.label+' · '+cfg.hold+'</small></div>'+
 '<div class="trade-plan-grid"><div><span>ENTRY REFERENCE</span><b>'+money(entry)+'</b><small>'+(isLive?'Live Upstox LTP':'Latest completed '+cfg.tf+' close')+'</small></div>'+
 '<div><span>STRUCTURAL STOP</span><b class="plan-stop">'+money(stop)+'</b><small>Confirmed swing ± ATR buffer</small></div>'+
 '<div><span>RISK / SHARE</span><b>'+money(risk)+'</b><small>'+(risk/entry*100).toFixed(2)+'% · '+riskAtr.toFixed(2)+' ATR</small></div>'+
 '<div><span>ATR (14)</span><b>'+money(a)+'</b><small>Volatility unit · '+cfg.tf+'</small></div></div>'+
 '<div class="trade-targets">'+targets.map((r,i)=>'<div><span>TP'+(i+1)+' · '+r+'R</span><b>'+money(bullish?entry+r*risk:entry-r*risk)+'</b><small>'+(i===targets.length-1?"Final target":"Scale-out candidate")+'</small></div>').join("")+'</div>'+
 '<p class="trade-plan-note">Method: confirmed 3-left / 3-right swing stop with '+cfg.buffer+' ATR buffer; minimum stop '+cfg.minStop+' ATR; reject risk above '+cfg.maxRisk+' ATR. Targets are R-multiples and are suppressed when the next opposing swing leaves insufficient room. Reference levels only; allow for gaps, slippage and charges.</p>';
}
let tradePlanLiveQuote=null;
function updateTradePlan(){
 const intraday=tradePlanData.get("5m"),swing=tradePlanData.get("2h");
 if(state.replayMode==="historical"||state.replayMode==="replay"){
  renderTradePlanVariant("intraday",state.tf==="5m"?state.bars:null,null);
  renderTradePlanVariant("swing",state.tf==="2h"?state.bars:null,null);
  return;
 }
 renderTradePlanVariant("intraday",intraday?.candles||null,tradePlanLiveQuote);
 renderTradePlanVariant("swing",swing?.candles||null,tradePlanLiveQuote);
}
async function loadTradePlanVariants(symbol=state.symbol){
 const request=++tradePlanRequest;
 try{
  const quote=await window.NiftyScopePrivate.getQuote(symbol);
  if(request===tradePlanRequest&&symbol===state.symbol)tradePlanLiveQuote=quote;
 }catch{if(request===tradePlanRequest&&symbol===state.symbol)tradePlanLiveQuote=null;}
 for(const tf of ["5m","2h"]){
  try{
   const cached=window.NiftyScopePrivate?.getCachedMarket(symbol,tf);
   const age=cached?.fetchedAt?Date.now()-Date.parse(cached.fetchedAt):Infinity;
   const data=cached?.candles?.length&&age<300000?cached:await window.NiftyScopePrivate.getMarket(symbol,tf);
   if(request===tradePlanRequest&&symbol===state.symbol)tradePlanData.set(tf,data);
  }catch(e){if(request===tradePlanRequest&&symbol===state.symbol)tradePlanData.delete(tf);}
 }
 if(request===tradePlanRequest&&symbol===state.symbol)updateTradePlan();
}
function signal(s){return s>=75?"STRONG BUY":s>=60?"BUY BIAS":s>=43?"NEUTRAL":s>=25?"SELL BIAS":"STRONG SELL"}
function fmt(n){return n==null?"—":Number(n).toFixed(2)}
function drawChart(x){let cv=$("priceChart"),ctx=cv.getContext("2d"),w=cv.clientWidth,h=190,dpr=window.devicePixelRatio||1;cv.width=w*dpr;cv.height=h*dpr;ctx.scale(dpr,dpr);ctx.clearRect(0,0,w,h);let b=x.b.slice(-75),vals=b.map(z=>z.close),min=Math.min(...vals)*.995,max=Math.max(...vals)*1.005,py=v=>h-15-(v-min)/(max-min)*(h-30),px=i=>8+i*(w-16)/(b.length-1);ctx.strokeStyle="#243146";ctx.lineWidth=1;for(let j=0;j<4;j++){let y=12+j*(h-24)/3;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke()}let e20=emaSeries(x.b.map(z=>z.close),20).slice(-75),e50=emaSeries(x.b.map(z=>z.close),50).slice(-75);function line(arr,color,width){ctx.beginPath();arr.forEach((v,i)=>i?ctx.lineTo(px(i),py(v)):ctx.moveTo(px(i),py(v)));ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()}line(vals,"#d4e2f4",1.7);line(e20,"#5dd6e8",1.4);line(e50,"#b58aff",1.2);ctx.fillStyle="#8795aa";ctx.font="9px DM Mono";ctx.fillText("₹"+Math.round(max),4,10);ctx.fillText("₹"+Math.round(min),4,h-2)}
const ALIGNMENT_TFS=["5m","15m","30m","1h","2h","4h","1D","1W"];
let alignmentRequest=0;
const alignmentCache=new Map(),alignmentInflight=new Map();
function independentTrend(bars){
 // Trend alignment is a trend-state reading, not a fresh breakout detector.
 if(!Array.isArray(bars))return {signal:"INSUFFICIENT",reason:"NO_CANDLES"};
 const clean=bars.filter(z=>[z.close,z.high,z.low].every(v=>Number.isFinite(Number(v))&&Number(v)>0)).sort((a,b)=>(Date.parse(a.time||a.timestamp)||0)-(Date.parse(b.time||b.timestamp)||0));
 if(clean.length<50)return {signal:"INSUFFICIENT",reason:"NEED_50_COMPLETED_CANDLES",count:clean.length};
 const c=clean.map(z=>Number(z.close)),last=c.at(-1),e20=emaSeries(c,20),e50=emaSeries(c,50),fast=e20.at(-1),slow=e50.at(-1),fastPrior=e20.at(-6),slowPrior=e50.at(-6);
 if(![last,fast,slow,fastPrior,slowPrior].every(Number.isFinite))return {signal:"INSUFFICIENT",reason:"INVALID_INDICATORS"};
 const rising=fast>fastPrior&&slow>=slowPrior,falling=fast<fastPrior&&slow<=slowPrior;
 const bullish=last>fast&&fast>slow&&rising;
 const bearish=last<fast&&fast<slow&&falling;
 return {signal:bullish?"BUY":bearish?"SELL":"MIXED",close:last,ema20:fast,ema50:slow,ema20Slope:fast-fastPrior,ema50Slope:slow-slowPrior,count:clean.length};
}
function paintAlignment(values){
 const box=$("alignment");if(!box)return;
 box.innerHTML=ALIGNMENT_TFS.map(tf=>{
  const v=values.get(tf),signal=v?.signal||"INSUFFICIENT",cls=signal==="BUY"?"align-buy":signal==="SELL"?"align-sell":"";
  return '<div class="align-cell"><span>'+tf.toUpperCase()+'</span><b class="'+cls+'">'+signal+'</b></div>';
 }).join("");
 const counts=["BUY","SELL","MIXED","INSUFFICIENT"].map(k=>k+" "+[...values.values()].filter(v=>v.signal===k).length).join(" · ");
 const note=box.parentElement?.querySelector(".method-note");
 if(note)note.textContent="Alignment: "+counts+". BUY/SELL require price vs EMA20/EMA50, EMA20 slope and a recent range break. MIXED = conditions disagree. INSUFFICIENT = not enough candles. Each timeframe is independent of chart selection.";
}
async function renderIndependentTrendAlignment(){
 const box=$("alignment");if(!box)return;
 const symbol=state.symbol,req=++alignmentRequest,now=Date.now(),values=new Map(),pending=[];
 for(const tf of ALIGNMENT_TFS){
  const key=symbol+"|"+tf,cached=alignmentCache.get(key);
  if(cached&&now-cached.at<300000){values.set(tf,cached.value);continue;}
  const local=window.NiftyScopePrivate?.getCachedMarket(symbol,tf);
  if(local?.candles?.length){const value=independentTrend(local.candles),at=Date.parse(local.fetchedAt)||0;values.set(tf,value);alignmentCache.set(key,{value,at});if(now-at<300000)continue;}
  pending.push(tf);
 }
 paintAlignment(values);
 await Promise.all(pending.map(async tf=>{
  const key=symbol+"|"+tf;
  try{
   let task=alignmentInflight.get(key);
   if(!task){task=window.NiftyScopePrivate.getMarket(symbol,tf).then(data=>{const value=independentTrend(data.candles);alignmentCache.set(key,{value,at:Date.now()});return value;});alignmentInflight.set(key,task);}
   values.set(tf,await task);
  }catch{values.set(tf,{signal:"INSUFFICIENT"});}
  finally{alignmentInflight.delete(key);}
 }));
 if(req===alignmentRequest&&symbol===state.symbol)paintAlignment(values);
}function render(){let x=calc();if(!x){$("lastPrice").textContent="—";$("priceChange").textContent="Select cached candles";$("scoreValue").textContent="—";$("overallSignal").textContent="AWAITING REPLAY";$("outlookTitle").textContent="No replay data loaded";$("outlookText").textContent="Choose a cached date and candle position below to calculate a historical snapshot.";["trend","momentum","participation","structure"].forEach(k=>{$(k+"Score").textContent="—";$(k+"Bar").style.width="0%";});$("indicatorRows").innerHTML="";$("contributionList").innerHTML="";$("levels").innerHTML="";updateTradePlan(null,null);return;}let s=score(x),sig=signal(s.overall),positive=x.last.close>=x.prev.close;updateTradePlan(x,s); $("companyName").textContent=(STOCKS.find(z=>z[0]===state.symbol)||[state.symbol,state.symbol])[1];$("priceTitle").textContent=state.symbol+" · "+state.tf.toUpperCase();$("lastPrice").textContent="₹"+fmt(x.last.close);$("priceChange").innerHTML=(positive?"+":"")+(((x.last.close/x.prev.close)-1)*100).toFixed(2)+"% <small>replay</small>";$("priceChange").className=positive?"positive":"negative";$("scoreValue").textContent=s.overall;$("scoreRing").style.background="conic-gradient("+(s.overall>=60?"var(--green)":s.overall>=43?"var(--amber)":"var(--red)")+" 0 "+s.overall+"%,#263348 "+s.overall+"% 100%)";$("overallSignal").textContent=sig;$("overallSignal").className="signal-pill "+(s.overall>=60?"buy":s.overall<43?"sell":"neutral");$("outlookTitle").textContent=s.overall>=60?"Constructive technical backdrop":s.overall<43?"Weak technical backdrop":"Mixed / consolidating";$("outlookText").textContent="Composite built from trend, momentum, participation and price-structure modules. Not a probability forecast.";const diff=scoreDifference(x),diffBox=$("scoreDifference");if(diffBox)diffBox.innerHTML="<div><span>TREND STRENGTH</span><b>"+diff.trend+"/100</b></div><div><span>EXTENSION / RETRACEMENT RISK</span><b>"+diff.extension+"/100</b></div><div class=\"score-diff-net\"><span>INTERPRETATION</span><b>"+diff.reading+"</b></div><small>Trend strength measures directional force. Extension risk measures stretch from EMA20 relative to ATR, with momentum and candle-shape warnings. It is not a reversal prediction.</small>";for(let [k,v] of Object.entries({trend:s.trend,momentum:s.momentum,participation:s.participation,structure:s.structure})){ $(k+"Score").textContent=v;$(k+"Bar").style.width=v+"%";$(k+"Bar").style.background=v>=60?"var(--green)":v<43?"var(--red)":"var(--amber)"}$("rsiValue").textContent=fmt(x.r);$("rsiState").textContent=x.r>70?"Momentum: overbought":x.r<30?"Momentum: oversold":x.r>=50?"Momentum: positive":"Momentum: negative";$("adxValue").textContent=fmt(x.d);$("adxState").textContent=x.d>25?"Trend strength: elevated":"Trend strength: not established";$("atrValue").textContent="ATR(14) · ₹"+fmt(x.a);$("volRegime").textContent=x.a/x.last.close>.025?"HIGH":x.a/x.last.close<.01?"LOW":"NORMAL";$("relVolume").textContent=fmt(x.rv)+"×";$("contributionList").innerHTML=[["Trend",s.trend],["Momentum",s.momentum],["Participation",s.participation],["Structure",s.structure]].map(([n,v])=>'<div class="contribution"><span>'+n+'</span><div class="bar"><i style="width:'+v+'%;background:'+(v>=60?"var(--green)":v<43?"var(--red)":"var(--amber)")+'"></i></div><b>'+v+'</b></div>').join("");$("indicatorRows").innerHTML=x.indicators.filter(q=>state.filter==="all"||q.cat===state.filter).map(q=>'<tr><td>'+q.name+'</td><td>'+fmt(q.value)+'</td><td><span class="reading '+(q.reading==="Buy"?"buy":q.reading==="Sell"?"sell":"neutral")+'">'+q.reading+'</span></td><td>'+q.desc+'</td></tr>').join("");let hi=Math.max(...x.b.slice(-25).map(z=>z.high)),lo=Math.min(...x.b.slice(-25).map(z=>z.low)),p=(hi+lo+x.last.close)/3;$("levels").innerHTML=[["R2",p+(hi-lo)*.5],["R1",2*p-lo],["PIVOT",p],["S1",2*p-hi],["S2",p-(hi-lo)*.5]].map(([n,v])=>'<div class="level"><span>'+n+'</span><b>₹'+fmt(v)+'</b></div>').join("");drawChart(x)}
function model1StartLiveStream(){
 const status=$("connectionText"),market=$("marketStatus");
 if(!window.NiftyScopeLive||!window.NiftyScopePrivate)return;
 if(!window.NiftyScopePrivate.isMarketOpen()){
  window.NiftyScopeLive.stop();
  if(status)status.textContent="NSE market closed · showing latest completed candles; live stream resumes next session.";
  if(market)market.textContent="MARKET CLOSED · HISTORICAL DATA";
  return;
 }
 window.NiftyScopeLive.start(state.symbol,{
  onStatus:(value,detail)=>{
   if(status)status.textContent=value==="connected"?"Live Upstox WebSocket · receiving exchange ticks":(detail||("Upstox stream "+value));
   if(market)market.textContent=value==="connected"?"WEBSOCKET LIVE":"STREAM "+String(value).toUpperCase();
  },
  onTick:tick=>{
   state.liveQuote=tick;
   state.bars=window.NiftyScopeLive.updateBars(state.bars,state.tf,tick);
   render();
   const asOf=$("asOf");
   if(asOf)asOf.textContent="Live exchange tick: "+new Date(tick.receivedAt).toLocaleTimeString("en-IN",{timeZone:"Asia/Kolkata"})+" IST";
  }
 });
}
async function model1LoadLatest(options={}) {
 const request=++modelMarketLoadSequence,symbol=state.symbol,timeframe=state.tf;
 const refresh=$("refreshBtn"),status=$("calcStatus"),asOf=$("asOf"),market=$("marketStatus");
 if(refresh){refresh.disabled=true;refresh.classList.add("is-loading");}
 if(status)status.textContent="FETCHING "+symbol+" · "+timeframe.toUpperCase();
 const visibleStatus=$("connectionText");if(visibleStatus)visibleStatus.textContent="Fetching "+symbol+" "+timeframe.toUpperCase()+" candles from Upstox…";
 if(asOf)asOf.textContent="Requesting completed candles from Upstox…";
 if(market)market.textContent="CONNECTING";
 try {
  const data=await window.NiftyScopePrivate.getMarket(symbol,timeframe,{force:!!options.force});
  if(request!==modelMarketLoadSequence||symbol!==state.symbol||timeframe!==state.tf)return;
  if(!Array.isArray(data.candles)||data.candles.length<2)throw new Error("Upstox returned no usable completed candles.");
  state.bars=data.candles;
  render();
  model1StartLiveStream();
  const count=data.candles.length,latest=data.latestCandleTime||data.candles.at(-1)?.time||"";
  if(status)status.textContent=(data.dataQuality||data.source||"DATA READY")+" · "+count+" CANDLES";
  if(asOf)asOf.textContent="Latest candle: "+(latest?new Date(latest).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}):"time unavailable")+" IST";
  if(market)market.textContent=data.marketSession==="open"?"NSE LIVE SESSION":(data.cached?"CACHED DATA":"LATEST MARKET DATA");
  if(visibleStatus)visibleStatus.textContent="Data loaded · "+count+" candles · "+(data.dataQuality||data.source||"Upstox")+" · score recalculated.";
  return data;
 } catch(e) {
  if(request!==modelMarketLoadSequence||symbol!==state.symbol||timeframe!==state.tf)return;
  const cached=window.NiftyScopePrivate.getCachedMarket(symbol,timeframe);
  if(cached?.candles?.length>=2){
   state.bars=cached.candles;render();model1StartLiveStream();
   if(status)status.textContent="CACHED FALLBACK · "+cached.candles.length+" CANDLES";
   if(asOf)asOf.textContent="Refresh failed: "+(e?.message||"unknown error");
   if(market)market.textContent="CACHED · NOT LIVE";
   if(visibleStatus)visibleStatus.textContent="Using saved candles because Upstox refresh failed: "+(e?.message||"unknown error");
  } else {
   state.bars=[];render();
   if(status)status.textContent="DATA UNAVAILABLE";
   if(asOf)asOf.textContent=e?.message||"Unable to fetch market data.";
   if(market)market.textContent="UPSTOX ERROR";
   if(visibleStatus)visibleStatus.textContent="Market data error: "+(e?.message||"Unable to fetch candles. Check Upstox access token and API response.");
  }
  throw e;
 } finally {
  if(request===modelMarketLoadSequence&&refresh){refresh.disabled=false;refresh.classList.remove("is-loading");}
 }
}
let modelMarketLoadSequence=0;
function choose(sym){state.symbol=sym;renderIndependentTrendAlignment();try{localStorage.setItem("niftyscope-last-symbol",sym)}catch{}state.bars=[];$("symbolInput").value=sym;$("symbolSuggestions").classList.add("hidden");render();if(typeof model1LoadLatest==="function")model1LoadLatest();loadTradePlanVariants(sym)}
let modelStockSearchSequence=0,modelStockSearchTimer=null;
function positionModelSuggestions(){const box=$("symbolSuggestions"),anchor=$("symbolInput");if(!box||!anchor||box.classList.contains("hidden"))return;const r=anchor.getBoundingClientRect(),vv=window.visualViewport,viewTop=vv?vv.offsetTop:0,viewHeight=vv?vv.height:window.innerHeight,viewBottom=viewTop+viewHeight,gap=8;const below=Math.max(0,viewBottom-r.bottom-gap),above=Math.max(0,r.top-viewTop-gap);const openAbove=below<180&&above>below;const maxHeight=Math.max(100,Math.min(420,(openAbove?above:below)-gap));box.style.position="fixed";box.style.left=Math.max(8,Math.min(r.left,window.innerWidth-Math.max(r.width,220)-8))+"px";box.style.width=Math.min(Math.max(r.width,220),window.innerWidth-16)+"px";box.style.right="auto";box.style.top=openAbove?"auto":(r.bottom+gap)+"px";box.style.bottom=openAbove?(window.innerHeight-r.top+gap)+"px":"auto";box.style.maxHeight=maxHeight+"px";box.style.overflowY="auto";box.style.zIndex="99999";}
function paintModelSuggestions(list){const box=$("symbolSuggestions");box.innerHTML=list.map(x=>'<button data-symbol="'+x[0]+'"><b>'+x[0]+'</b><small>'+x[1]+' · '+(x[2]?"NIFTY 500":"NSE LISTED")+'</small></button>').join("");box.classList.toggle("hidden",!list.length);if(list.length)positionModelSuggestions();}
async function suggestions(q){const query=String(q||"").trim(),seq=++modelStockSearchSequence;const local=STOCKS.filter(x=>x[0].includes(query.toUpperCase())||x[1].toLowerCase().includes(query.toLowerCase())).slice(0,10);paintModelSuggestions(local);if(query.length<2||!window.NiftyScopePrivate?.searchStocks)return;clearTimeout(modelStockSearchTimer);modelStockSearchTimer=setTimeout(async()=>{try{const remote=await window.NiftyScopePrivate.searchStocks(query);if(seq!==modelStockSearchSequence||$("symbolInput").value.trim()!==query)return;const members=new Set(STOCKS.filter(x=>x[2]).map(x=>x[0])),seen=new Set(local.map(x=>x[0]));paintModelSuggestions(local.concat(remote.filter(x=>!seen.has(x.symbol)).map(x=>[x.symbol,x.name,members.has(x.symbol)])).slice(0,12));}catch{}},250);}
window.addEventListener("resize",positionModelSuggestions);window.addEventListener("scroll",positionModelSuggestions,true);window.visualViewport?.addEventListener("resize",positionModelSuggestions);window.visualViewport?.addEventListener("scroll",positionModelSuggestions);$("symbolInput").addEventListener("input",e=>suggestions(e.target.value));$("symbolInput").addEventListener("focus",e=>suggestions(e.target.value));$("symbolSuggestions").addEventListener("click",e=>{let b=e.target.closest("[data-symbol]");if(b)choose(b.dataset.symbol)});$("symbolDrop").onclick=()=>suggestions($("symbolInput").value);$("timeframes").addEventListener("click",e=>{let b=e.target.closest("[data-tf]");if(!b)return;state.tf=b.dataset.tf;try{localStorage.setItem("niftyscope-last-timeframe",state.tf)}catch{}document.querySelectorAll("[data-tf]").forEach(x=>x.classList.toggle("selected",x===b));state.bars=[];render();restoreOpportunitySnapshot(state.tf);if(typeof model1LoadLatest==="function")model1LoadLatest()});document.querySelectorAll(".filter").forEach(b=>b.onclick=()=>{state.filter=b.dataset.filter;document.querySelectorAll(".filter").forEach(x=>x.classList.toggle("active",x===b));render()});$("refreshBtn").onclick=()=>{model1LoadLatest({force:true}).catch(()=>{});};window.addEventListener("resize",()=>{const x=calc();if(x)drawChart(x);});$("symbolInput").value=state.symbol;document.querySelectorAll("[data-tf]").forEach(x=>x.classList.toggle("selected",x.dataset.tf===state.tf));state.bars=[];render();model1LoadLatest().catch(()=>{});


async function loadModelStockDirectory(){try{const index=await window.NiftyScopePrivate.getUniverse();STOCKS=index.stocks.map(x=>[x.symbol,x.name||x.symbol,true]);const el=$("universeStatus");if(el)el.textContent=index.stocks.length+" official Nifty 500 constituents · type any other NSE stock to search Upstox";}catch(e){const el=$("universeStatus");if(el)el.textContent="Nifty 500 list unavailable: "+e.message;}}
loadModelStockDirectory();renderIndependentTrendAlignment();loadTradePlanVariants(state.symbol);
// Interface 03 uses isolated Upstox live and historical data via replay.js; calculations are kept within Model Lab.



const SCANNER_CACHE_KEY="niftyscope-model3-opportunities-v3-verified-universe";
let scannerRunSequence=0;
function scannerCacheKey(tf){return SCANNER_CACHE_KEY+"-"+String(tf||"1m");}
function renderOpportunityResults(results,meta={}){
 const rows=$("opportunityRows"),count=$("scannerCount"),status=$("scannerStatus");
 if(!rows)return;
 const directionalScore=x=>x.signal==="SELL"?100-Number(x.score):Number(x.score);
 const sorted=[...(results||[])].filter(x=>x.signal==="BUY"||x.signal==="SELL").sort((a,b)=>directionalScore(b)-directionalScore(a)).slice(0,20);
 rows.innerHTML=sorted.length?sorted.map(x=>{
  const f=x.factors||{},parts=[["Trend",f.trend],["Momentum",f.momentum],["Structure",f.structure],["Participation",f.participation],["Strength",f.trendStrength]];
  const breakdown=parts.map(([name,value])=>name+" "+(Number.isFinite(Number(value))?Math.round(Number(value)):"—")).join(" · ");
  const alignment=x.alignment||{};
  const alignmentText=ALIGNMENT_TFS.map(tf=>tf+":"+((alignment[tf]&&alignment[tf].signal)||"UNAVAILABLE")).join(" · ");
  const alignedCount=ALIGNMENT_TFS.filter(tf=>alignment[tf]?.signal===x.signal).length,unavailableCount=ALIGNMENT_TFS.filter(tf=>["UNAVAILABLE","NOT CHECKED","INSUFFICIENT"].includes(alignment[tf]?.signal)).length;
  return '<tr><td><button class="scanner-symbol" data-symbol="'+x.symbol+'">'+x.symbol+'</button></td><td>₹'+Number(x.price).toLocaleString("en-IN",{maximumFractionDigits:2})+'</td><td class="'+(x.signal==="BUY"?"scanner-buy":"scanner-sell")+'">'+x.signal+'</td><td class="scanner-score">'+x.score+'/100</td><td>'+Number(x.rv||0).toFixed(2)+'×</td><td class="scanner-alignment"><b>'+alignedCount+'/8 aligned with '+x.signal+(unavailableCount?" · "+unavailableCount+" not verified":"")+'</b><small>'+alignmentText+'</small></td><td>'+x.why+'<small class="scanner-factor-breakdown">'+breakdown+'</small></td></tr>';
 }).join(""):'<tr><td colspan="7">No actionable BUY/SELL candidates passed the selected timeframe scoring rules. Review the scan diagnostics above.</td></tr>';
 if(count)count.textContent=sorted.length+" actionable BUY/SELL"+(meta.unavailable!=null?" · "+meta.unavailable+" unavailable":"");
 if(status)status.textContent=meta.status||"Last "+(meta.timeframe||state.tf)+" scan · "+(meta.savedAt?new Date(meta.savedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}):"time unavailable");
}
function restoreOpportunitySnapshot(tf=state.tf){
 try{const saved=JSON.parse(localStorage.getItem(scannerCacheKey(tf))||"null");if(saved&&Array.isArray(saved.results)&&saved.results.length)renderOpportunityResults(saved.results,{timeframe:tf,savedAt:saved.savedAt,status:"Showing saved "+tf+" scan · "+new Date(saved.savedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})+" IST · "+saved.results.length+" stocks"});else renderOpportunityResults([],{timeframe:tf,status:"No "+tf+" scan saved yet · Select Scan stocks to rank this timeframe"});}
 catch{renderOpportunityResults([],{timeframe:tf,status:"No saved scan for "+tf+" yet"});}
}

// Opportunity ranking follows the timeframe currently selected above the chart.
// Each timeframe has its own saved snapshot; switching timeframe restores the saved scan and never starts a new scan.
async function scannerEvaluate(symbol,data,scanTf){
 const response=await fetch("/api/model/scan",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({symbol,timeframe:scanTf,candles:data.candles||[]})});
 const result=await response.json().catch(()=>({error:"Invalid scoring response"}));
 if(!response.ok)throw new Error(result.error||"Server-side scoring failed");
 return result;
}
async function scanModelOpportunities(){
 const scanTf=state.tf,runId=++scannerRunSequence,btn=$("scanOpportunitiesBtn"),status=$("scannerStatus"),rows=$("opportunityRows"),market=window.NiftyScopePrivate;
 if(!market?.getScannerUniverse||!market?.getScannerQuotes){if(status)status.textContent="Scanner stopped: verified Nifty 500 batch-quote service is unavailable.";return;}
 if(typeof market.isMarketOpen==="function"&&!market.isMarketOpen()){
  restoreOpportunitySnapshot(scanTf);
  if(status)status.textContent="NSE market closed · no live Upstox calls made. Showing the last saved scan; run a fresh scan during market hours.";
  return;
 }
 if(btn){btn.disabled=true;btn.textContent="Loading 500-stock universe…";}
 if(rows)rows.innerHTML='<tr><td colspan="7">Loading the verified Nifty 500 universe and one batched live-quote snapshot…</td></tr>';
 const failures=[],results=[];let done=0,quoteEligible=0,quoteAvailable=0,aboveCap=0;
 try{
  const universe=await market.getScannerUniverse();
  const stocks=(universe.stocks||[]).filter(x=>x.symbol&&x.instrumentKey);
  if(Number(universe.count)!==500||stocks.length!==500)throw new Error("Verified Nifty 500 directory returned "+stocks.length+" mapped stocks; exactly 500 are required. No partial or hardcoded list will be substituted.");
  if(status)status.textContent="Stage 1/3 · requesting one live quote batch for all 500 verified Nifty 500 instruments…";
  if(btn)btn.textContent="Checking 500 live quotes…";
  const quotes=await market.getScannerQuotes(stocks);
  quoteAvailable=Object.keys(quotes||{}).length;
  const eligible=stocks.map(stock=>({...stock,quote:quotes[stock.symbol]}))
   .filter(x=>x.quote&&Number.isFinite(Number(x.quote.lastPrice))&&Number(x.quote.lastPrice)>0&&Number(x.quote.lastPrice)<=SCANNER_PRICE_CEILING)
   .sort((a,b)=>(Number(b.quote.turnover)||0)-(Number(a.quote.turnover)||0));
  quoteEligible=eligible.length;
  aboveCap=stocks.filter(x=>quotes[x.symbol]&&Number(quotes[x.symbol].lastPrice)>SCANNER_PRICE_CEILING).length;
  if(!quoteEligible)throw new Error("No verified live Nifty 500 quotes at or below ₹"+SCANNER_PRICE_CEILING+" were returned. No higher-priced or unverified stocks were substituted.");
  const candidates=eligible.slice(0,SCANNER_TARGET);
  if(rows)rows.innerHTML='<tr><td colspan="7">Stage 2/3 · scoring '+candidates.length+' of '+quoteEligible+' live-quoted stocks at or below ₹'+SCANNER_PRICE_CEILING+'…</td></tr>';
  if(status)status.textContent="Stage 2/3 · "+quoteEligible+" Nifty 500 stocks under ₹"+SCANNER_PRICE_CEILING+" · scoring "+candidates.length+" highest-turnover eligible stocks…";
  if(btn)btn.textContent="Scoring 0/"+candidates.length;
  const scanCacheTtl={"1m":60000,"5m":300000,"15m":900000,"30m":1800000,"1h":3600000,"2h":7200000,"4h":14400000,"1D":86400000,"1W":604800000}[scanTf]||60000;
  const worker=async stock=>{
   try{
    const cached=market.getCachedMarket(stock.symbol,scanTf),cacheAge=cached?.fetchedAt?Date.now()-Date.parse(cached.fetchedAt):Infinity;
    const data=cached?.candles?.length>=50&&cacheAge>=0&&cacheAge<scanCacheTtl
     ?cached
     :await market.getMarket(stock.symbol,scanTf,{instrumentKey:stock.instrumentKey});
    if(!Array.isArray(data.candles)||data.candles.length<50)throw new Error("Only "+(data.candles?.length||0)+" completed "+scanTf+" candles; 50 are required for a reliable score.");
    const value=await scannerEvaluate(stock.symbol,data,scanTf);
    if(!value||!value.symbol)throw new Error("Scoring endpoint returned an invalid result.");
    value.price=Number(stock.quote.lastPrice);
    value.quoteTimestamp=stock.quote.timestamp||null;
    value.turnover=Number(stock.quote.turnover)||0;
    // Main scanning never launches extra REST calls for alignment. It uses fresh local
    // snapshots only; the separate alignment button performs a deliberate full check.
    const readings={};
    for(const tf of ALIGNMENT_TFS){
     const aligned=market.getCachedMarket(stock.symbol,tf),age=aligned?.fetchedAt?Date.now()-Date.parse(aligned.fetchedAt):Infinity;
     const ttl={"5m":300000,"15m":900000,"30m":1800000,"1h":3600000,"2h":7200000,"4h":14400000,"1D":86400000,"1W":604800000}[tf]||60000;
     if(aligned?.candles?.length>=50&&age>=0&&age<ttl)readings[tf]=independentTrend(aligned.candles);
     else readings[tf]={signal:"NOT CHECKED",reason:"No recent local snapshot; use Find trend-aligned stocks for a full check."};
    }
    value.alignment=readings;
    results.push(value);
   }catch(e){failures.push(stock.symbol+": "+(e?.message||"data unavailable"));}
   finally{
    done++;
    if(runId===scannerRunSequence){
     if(status)status.textContent="Stage 2/3 · "+done+"/"+candidates.length+" scored · "+results.filter(x=>x.signal==="BUY"||x.signal==="SELL").length+" actionable BUY/SELL · "+failures.length+" data issues";
     if(btn)btn.textContent="Scoring "+done+"/"+candidates.length;
    }
   }
  };
  // The private-data client serializes upstream requests and applies a 1.2s minimum
  // start gap. Two workers keep scoring responsive without sending concurrent bursts.
  for(let i=0;i<candidates.length;i+=2){
   await Promise.all(candidates.slice(i,i+2).map(worker));
   if(runId!==scannerRunSequence)return;
   // Scanner-only pacing: keep two candle requests in flight at a time and
   // briefly yield between batches. This must never queue/block chart requests.
   if(i+2<candidates.length)await new Promise(resolve=>setTimeout(resolve,250));
  }
  if(runId!==scannerRunSequence)return;
  const actionable=results.filter(x=>x.signal==="BUY"||x.signal==="SELL")
   .sort((x,y)=>(y.signal==="SELL"?100-y.score:y.score)-(x.signal==="SELL"?100-x.score:x.score)).slice(0,20);
  const savedAt=new Date().toISOString(),snapshot={
   savedAt,timeframe:scanTf,universe:"VERIFIED_NIFTY500_LIVE_QUOTES",universeCount:stocks.length,
   priceCap:SCANNER_PRICE_CEILING,target:SCANNER_TARGET,quoteAvailable,quoteEligible,selected:candidates.length,
   scored:results.length,actionable:actionable.length,results:actionable,aboveCap,
   quoteUnavailable:Math.max(0,stocks.length-quoteAvailable),unavailable:failures.length,
   failures:failures.slice(0,20)
  };
  try{localStorage.setItem(scannerCacheKey(scanTf),JSON.stringify(snapshot));}catch{}
  const notActionable=results.length-actionable.length,firstFailure=failures[0]||"";
  const summary="Scan complete · verified Nifty 500: "+stocks.length+" · live quotes: "+quoteAvailable+" · ≤₹"+SCANNER_PRICE_CEILING+": "+quoteEligible+" (target "+SCANNER_TARGET+") · deeply scored: "+results.length+"/"+candidates.length+" · BUY/SELL: "+actionable.length+" · above cap: "+aboveCap+" · quote missing: "+snapshot.quoteUnavailable+" · candle/scoring issues: "+failures.length+" · WATCH: "+notActionable+(firstFailure?" · first issue: "+firstFailure:"");
  renderOpportunityResults(actionable,{timeframe:scanTf,savedAt,unavailable:failures.length,scored:results.length,status:summary});
  const countEl=$("scannerCount");if(countEl)countEl.textContent=actionable.length+" actionable BUY/SELL · "+results.length+" scored";
 }catch(e){
  if(runId===scannerRunSequence){
   if(status)status.textContent="Nifty 500 scanner not completed: "+(e?.message||"Unknown error");
   if(rows)rows.innerHTML='<tr><td colspan="7">Scan not completed: '+String(e?.message||"Unknown error").replace(/[<>]/g,"")+'</td></tr>';
  }
 }finally{if(runId===scannerRunSequence&&btn){btn.disabled=false;btn.textContent="↻ Scan 100 stocks (≤ ₹1,000)";}}
}
const scanButton=$("scanOpportunitiesBtn");
restoreOpportunitySnapshot(state.tf);
if(scanButton)scanButton.addEventListener("click",scanModelOpportunities);
const opportunityRows=$("opportunityRows");
if(opportunityRows)opportunityRows.addEventListener("click",e=>{const b=e.target.closest("[data-symbol]");if(b)choose(b.dataset.symbol);});
async function scanTrendAlignedStocks(){
 const btn=$("scanAlignedBtn"),rows=$("alignedRows"),status=$("alignedStatus");
 if(!btn||!rows||!status||!window.NiftyScopePrivate)return;
 const run=++alignedScanRun;btn.disabled=true;btn.textContent="Checking alignment…";
 let alignmentTargets=ALIGNMENT_SYMBOLS;
 try{const saved=JSON.parse(localStorage.getItem(scannerCacheKey(state.tf))||"null"),symbols=(saved?.results||[]).map(x=>x.symbol).filter(Boolean);if(symbols.length)alignmentTargets=[...new Set(symbols)].slice(0,20);}catch{}
 rows.innerHTML='<tr><td colspan="5">Checking '+alignmentTargets.length+' '+(alignmentTargets===ALIGNMENT_SYMBOLS?"watchlist stocks":"top scanner results")+' across 5m, 15m, 30m, 1h, 2h, 4h, 1D and 1W…</td></tr>';
 const found=[],failures=[];let done=0;
 const worker=async symbol=>{
  const readings={};
  for(const tf of ALIGNMENT_TFS){
   try{
    const cached=window.NiftyScopePrivate.getCachedMarket(symbol,tf);
    const age=cached?.fetchedAt?Date.now()-Date.parse(cached.fetchedAt):Infinity;
    const data=cached?.candles?.length&&age<900000?cached:await window.NiftyScopePrivate.getMarket(symbol,tf);
    readings[tf]=independentTrend(data.candles).signal;
   }catch{readings[tf]="INSUFFICIENT";}
  }
  const buys=ALIGNMENT_TFS.filter(tf=>readings[tf]==="BUY"),sells=ALIGNMENT_TFS.filter(tf=>readings[tf]==="SELL");
  const direction=buys.length>=sells.length?"BUY":"SELL",aligned=direction==="BUY"?buys:sells,opposing=direction==="BUY"?sells:buys;
  const mandatory=["30m","2h"].every(tf=>readings[tf]===direction);
  if(aligned.length>=5&&mandatory&&opposing.length<=1)found.push({symbol,direction,aligned,opposing,readings});
  done++;
  if(run===alignedScanRun)status.textContent="Checking "+(alignmentTargets===ALIGNMENT_SYMBOLS?"watchlist":"scanner results")+" · "+done+"/"+alignmentTargets.length+" · "+found.length+" aligned so far";
 };
 try{
  for(let i=0;i<alignmentTargets.length;i+=2)await Promise.all(alignmentTargets.slice(i,i+2).map(worker));
  if(run!==alignedScanRun)return;
  found.sort((a,b)=>b.aligned.length-a.aligned.length||a.opposing.length-b.opposing.length);
  rows.innerHTML=found.length?found.map(x=>'<tr><td><button class="scanner-symbol" data-symbol="'+x.symbol+'">'+x.symbol+'</button></td><td class="'+(x.direction==="BUY"?"scanner-buy":"scanner-sell")+'">'+x.direction+'</td><td>'+x.aligned.length+'/8 · '+x.aligned.join(", ")+'</td><td>'+x.opposing.length+'</td><td>'+ALIGNMENT_TFS.map(tf=>tf+":"+x.readings[tf]).join(" · ")+'</td></tr>').join(""):'<tr><td colspan="5">No stocks met the alignment rule. This is not a scan failure; no symbol had 5/8 agreement including both 30m and 2h.</td></tr>';
  status.textContent="Completed · "+found.length+" aligned stocks from "+alignmentTargets.length+" checked · "+new Date().toLocaleString("en-IN",{timeZone:"Asia/Kolkata"});
 }catch(e){status.textContent="Alignment scan failed: "+e.message;}
 finally{if(run===alignedScanRun){btn.disabled=false;btn.textContent="Find trend-aligned stocks";}}
}
let alignedScanRun=0;
const alignedButton=$("scanAlignedBtn");
if(alignedButton)alignedButton.addEventListener("click",scanTrendAlignedStocks);
const alignedRows=$("alignedRows");
if(alignedRows)alignedRows.addEventListener("click",e=>{const b=e.target.closest("[data-symbol]");if(b)choose(b.dataset.symbol);});


// Exact-label help icons. Hover/focus explains on desktop; tap opens on mobile.
(()=>{
 const help={
 "Today's Stock Opportunities":"Checks live quotes for all 500 verified Nifty 500 constituents, scores up to 100 stocks priced at or below ₹1,000, and ranks the top 20 BUY/SELL candidates.",
 "Live exchange pulse":"Shows Upstox feed status and recent exchange ticks. A connected feed does not guarantee a new tick every second.",
 "Time rollback · candle by candle":"Replays completed candles in time order. Indicators use only candles available at the selected point.",
 "Technical outlook":"A 0–100 technical composite for the selected stock and chart timeframe. It is not a profit probability.",
 "Selected candle anatomy":"Shows the selected candle's open, high, low, close, range, body and volume.",
 "What is driving the rating?":"Shows component readings behind the rating. Higher readings indicate stronger bullish technical conditions, not guaranteed returns.",
 "Local market diagnostics":"Market context such as opening gap, liquidity and relative strength. Unconnected data is labelled unavailable.",
 "Indicator detail":"Indicator values and interpretations for the selected stock and chart timeframe.",
 "Key levels":"Pivot reference levels from recent high, low and close. They are not guaranteed support or resistance.",
 "Trend alignment":"Eight independent readings from 5m, 15m, 30m, 1h, 2h, 4h, 1D and 1W candles. BUY/SELL require EMA alignment, EMA slope and a recent range break.",
 "Live signal transitions":"Records changes in the live composite signal. Historical replay does not create live events.",
 "STREAM STATUS":"Whether the Upstox market feed is connected, paused or unavailable.",
 "TICKS PROCESSED":"Exchange tick updates processed since this page opened.",
 "LAST TRADE QUANTITY":"Share quantity in the latest reported exchange trade.",
 "LAST TRADE TIME":"Exchange timestamp of the latest trade, shown in IST.",
 "SESSION HIGH":"Highest high in the loaded current-session candles.",
 "SESSION LOW":"Lowest low in the loaded current-session candles.",
 "SESSION VOLUME":"Total volume in loaded session candles; it may be incomplete.",
 "SESSION VWAP":"Volume-weighted average of candle typical prices.",
 "OPEN":"First traded price in this candle.",
 "HIGH":"Highest traded price in this candle.",
 "LOW":"Lowest traded price in this candle.",
 "CLOSE":"Last traded price in this candle.",
 "RANGE":"Candle high minus candle low.",
 "BODY":"Absolute difference between candle open and close.",
 "VOLUME":"Shares traded during this candle, if supplied.",
 "CANDLE TIME":"Selected candle timestamp in IST.",
 "VOLATILITY REGIME":"ATR relative to price, classified as low, normal or high. It does not show direction.",
 "RELATIVE VOLUME":"Latest volume divided by the average volume of the previous 20 candles.",
 "RSI (14)":"14-period Relative Strength Index. Above 70 is often overbought; below 30 is often oversold.",
 "ADX (14)":"14-period trend-strength measure. It does not indicate bullish or bearish direction.",
 "Opening gap":"Difference between today's session open and the previous session close.",
 "Turnover / liquidity":"Trading value and ease of entering or exiting. Full turnover data may not be connected.",
 "Relative strength vs Nifty 50":"Stock return compared with the Nifty 50 over the same period.",
 "Delivery participation":"Delivered share volume. This data feed is currently not connected.",
 "F&O positioning":"Futures and options open-interest context. This feed is currently not connected.",
 "Trend":"EMA-based directional score. It is not a probability.",
 "Momentum":"Strength and direction of recent price movement.",
 "Participation":"Relative volume used to assess whether trading activity supports the move.",
 "Structure":"Price position relative to recent swing highs and lows.",
 "Stop-loss":"Illustrative invalidation level beyond recent swing structure with an ATR buffer. Actual fills can differ.",
 "TARGET · 1.5R":"Illustrative target at 1.5 times the entry-to-stop risk, shown only if there is enough room before the next opposing swing level.",
 "TARGET · 2R":"Illustrative target at 2 times the entry-to-stop risk, shown only if there is enough room before the next opposing swing level.",
 "TARGET · 3R":"Illustrative target at 3 times the entry-to-stop risk, shown only if there is enough room before the next opposing swing level."
 };
 Object.assign(help,{"STRUCTURAL STOP":"Stop is beyond the 20-candle swing with a 0.2 ATR buffer, or at least 1.2 ATR from entry. Setups requiring over 3 ATR risk are rejected.","ENTRY REFERENCE":"Latest selected candle close used as a reference entry, not an executable order price.","RISK / SHARE":"Difference between the entry reference and stop, per share.","ATR(14)":"Average True Range over 14 periods; measures typical movement.","TARGET 1 · 1.5R":"Illustrative target at 1.5 times the entry-to-stop risk.","TARGET 2 · 2R":"Illustrative target at 2 times the entry-to-stop risk.","TARGET 3 · 3R":"Illustrative target at 3 times the entry-to-stop risk.","R2":"Second resistance pivot from recent price range.","R1":"First resistance pivot from recent price range.","PIVOT":"Central pivot reference derived from recent high, low and close.","S1":"First support pivot from recent price range.","S2":"Second support pivot from recent price range.","DAILY MARKET DISCOVERY":"The scanner evaluates the selected 20-stock watchlist only when you press Scan stocks.","REAL-TIME MARKET TAPE":"Live exchange ticks and connection status supplied by Upstox.","HISTORICAL REPLAY":"Historical candle playback. Calculations use only candles up to the selected point.","NIFTYSCOPE COMPOSITE":"Overall technical score built from the displayed model components.","PRICE & TREND CONTEXT":"Latest selected stock price and the chart-timeframe trend context.","CANDLE INSPECTOR":"Details for the currently selected candle.","ENGINE CONTRIBUTIONS":"How each technical component contributes to the composite rating.","INDIAN MARKET CONTEXT":"Additional Indian-market fields; unavailable feeds are clearly labelled.","PRICE STRUCTURE":"Pivot reference levels calculated from recent price data.","TIMEFRAME AGREEMENT":"Independent 5m, 15m, 30m, 1h, 2h, 4h, 1D and 1W trend readings.","CALCULATED INDICATORS":"Technical indicators calculated from the selected chart timeframe."});
 Object.assign(help,{"STRUCTURAL STOP":"Stop placed beyond recent swing structure with an ATR buffer. Actual fills can differ.","ENTRY REFERENCE":"Latest selected candle close used as a reference entry, not an executable order price.","RISK / SHARE":"Difference between the entry reference and stop, per share.","ATR(14)":"Average True Range over 14 periods; measures typical movement.","TARGET 1 · 1.5R":"Illustrative target at 1.5 times the entry-to-stop risk.","TARGET 2 · 2R":"Illustrative target at 2 times the entry-to-stop risk.","TARGET 3 · 3R":"Illustrative target at 3 times the entry-to-stop risk.","R2":"Second resistance pivot from recent price range.","R1":"First resistance pivot from recent price range.","PIVOT":"Central pivot reference derived from recent high, low and close.","S1":"First support pivot from recent price range.","S2":"Second support pivot from recent price range.","STOCK":"Trading symbol. Select it to open the stock in the main interface.","PRICE":"Latest price returned with the scanner candle data.","SIGNAL":"BUY or SELL directional output from the server-side model.","SCORE":"Weighted technical ranking from 0 to 100, not a win probability.","REL. VOL.":"Latest candle volume relative to the previous 20-candle average.","WHY IT APPEARS":"Reasons and individual factor scores behind the model output.","INDICATOR":"Technical calculation for the selected stock and timeframe.","VALUE":"Latest calculated indicator value.","READING":"Directional interpretation, not a standalone trade instruction.","INTERPRETATION":"Brief explanation of what the indicator reading suggests.","DAILY MARKET DISCOVERY":"The 20-stock scanner runs only when you press Scan stocks.","REAL-TIME MARKET TAPE":"Live exchange ticks and connection status from Upstox.","HISTORICAL REPLAY":"Historical candle playback using only data up to the selected point.","NIFTYSCOPE COMPOSITE":"Overall technical score built from the displayed model components.","PRICE & TREND CONTEXT":"Selected stock price and chart-timeframe context.","CANDLE INSPECTOR":"Details for the selected candle.","ENGINE CONTRIBUTIONS":"How each technical component contributes to the rating.","INDIAN MARKET CONTEXT":"Additional Indian-market fields; unavailable feeds are labelled.","PRICE STRUCTURE":"Pivot reference levels calculated from recent price data.","TIMEFRAME AGREEMENT":"Independent 15m, 1h, 4h, 1D and 1W trend readings.","CALCULATED INDICATORS":"Technical indicators for the selected chart timeframe."});
 const clean=e=>(e.textContent||"").replace(/\\s+/g," ").trim();
 function add(el,desc){
  if(!el||el.querySelector(":scope > .info-tip"))return;
  const btn=document.createElement("button");btn.type="button";btn.className="info-tip";btn.textContent="i";btn.dataset.help=desc;btn.title=desc;btn.setAttribute("aria-label","Information: "+desc);btn.setAttribute("aria-expanded","false");
  btn.addEventListener("click",ev=>{ev.stopPropagation();const open=btn.classList.contains("is-open");document.querySelectorAll(".info-tip.is-open").forEach(x=>{x.classList.remove("is-open");x.setAttribute("aria-expanded","false")});if(!open){btn.classList.add("is-open");btn.setAttribute("aria-expanded","true")}});
  el.appendChild(btn);
 }
 document.querySelectorAll("h2,.metric-card>span,.eyebrow,.diagnostic-list>div>span,.score-breakdown>div>span,th,.trade-plan span,.level>span").forEach(el=>{const key=clean(el);if(help[key])add(el,help[key]);});
 const indicatorHelp={"EMA 20":"20-period exponential moving average; reacts faster to recent prices.","EMA 50":"50-period exponential moving average; a slower trend reference.","SMA 20":"Average closing price over the last 20 candles.","SMA 50":"Average closing price over the last 50 candles.","RSI (14)":help["RSI (14)"],"MACD histogram":"Difference between MACD and its signal line; positive values indicate upward momentum.","ADX (14)":help["ADX (14)"],"ATR (14)":"14-period Average True Range. It measures typical price movement, not direction.","Bollinger %B":"Position of price within the 20-period Bollinger Bands.","Relative volume":"Latest volume compared with the previous 20-candle average.","OBV trend":"On-Balance Volume direction, adding volume on up-closes and subtracting it on down-closes."};
 const observer=new MutationObserver(()=>{document.querySelectorAll("#indicatorRows tr").forEach(row=>{const cell=row.cells?.[0],key=clean(cell||document.createElement("span"));if(cell&&indicatorHelp[key])add(cell,indicatorHelp[key]);});document.querySelectorAll("#tradePlan span,#levels .level>span").forEach(el=>{const key=clean(el);if(help[key])add(el,help[key]);});document.querySelectorAll("#contributionList .contribution>span,#tradePlan span,#levels .level>span").forEach(el=>{const key=clean(el);if(help[key])add(el,help[key]);});});
 observer.observe(document.body,{childList:true,subtree:true});
 document.addEventListener("click",()=>document.querySelectorAll(".info-tip.is-open").forEach(x=>{x.classList.remove("is-open");x.setAttribute("aria-expanded","false")}));
})();
// Recheck the live quote every minute during the NSE session; refresh 5m/2h structure when its cache expires.
setInterval(()=>{if(document.visibilityState==="visible"&&window.NiftyScopePrivate?.isMarketOpen?.())loadTradePlanVariants(state.symbol);},60000);

let STOCKS=[["RELIANCE","Reliance Industries Ltd."],["HDFCBANK","HDFC Bank Ltd."],["ICICIBANK","ICICI Bank Ltd."],["INFY","Infosys Ltd."],["TCS","Tata Consultancy Services"],["SBIN","State Bank of India"],["BHARTIARTL","Bharti Airtel Ltd."],["ITC","ITC Ltd."],["LT","Larsen & Toubro Ltd."],["AXISBANK","Axis Bank Ltd."],["TATAMOTORS","Tata Motors Ltd."],["MARUTI","Maruti Suzuki India Ltd."],["SUNPHARMA","Sun Pharmaceutical Industries"],["BAJFINANCE","Bajaj Finance Ltd."],["KOTAKBANK","Kotak Mahindra Bank Ltd."]];
const SCANNER_SYMBOLS=["RELIANCE","HDFCBANK","ICICIBANK","INFY","TCS","SBIN","BHARTIARTL","ITC","LT","AXISBANK","TATAMOTORS","MARUTI","SUNPHARMA","BAJFINANCE","KOTAKBANK","HINDUNILVR","HCLTECH","WIPRO","ASIANPAINT","NTPC"];
const rememberedSymbol=(()=>{try{return localStorage.getItem("niftyscope-last-symbol")||"RELIANCE"}catch{return "RELIANCE"}})();
const rememberedTf=(()=>{try{return localStorage.getItem("niftyscope-last-timeframe")||"1m"}catch{return "1m"}})();
const state={symbol:rememberedSymbol,tf:rememberedTf,filter:"all",bars:[],liveConnected:false,liveQuote:null};
const $=id=>document.getElementById(id);
function sma(a,n){return a.length<n?null:a.slice(-n).reduce((s,x)=>s+x,0)/n}
function emaSeries(a,n){let k=2/(n+1),out=[],v=a[0];for(let i=0;i<a.length;i++){v=i===0?a[i]:a[i]*k+v*(1-k);out.push(v)}return out}
function rsi(a,n=14){if(a.length<=n)return null;let g=0,l=0;for(let i=a.length-n;i<a.length;i++){let d=a[i]-a[i-1];if(d>0)g+=d;else l-=d}let ag=g/n,al=l/n;return al===0?100:100-100/(1+ag/al)}
function atr(b,n=14){if(b.length<=n)return null;let tr=[];for(let i=1;i<b.length;i++)tr.push(Math.max(b[i].high-b[i].low,Math.abs(b[i].high-b[i-1].close),Math.abs(b[i].low-b[i-1].close)));return sma(tr,n)}
function macd(a){let f=emaSeries(a,12),s=emaSeries(a,26),m=f.map((v,i)=>v-s[i]),sig=emaSeries(m.slice(25),9);return {line:m.at(-1),signal:sig.at(-1),hist:m.at(-1)-sig.at(-1)}}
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
function clamp(n){return Math.max(0,Math.min(100,Math.round(n)))}
function updateTradePlan(x,s){
 const el=$("tradePlan");if(!el)return;
 const empty=(title,reason)=>{el.innerHTML='<div class="trade-plan-empty"><b>'+title+'</b><span>'+reason+'</span></div>';};
 if(!x||!s){empty("AWAITING CANDLES","Trade levels require completed candles and a directional setup.");return;}
 const bars=x.b,entry=Number(x.last.close),atrValue=Number(x.a),e20=Number(x.e20.at(-1)),e50=Number(x.e50.at(-1));
 const bullish=entry>e20&&e20>e50&&s.overall>=60,bearish=entry<e20&&e20<e50&&s.overall<=40;
 if(!Array.isArray(bars)||bars.length<65||!Number.isFinite(entry)||!Number.isFinite(atrValue)||atrValue<=0||(!bullish&&!bearish)){
  empty("NO VALID TRADE PLAN","Needs 65 valid candles, usable ATR and a directional BUY or SELL setup. No forced levels are displayed.");return;
 }
 const side=bullish?"BUY":"SELL",lookback=bars.slice(-83,-3),left=3,right=3,pivots=[];
 for(let i=left;i<lookback.length-right;i++){
  const c=lookback[i],prior=lookback.slice(i-left,i),next=lookback.slice(i+1,i+right+1);
  const low=Number(c.low),high=Number(c.high);
  if(Number.isFinite(low)&&prior.every(z=>low<=Number(z.low))&&next.every(z=>low<Number(z.low)))pivots.push({type:"LOW",price:low,index:i});
  if(Number.isFinite(high)&&prior.every(z=>high>=Number(z.high))&&next.every(z=>high>Number(z.high)))pivots.push({type:"HIGH",price:high,index:i});
 }
 const supports=pivots.filter(p=>p.type==="LOW"&&p.price<entry).sort((a,b)=>b.price-a.price);
 const resistances=pivots.filter(p=>p.type==="HIGH"&&p.price>entry).sort((a,b)=>a.price-b.price);
 const structural=supports[0]||null,resistance=resistances[0]||null;
 const pivot= bullish?structural:resistance;
 if(!pivot){empty("NO CONFIRMED SWING LEVEL","No confirmed 3-left / 3-right swing level exists on the protective side. Wait for more price structure; do not manufacture a stop.");return;}
 const buffer=Math.max(atrValue*.25,entry*.0005);
 const minimumRisk=atrValue*.8;
 const stop=bullish?Math.min(pivot.price-buffer,entry-minimumRisk):Math.max(pivot.price+buffer,entry+minimumRisk);
 const risk=Math.abs(entry-stop),riskAtr=risk/atrValue,riskPct=risk/entry*100;
 if(!Number.isFinite(risk)||risk<=0||riskAtr>3){
  empty("STOP DISTANCE NOT EFFICIENT","The confirmed swing stop requires "+riskAtr.toFixed(2)+" ATR of risk. The model allows at most 3 ATR; wait for a better entry instead of tightening the structural stop.");return;
 }
 const obstacle=bullish?resistance:supports[0];
 const room=obstacle?(bullish?obstacle.price-entry:entry-obstacle.price):Infinity;
 const roomR=room/risk;
 const clearance=atrValue*.2;
 if(obstacle&&(!Number.isFinite(room)||room<=0||room-clearance<risk*1.5)){
  empty("INSUFFICIENT TARGET ROOM","The nearest confirmed opposing swing leaves less than 1.5R after a 0.2 ATR clearance. Avoid entering into nearby support or resistance.");return;
 }
 const maxTargetR=Number.isFinite(roomR)?Math.max(0,roomR-clearance/risk):3;
 const targetRs=[1,1.5,2,3].filter(r=>r<=maxTargetR+1e-9);
 if(!targetRs.length){empty("NO CLEAN PROFIT TARGET","No target remains before the next confirmed opposing swing after the clearance buffer.");return;}
 const money=v=>"₹"+Number(v).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
 const targetHtml=targetRs.map((r,i)=>'<div><span>TP'+(i+1)+' · '+r+'R</span><b>'+money(bullish?entry+r*risk:entry-r*risk)+'</b><small>'+(i===0?"First scale-out":i===targetRs.length-1?"Final target":"Intermediate scale-out")+'</small></div>').join("");
 const stopPct=(riskPct).toFixed(2)+"%",obstacleText=obstacle?(bullish?"Next resistance":"Next support")+" "+money(obstacle.price)+" · "+roomR.toFixed(2)+"R":"No confirmed opposing swing within the scan window";
 el.innerHTML='<div class="trade-plan-head"><span class="trade-plan-side '+(bullish?"buy":"sell")+'">'+side+' BIAS</span><small>Confirmed swing + ATR · '+state.tf+'</small></div>'+
 '<div class="trade-plan-grid"><div><span>ENTRY REFERENCE</span><b>'+money(entry)+'</b><small>Latest completed candle close</small></div>'+
 '<div><span>STRUCTURAL STOP</span><b class="plan-stop">'+money(stop)+'</b><small>Beyond confirmed '+(bullish?"swing low":"swing high")+' + 0.25 ATR</small></div>'+
 '<div><span>RISK / SHARE</span><b>'+money(risk)+'</b><small>'+stopPct+' · '+riskAtr.toFixed(2)+' ATR</small></div>'+
 '<div><span>ATR (14)</span><b>'+money(atrValue)+'</b><small>Current volatility unit</small></div></div>'+
 '<div class="trade-targets">'+targetHtml+'</div>'+
 '<p class="trade-plan-note">Stop method: latest confirmed 3-left / 3-right swing point, plus a 0.25 ATR buffer; minimum stop distance is 0.8 ATR. Plans above 3 ATR risk are rejected, never tightened artificially. Targets use 1R / 1.5R / 2R / 3R and are shown only before the next confirmed opposing swing, leaving 0.2 ATR clearance. '+obstacleText+'. Entry is a reference, not an order; account for gaps, slippage, charges and position sizing.</p>';
}
function signal(s){return s>=75?"STRONG BUY":s>=60?"BUY BIAS":s>=43?"NEUTRAL":s>=25?"SELL BIAS":"STRONG SELL"}
function fmt(n){return n==null?"—":Number(n).toFixed(2)}
function drawChart(x){let cv=$("priceChart"),ctx=cv.getContext("2d"),w=cv.clientWidth,h=190,dpr=window.devicePixelRatio||1;cv.width=w*dpr;cv.height=h*dpr;ctx.scale(dpr,dpr);ctx.clearRect(0,0,w,h);let b=x.b.slice(-75),vals=b.map(z=>z.close),min=Math.min(...vals)*.995,max=Math.max(...vals)*1.005,py=v=>h-15-(v-min)/(max-min)*(h-30),px=i=>8+i*(w-16)/(b.length-1);ctx.strokeStyle="#243146";ctx.lineWidth=1;for(let j=0;j<4;j++){let y=12+j*(h-24)/3;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke()}let e20=emaSeries(x.b.map(z=>z.close),20).slice(-75),e50=emaSeries(x.b.map(z=>z.close),50).slice(-75);function line(arr,color,width){ctx.beginPath();arr.forEach((v,i)=>i?ctx.lineTo(px(i),py(v)):ctx.moveTo(px(i),py(v)));ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()}line(vals,"#d4e2f4",1.7);line(e20,"#5dd6e8",1.4);line(e50,"#b58aff",1.2);ctx.fillStyle="#8795aa";ctx.font="9px DM Mono";ctx.fillText("₹"+Math.round(max),4,10);ctx.fillText("₹"+Math.round(min),4,h-2)}
const ALIGNMENT_TFS=["15m","1h","4h","1D","1W"];
let alignmentRequest=0;
const alignmentCache=new Map(),alignmentInflight=new Map();
function independentTrend(bars){
 if(!Array.isArray(bars)||bars.length<55)return {signal:"INSUFFICIENT"};
 const clean=bars.filter(z=>Number.isFinite(Number(z.close))&&Number.isFinite(Number(z.high))&&Number.isFinite(Number(z.low)));
 if(clean.length<55)return {signal:"INSUFFICIENT"};
 const c=clean.map(z=>Number(z.close)),last=c.at(-1),e20=emaSeries(c,20),e50=emaSeries(c,50),fast=e20.at(-1),slow=e50.at(-1),prior=e20.at(-6);
 if(![last,fast,slow,prior].every(Number.isFinite))return {signal:"INSUFFICIENT"};
 if(last>fast&&fast>slow&&fast>prior)return {signal:"BUY"};
 if(last<fast&&fast<slow&&fast<prior)return {signal:"SELL"};
 return {signal:"MIXED"};
}
function paintAlignment(values){
 const box=$("alignment");if(!box)return;
 box.innerHTML=ALIGNMENT_TFS.map(tf=>{
  const v=values.get(tf),signal=v?.signal||"INSUFFICIENT",cls=signal==="BUY"?"align-buy":signal==="SELL"?"align-sell":"";
  return '<div class="align-cell"><span>'+tf.toUpperCase()+'</span><b class="'+cls+'">'+signal+'</b></div>';
 }).join("");
 const note=box.parentElement?.querySelector(".method-note");
 if(note)note.textContent="BUY = close above rising EMA20 above EMA50. SELL = close below falling EMA20 below EMA50. MIXED = conditions disagree. INSUFFICIENT = not enough valid candles. Each timeframe is independent of the chart selection.";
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
}function render(){let x=calc();if(!x){$("lastPrice").textContent="—";$("priceChange").textContent="Select cached candles";$("scoreValue").textContent="—";$("overallSignal").textContent="AWAITING REPLAY";$("outlookTitle").textContent="No replay data loaded";$("outlookText").textContent="Choose a cached date and candle position below to calculate a historical snapshot.";["trend","momentum","participation","structure"].forEach(k=>{$(k+"Score").textContent="—";$(k+"Bar").style.width="0%";});$("indicatorRows").innerHTML="";$("contributionList").innerHTML="";$("levels").innerHTML="";updateTradePlan(null,null);return;}let s=score(x),sig=signal(s.overall),positive=x.last.close>=x.prev.close;updateTradePlan(x,s); $("companyName").textContent=(STOCKS.find(z=>z[0]===state.symbol)||[state.symbol,state.symbol])[1];$("priceTitle").textContent=state.symbol+" · "+state.tf.toUpperCase();$("lastPrice").textContent="₹"+fmt(x.last.close);$("priceChange").innerHTML=(positive?"+":"")+(((x.last.close/x.prev.close)-1)*100).toFixed(2)+"% <small>replay</small>";$("priceChange").className=positive?"positive":"negative";$("scoreValue").textContent=s.overall;$("scoreRing").style.background="conic-gradient("+(s.overall>=60?"var(--green)":s.overall>=43?"var(--amber)":"var(--red)")+" 0 "+s.overall+"%,#263348 "+s.overall+"% 100%)";$("overallSignal").textContent=sig;$("overallSignal").className="signal-pill "+(s.overall>=60?"buy":s.overall<43?"sell":"neutral");$("outlookTitle").textContent=s.overall>=60?"Constructive technical backdrop":s.overall<43?"Weak technical backdrop":"Mixed / consolidating";$("outlookText").textContent="Composite built from trend, momentum, participation and price-structure modules. Not a probability forecast.";for(let [k,v] of Object.entries({trend:s.trend,momentum:s.momentum,participation:s.participation,structure:s.structure})){ $(k+"Score").textContent=v;$(k+"Bar").style.width=v+"%";$(k+"Bar").style.background=v>=60?"var(--green)":v<43?"var(--red)":"var(--amber)"}$("rsiValue").textContent=fmt(x.r);$("rsiState").textContent=x.r>70?"Momentum: overbought":x.r<30?"Momentum: oversold":x.r>=50?"Momentum: positive":"Momentum: negative";$("adxValue").textContent=fmt(x.d);$("adxState").textContent=x.d>25?"Trend strength: elevated":"Trend strength: not established";$("atrValue").textContent="ATR(14) · ₹"+fmt(x.a);$("volRegime").textContent=x.a/x.last.close>.025?"HIGH":x.a/x.last.close<.01?"LOW":"NORMAL";$("relVolume").textContent=fmt(x.rv)+"×";$("contributionList").innerHTML=[["Trend",s.trend],["Momentum",s.momentum],["Participation",s.participation],["Structure",s.structure]].map(([n,v])=>'<div class="contribution"><span>'+n+'</span><div class="bar"><i style="width:'+v+'%;background:'+(v>=60?"var(--green)":v<43?"var(--red)":"var(--amber)")+'"></i></div><b>'+v+'</b></div>').join("");$("indicatorRows").innerHTML=x.indicators.filter(q=>state.filter==="all"||q.cat===state.filter).map(q=>'<tr><td>'+q.name+'</td><td>'+fmt(q.value)+'</td><td><span class="reading '+(q.reading==="Buy"?"buy":q.reading==="Sell"?"sell":"neutral")+'">'+q.reading+'</span></td><td>'+q.desc+'</td></tr>').join("");let hi=Math.max(...x.b.slice(-25).map(z=>z.high)),lo=Math.min(...x.b.slice(-25).map(z=>z.low)),p=(hi+lo+x.last.close)/3;$("levels").innerHTML=[["R2",p+(hi-lo)*.5],["R1",2*p-lo],["PIVOT",p],["S1",2*p-hi],["S2",p-(hi-lo)*.5]].map(([n,v])=>'<div class="level"><span>'+n+'</span><b>₹'+fmt(v)+'</b></div>').join("");drawChart(x)}
function choose(sym){state.symbol=sym;renderIndependentTrendAlignment();try{localStorage.setItem("niftyscope-last-symbol",sym)}catch{}state.bars=[];$("symbolInput").value=sym;$("symbolSuggestions").classList.add("hidden");render();if(typeof modelLoadLatest==="function")modelLoadLatest()}
let modelStockSearchSequence=0,modelStockSearchTimer=null;
function positionModelSuggestions(){const box=$("symbolSuggestions"),anchor=$("symbolInput");if(!box||!anchor||box.classList.contains("hidden"))return;const r=anchor.getBoundingClientRect(),vv=window.visualViewport,viewTop=vv?vv.offsetTop:0,viewHeight=vv?vv.height:window.innerHeight,viewBottom=viewTop+viewHeight,gap=8;const below=Math.max(0,viewBottom-r.bottom-gap),above=Math.max(0,r.top-viewTop-gap);const openAbove=below<180&&above>below;const maxHeight=Math.max(100,Math.min(420,(openAbove?above:below)-gap));box.style.position="fixed";box.style.left=Math.max(8,Math.min(r.left,window.innerWidth-Math.max(r.width,220)-8))+"px";box.style.width=Math.min(Math.max(r.width,220),window.innerWidth-16)+"px";box.style.right="auto";box.style.top=openAbove?"auto":(r.bottom+gap)+"px";box.style.bottom=openAbove?(window.innerHeight-r.top+gap)+"px":"auto";box.style.maxHeight=maxHeight+"px";box.style.overflowY="auto";box.style.zIndex="99999";}
function paintModelSuggestions(list){const box=$("symbolSuggestions");box.innerHTML=list.map(x=>'<button data-symbol="'+x[0]+'"><b>'+x[0]+'</b><small>'+x[1]+' · '+(x[2]?"NIFTY 500":"NSE LISTED")+'</small></button>').join("");box.classList.toggle("hidden",!list.length);if(list.length)positionModelSuggestions();}
async function suggestions(q){const query=String(q||"").trim(),seq=++modelStockSearchSequence;const local=STOCKS.filter(x=>x[0].includes(query.toUpperCase())||x[1].toLowerCase().includes(query.toLowerCase())).slice(0,10);paintModelSuggestions(local);if(query.length<2||!window.NiftyScopePrivate?.searchStocks)return;clearTimeout(modelStockSearchTimer);modelStockSearchTimer=setTimeout(async()=>{try{const remote=await window.NiftyScopePrivate.searchStocks(query);if(seq!==modelStockSearchSequence||$("symbolInput").value.trim()!==query)return;const members=new Set(STOCKS.filter(x=>x[2]).map(x=>x[0])),seen=new Set(local.map(x=>x[0]));paintModelSuggestions(local.concat(remote.filter(x=>!seen.has(x.symbol)).map(x=>[x.symbol,x.name,members.has(x.symbol)])).slice(0,12));}catch{}},250);}
window.addEventListener("resize",positionModelSuggestions);window.addEventListener("scroll",positionModelSuggestions,true);window.visualViewport?.addEventListener("resize",positionModelSuggestions);window.visualViewport?.addEventListener("scroll",positionModelSuggestions);$("symbolInput").addEventListener("input",e=>suggestions(e.target.value));$("symbolInput").addEventListener("focus",e=>suggestions(e.target.value));$("symbolSuggestions").addEventListener("click",e=>{let b=e.target.closest("[data-symbol]");if(b)choose(b.dataset.symbol)});$("symbolDrop").onclick=()=>suggestions($("symbolInput").value);$("timeframes").addEventListener("click",e=>{let b=e.target.closest("[data-tf]");if(!b)return;state.tf=b.dataset.tf;try{localStorage.setItem("niftyscope-last-timeframe",state.tf)}catch{}document.querySelectorAll("[data-tf]").forEach(x=>x.classList.toggle("selected",x===b));state.bars=[];render();restoreOpportunitySnapshot(state.tf);if(typeof modelLoadLatest==="function")modelLoadLatest()});document.querySelectorAll(".filter").forEach(b=>b.onclick=()=>{state.filter=b.dataset.filter;document.querySelectorAll(".filter").forEach(x=>x.classList.toggle("active",x===b));render()});$("refreshBtn").onclick=()=>{state.bars=[];render()};window.addEventListener("resize",()=>{const x=calc();if(x)drawChart(x);});$("symbolInput").value=state.symbol;document.querySelectorAll("[data-tf]").forEach(x=>x.classList.toggle("selected",x.dataset.tf===state.tf));state.bars=[];render();


async function loadModelStockDirectory(){try{const index=await window.NiftyScopePrivate.getUniverse();STOCKS=index.stocks.map(x=>[x.symbol,x.name||x.symbol,true]);const el=$("universeStatus");if(el)el.textContent=index.stocks.length+" official Nifty 500 constituents · type any other NSE stock to search Upstox";}catch(e){const el=$("universeStatus");if(el)el.textContent="Nifty 500 list unavailable: "+e.message;}}
loadModelStockDirectory();renderIndependentTrendAlignment();
// Interface 03 uses isolated Upstox live and historical data via replay.js; calculations are kept within Model Lab.



const SCANNER_CACHE_KEY="niftyscope-model3-opportunities-v1";
let scannerRunSequence=0;
function scannerCacheKey(tf){return SCANNER_CACHE_KEY+"-"+String(tf||"1m");}
function renderOpportunityResults(results,meta={}){
 const rows=$("opportunityRows"),count=$("scannerCount"),status=$("scannerStatus");
 if(!rows)return;
 const sorted=[...(results||[])].filter(x=>x.signal==="BUY"||x.signal==="SELL").sort((a,b)=>b.score-a.score).slice(0,20);
 rows.innerHTML=sorted.length?sorted.map(x=>{
  const f=x.factors||{},parts=[["Trend",f.trend],["Momentum",f.momentum],["Structure",f.structure],["Participation",f.participation],["Strength",f.trendStrength]];
  const breakdown=parts.map(([name,value])=>name+" "+(Number.isFinite(Number(value))?Math.round(Number(value)):"—")).join(" · ");
  return '<tr><td><button class="scanner-symbol" data-symbol="'+x.symbol+'">'+x.symbol+'</button></td><td>₹'+Number(x.price).toLocaleString("en-IN",{maximumFractionDigits:2})+'</td><td class="'+(x.signal==="BUY"?"scanner-buy":"scanner-sell")+'">'+x.signal+'</td><td class="scanner-score">'+x.score+'/100</td><td>'+Number(x.rv||0).toFixed(2)+'×</td><td>'+x.why+'<small class="scanner-factor-breakdown">'+breakdown+'</small></td></tr>';
 }).join(""):'<tr><td colspan="6">No saved BUY/SELL candidates for this timeframe. Press Scan stocks to run a fresh scan.</td></tr>';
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
 const scanTf=state.tf,runId=++scannerRunSequence,btn=$("scanOpportunitiesBtn"),status=$("scannerStatus"),rows=$("opportunityRows");
 if(!window.NiftyScopePrivate){if(status)status.textContent="Market data module unavailable.";return;}
 if(btn){btn.disabled=true;btn.textContent="Scanning "+scanTf+"…";}
 if(rows)rows.innerHTML='<tr><td colspan="6">Fetching '+scanTf+' candles for the liquid watchlist…</td></tr>';
 if(status)status.textContent="Scanning "+scanTf+" timeframe · 0/"+SCANNER_SYMBOLS.length;
 const results=[],failures=[];let done=0;
 const worker=async(symbol)=>{try{const cached=window.NiftyScopePrivate.getCachedMarket(symbol,scanTf);const cacheAge=cached?.fetchedAt?Date.now()-Date.parse(cached.fetchedAt):Infinity;const data=cached?.candles?.length&&cacheAge<120000?cached:await window.NiftyScopePrivate.getMarket(symbol,scanTf);results.push(await scannerEvaluate(symbol,data,scanTf));}catch(e){failures.push(symbol+": "+e.message);}finally{done++;if(runId===scannerRunSequence&&state.tf===scanTf&&status)status.textContent="Scanning "+scanTf+" timeframe · "+done+"/"+SCANNER_SYMBOLS.length;}};
 try{
  for(let i=0;i<SCANNER_SYMBOLS.length;i+=6)await Promise.all(SCANNER_SYMBOLS.slice(i,i+6).map(worker));
  results.sort((a,b)=>b.score-a.score);
  if(results.length){
   const actionable=results.filter(x=>x.signal==="BUY"||x.signal==="SELL").sort((a,b)=>b.score-a.score).slice(0,20);const snapshot={savedAt:new Date().toISOString(),timeframe:scanTf,results:actionable,unavailable:failures.length};
   try{localStorage.setItem(scannerCacheKey(scanTf),JSON.stringify(snapshot));}catch{}
   if(runId===scannerRunSequence&&state.tf===scanTf)renderOpportunityResults(results,{timeframe:scanTf,savedAt:snapshot.savedAt,unavailable:failures.length,status:failures.length?"Latest "+scanTf+" scan saved · partial coverage":"Latest "+scanTf+" scan saved · all watchlist stocks scored"});
  }else{
   const saved=(()=>{try{return JSON.parse(localStorage.getItem(scannerCacheKey(scanTf))||"null")}catch{return null}})();
   if(runId===scannerRunSequence&&state.tf===scanTf){
    if(saved&&saved.results&&saved.results.length)renderOpportunityResults(saved.results,{timeframe:scanTf,savedAt:saved.savedAt,status:"Fresh "+scanTf+" scan unavailable · showing last saved snapshot"});
    else renderOpportunityResults([],{timeframe:scanTf,status:"No "+scanTf+" scan available · "+failures.slice(0,2).join(" | ")});
    if(failures.length&&status)status.textContent="Latest "+scanTf+" scan unavailable: "+failures.slice(0,2).join(" | ");
   }
  }
 }finally{
  if(runId===scannerRunSequence&&btn){btn.disabled=false;btn.textContent="↻ Scan "+scanTf;}
 }
}
const scanButton=$("scanOpportunitiesBtn");
restoreOpportunitySnapshot(state.tf);
if(scanButton)scanButton.addEventListener("click",scanModelOpportunities);
const opportunityRows=$("opportunityRows");
if(opportunityRows)opportunityRows.addEventListener("click",e=>{const b=e.target.closest("[data-symbol]");if(b)choose(b.dataset.symbol);});

// Exact-label help icons. Hover/focus explains on desktop; tap opens on mobile.
(()=>{
 const help={
 "Today's Stock Opportunities":"Ranks 20 watchlist stocks on the selected timeframe. Only BUY and SELL appear. Scores rank setups; they are not win probabilities.",
 "Live exchange pulse":"Shows Upstox feed status and recent exchange ticks. A connected feed does not guarantee a new tick every second.",
 "Time rollback · candle by candle":"Replays completed candles in time order. Indicators use only candles available at the selected point.",
 "Technical outlook":"A 0–100 technical composite for the selected stock and chart timeframe. It is not a profit probability.",
 "Selected candle anatomy":"Shows the selected candle's open, high, low, close, range, body and volume.",
 "What is driving the rating?":"Shows component readings behind the rating. Higher readings indicate stronger bullish technical conditions, not guaranteed returns.",
 "Local market diagnostics":"Market context such as opening gap, liquidity and relative strength. Unconnected data is labelled unavailable.",
 "Indicator detail":"Indicator values and interpretations for the selected stock and chart timeframe.",
 "Key levels":"Pivot reference levels from recent high, low and close. They are not guaranteed support or resistance.",
 "Trend alignment":"Five independent trend readings from their own 15m, 1h, 4h, 1D and 1W candles. Chart timeframe changes do not alter these scores.",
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
 Object.assign(help,{"STRUCTURAL STOP":"Stop is beyond the 20-candle swing with a 0.2 ATR buffer, or at least 1.2 ATR from entry. Setups requiring over 3 ATR risk are rejected.","ENTRY REFERENCE":"Latest selected candle close used as a reference entry, not an executable order price.","RISK / SHARE":"Difference between the entry reference and stop, per share.","ATR(14)":"Average True Range over 14 periods; measures typical movement.","TARGET 1 · 1.5R":"Illustrative target at 1.5 times the entry-to-stop risk.","TARGET 2 · 2R":"Illustrative target at 2 times the entry-to-stop risk.","TARGET 3 · 3R":"Illustrative target at 3 times the entry-to-stop risk.","R2":"Second resistance pivot from recent price range.","R1":"First resistance pivot from recent price range.","PIVOT":"Central pivot reference derived from recent high, low and close.","S1":"First support pivot from recent price range.","S2":"Second support pivot from recent price range.","DAILY MARKET DISCOVERY":"The scanner evaluates the selected 20-stock watchlist only when you press Scan stocks.","REAL-TIME MARKET TAPE":"Live exchange ticks and connection status supplied by Upstox.","HISTORICAL REPLAY":"Historical candle playback. Calculations use only candles up to the selected point.","NIFTYSCOPE COMPOSITE":"Overall technical score built from the displayed model components.","PRICE & TREND CONTEXT":"Latest selected stock price and the chart-timeframe trend context.","CANDLE INSPECTOR":"Details for the currently selected candle.","ENGINE CONTRIBUTIONS":"How each technical component contributes to the composite rating.","INDIAN MARKET CONTEXT":"Additional Indian-market fields; unavailable feeds are clearly labelled.","PRICE STRUCTURE":"Pivot reference levels calculated from recent price data.","TIMEFRAME AGREEMENT":"Independent 15m, 1h, 4h, 1D and 1W trend readings.","CALCULATED INDICATORS":"Technical indicators calculated from the selected chart timeframe."});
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
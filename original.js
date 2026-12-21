let STOCKS=[["RELIANCE","Reliance Industries Ltd."],["HDFCBANK","HDFC Bank Ltd."],["ICICIBANK","ICICI Bank Ltd."],["INFY","Infosys Ltd."],["TCS","Tata Consultancy Services"],["SBIN","State Bank of India"],["BHARTIARTL","Bharti Airtel Ltd."],["ITC","ITC Ltd."],["LT","Larsen & Toubro Ltd."],["AXISBANK","Axis Bank Ltd."],["TATAMOTORS","Tata Motors Ltd."],["MARUTI","Maruti Suzuki India Ltd."],["SUNPHARMA","Sun Pharmaceutical Industries"],["BAJFINANCE","Bajaj Finance Ltd."],["KOTAKBANK","Kotak Mahindra Bank Ltd."]];
const SCANNER_SYMBOLS=["ONGC","COALINDIA","POWERGRID","NTPC","NHPC","SJVN","IRFC","RVNL","IRCON","NBCC","HUDCO","NMDC","NATIONALUM","SAIL","IOC","BPCL","GAIL","PETRONET","OIL","PFC","RECLTD","CANBK","BANKBARODA","PNB","UNIONBANK","IDBI","FEDERALBNK","IDFCFIRSTB","AUBANK","BANDHANBNK","INDIANB","BANKINDIA","UCOBANK","CENTRALBK","MAHABANK","IOB","YESBANK","RBLBANK","SOUTHBANK","KARURVYSYA","CUB","UJJIVANSFB","EQUITASBNK","J&KBANK","MOTHERSON","BHEL","BEL","CONCOR","GMRP&UI","ADANIPOWER","TATAPOWER","HINDALCO","VEDL","HINDZINC","TATASTEEL","CESC","SUZLON","INOXWIND","IDEA","INDUSTOWER","HFCL","IREDA","MANAPPURAM","IIFL","M&MFIN","LTF","HDFCLIFE","ICICIPRULI","LICI","DABUR","EMAMILTD","BIOCON","LAURUSLABS","NATCOPHARM","GRANULES","ASHOKLEY","AMBUJACEM","VGUARD","CROMPTON","VOLTAS","BLUESTARCO","DELHIVERY","VRLLOG","BSE","JIOFIN","TATAMOTORS","WIPRO","HCLTECH","ITC","HINDUNILVR","TATACONSUM","GODREJCP","MARICO","ZYDUSLIFE","AUROPHARMA","LUPIN","CIPLA","TORNTPHARM","APOLLOTYRE","MRF"]; // 100-stock lower-price candidate pool; current market price is checked before scoring.
const ALIGNMENT_SYMBOLS=["RELIANCE","HDFCBANK","ICICIBANK","INFY","TCS","SBIN","BHARTIARTL","ITC","LT","AXISBANK","TATAMOTORS","MARUTI","SUNPHARMA","BAJFINANCE","KOTAKBANK","HINDUNILVR","HCLTECH","WIPRO","ASIANPAINT","NTPC"];
const state={symbol:"RELIANCE",tf:"1m",filter:"all",bars:[],liveConnected:false,liveQuote:null};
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
 if(!x||!s){el.innerHTML='<div class="trade-plan-empty"><b>AWAITING CANDLES</b><span>Stop-loss and target projections will appear when valid candle data is loaded.</span></div>';return;}
 const close=x.last.close,atrValue=x.a;
 const bullish=close>x.e20.at(-1)&&x.e20.at(-1)>x.e50.at(-1)&&s.overall>=60;
 const bearish=close<x.e20.at(-1)&&x.e20.at(-1)<x.e50.at(-1)&&s.overall<=40;
 if(!Number.isFinite(atrValue)||atrValue<=0||(!bullish&&!bearish)){
  el.innerHTML='<div class="trade-plan-empty"><b>NO ACTIONABLE SETUP</b><span>Wait for clear EMA20/EMA50 alignment and a supporting composite score. SL/TP will appear when direction is confirmed.</span></div>';return;
 }
 const recent=x.b.slice(-11,-1),buffer=atrValue*.15;
 const swingLow=recent.length?Math.min(...recent.map(z=>z.low)):close-atrValue;
 const swingHigh=recent.length?Math.max(...recent.map(z=>z.high)):close+atrValue;
 const side=bullish?"BUY":"SELL";
 const stop=bullish?Math.min(close-1.2*atrValue,swingLow-buffer):Math.max(close+1.2*atrValue,swingHigh+buffer);
 const risk=Math.abs(close-stop);
 if(!Number.isFinite(risk)||risk<=0){el.innerHTML='<div class="trade-plan-empty">Unable to calculate a valid risk level from the available candles.</div>';return;}
 const target=r=>bullish?close+r*risk:close-r*risk;
 const pct=risk/close*100;
 const money=v=>"₹"+Number(v).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
 el.innerHTML='<div class="trade-plan-head"><span class="trade-plan-side '+(bullish?"buy":"sell")+'">'+side+' BIAS</span><small>Illustrative levels · '+state.tf+'</small></div><div class="trade-plan-grid"><div><span>ENTRY REFERENCE</span><b>'+money(close)+'</b></div><div><span>STOP LOSS</span><b class="plan-stop">'+money(stop)+'</b></div><div><span>RISK / SHARE</span><b>'+money(risk)+'</b><small>'+pct.toFixed(2)+'% of entry</small></div><div><span>ATR(14)</span><b>'+money(atrValue)+'</b></div></div><div class="trade-targets"><div><span>TARGET 1 · 1R</span><b>'+money(target(1))+'</b></div><div><span>TARGET 2 · 2R</span><b>'+money(target(2))+'</b></div><div><span>TARGET 3 · 3R</span><b>'+money(target(3))+'</b></div></div><p class="trade-plan-note">Stop uses the wider of 1.2× ATR and the recent 10-candle swing extreme plus a 0.15× ATR buffer. Targets are risk-multiple projections, not forecasts. Recalculate after each completed candle; exclude costs, slippage and gaps.</p>';
}
function signal(s){return s>=75?"STRONG BUY":s>=60?"BUY BIAS":s>=43?"NEUTRAL":s>=25?"SELL BIAS":"STRONG SELL"}
function fmt(n){return n==null?"—":Number(n).toFixed(2)}
function drawChart(x){let cv=$("priceChart"),ctx=cv.getContext("2d"),w=cv.clientWidth,h=190,dpr=window.devicePixelRatio||1;cv.width=w*dpr;cv.height=h*dpr;ctx.scale(dpr,dpr);ctx.clearRect(0,0,w,h);let b=x.b.slice(-75),vals=b.map(z=>z.close),min=Math.min(...vals)*.995,max=Math.max(...vals)*1.005,py=v=>h-15-(v-min)/(max-min)*(h-30),px=i=>8+i*(w-16)/(b.length-1);ctx.strokeStyle="#243146";ctx.lineWidth=1;for(let j=0;j<4;j++){let y=12+j*(h-24)/3;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke()}let e20=emaSeries(x.b.map(z=>z.close),20).slice(-75),e50=emaSeries(x.b.map(z=>z.close),50).slice(-75);function line(arr,color,width){ctx.beginPath();arr.forEach((v,i)=>i?ctx.lineTo(px(i),py(v)):ctx.moveTo(px(i),py(v)));ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()}line(vals,"#d4e2f4",1.7);line(e20,"#5dd6e8",1.4);line(e50,"#b58aff",1.2);ctx.fillStyle="#8795aa";ctx.font="9px DM Mono";ctx.fillText("₹"+Math.round(max),4,10);ctx.fillText("₹"+Math.round(min),4,h-2)}
function render(){let x=calc();if(!x){$("lastPrice").textContent="—";$("priceChange").textContent="Select cached candles";$("scoreValue").textContent="—";$("overallSignal").textContent="AWAITING REPLAY";$("outlookTitle").textContent="No replay data loaded";$("outlookText").textContent="Choose a cached date and candle position below to calculate a historical snapshot.";["trend","momentum","participation","structure"].forEach(k=>{$(k+"Score").textContent="—";$(k+"Bar").style.width="0%";});$("indicatorRows").innerHTML="";$("contributionList").innerHTML="";$("levels").innerHTML="";$("alignment").innerHTML="";updateTradePlan(null,null);return;}let s=score(x),sig=signal(s.overall),positive=x.last.close>=x.prev.close;updateTradePlan(x,s); $("companyName").textContent=(STOCKS.find(z=>z[0]===state.symbol)||[state.symbol,state.symbol])[1];$("priceTitle").textContent=state.symbol+" · "+state.tf.toUpperCase();$("lastPrice").textContent="₹"+fmt(x.last.close);$("priceChange").innerHTML=(positive?"+":"")+(((x.last.close/x.prev.close)-1)*100).toFixed(2)+"% <small>replay</small>";$("priceChange").className=positive?"positive":"negative";$("scoreValue").textContent=s.overall;$("scoreRing").style.background="conic-gradient("+(s.overall>=60?"var(--green)":s.overall>=43?"var(--amber)":"var(--red)")+" 0 "+s.overall+"%,#263348 "+s.overall+"% 100%)";$("overallSignal").textContent=sig;$("overallSignal").className="signal-pill "+(s.overall>=60?"buy":s.overall<43?"sell":"neutral");$("outlookTitle").textContent=s.overall>=60?"Constructive technical backdrop":s.overall<43?"Weak technical backdrop":"Mixed / consolidating";$("outlookText").textContent="Composite built from trend, momentum, participation and price-structure modules. Not a probability forecast.";for(let [k,v] of Object.entries({trend:s.trend,momentum:s.momentum,participation:s.participation,structure:s.structure})){ $(k+"Score").textContent=v;$(k+"Bar").style.width=v+"%";$(k+"Bar").style.background=v>=60?"var(--green)":v<43?"var(--red)":"var(--amber)"}$("rsiValue").textContent=fmt(x.r);$("rsiState").textContent=x.r>70?"Momentum: overbought":x.r<30?"Momentum: oversold":x.r>=50?"Momentum: positive":"Momentum: negative";$("adxValue").textContent=fmt(x.d);$("adxState").textContent=x.d>25?"Trend strength: elevated":"Trend strength: not established";$("atrValue").textContent="ATR(14) · ₹"+fmt(x.a);$("volRegime").textContent=x.a/x.last.close>.025?"HIGH":x.a/x.last.close<.01?"LOW":"NORMAL";$("relVolume").textContent=fmt(x.rv)+"×";$("contributionList").innerHTML=[["Trend",s.trend],["Momentum",s.momentum],["Participation",s.participation],["Structure",s.structure]].map(([n,v])=>'<div class="contribution"><span>'+n+'</span><div class="bar"><i style="width:'+v+'%;background:'+(v>=60?"var(--green)":v<43?"var(--red)":"var(--amber)")+'"></i></div><b>'+v+'</b></div>').join("");$("indicatorRows").innerHTML=x.indicators.filter(q=>state.filter==="all"||q.cat===state.filter).map(q=>'<tr><td>'+q.name+'</td><td>'+fmt(q.value)+'</td><td><span class="reading '+(q.reading==="Buy"?"buy":q.reading==="Sell"?"sell":"neutral")+'">'+q.reading+'</span></td><td>'+q.desc+'</td></tr>').join("");let hi=Math.max(...x.b.slice(-25).map(z=>z.high)),lo=Math.min(...x.b.slice(-25).map(z=>z.low)),p=(hi+lo+x.last.close)/3;$("levels").innerHTML=[["R2",p+(hi-lo)*.5],["R1",2*p-lo],["PIVOT",p],["S1",2*p-hi],["S2",p-(hi-lo)*.5]].map(([n,v])=>'<div class="level"><span>'+n+'</span><b>₹'+fmt(v)+'</b></div>').join("");$("alignment").innerHTML=[["15m",s.overall>55?"BUY":s.overall<43?"SELL":"MIXED"],["1H",sig.replace(" BIAS","")],["4H",s.trend>55?"BUY":s.trend<43?"SELL":"MIXED"],["1D",s.structure>55?"BUY":"MIXED"],["1W",s.structure>60?"BUY":"MIXED"]].map(([t,v])=>'<div class="align-cell"><span>'+t+'</span><b>'+v+'</b></div>').join("");drawChart(x)}
function choose(sym){state.symbol=sym;state.bars=[];$("symbolInput").value=sym;$("symbolSuggestions").classList.add("hidden");render();if(typeof modelLoadLatest==="function")modelLoadLatest()}
let modelStockSearchSequence=0,modelStockSearchTimer=null;
function positionModelSuggestions(){const box=$("symbolSuggestions"),anchor=$("symbolInput");if(!box||!anchor||box.classList.contains("hidden"))return;const r=anchor.getBoundingClientRect(),vv=window.visualViewport,viewTop=vv?vv.offsetTop:0,viewHeight=vv?vv.height:window.innerHeight,viewBottom=viewTop+viewHeight,gap=8;const below=Math.max(0,viewBottom-r.bottom-gap),above=Math.max(0,r.top-viewTop-gap);const openAbove=below<180&&above>below;const maxHeight=Math.max(100,Math.min(420,(openAbove?above:below)-gap));box.style.position="fixed";box.style.left=Math.max(8,Math.min(r.left,window.innerWidth-Math.max(r.width,220)-8))+"px";box.style.width=Math.min(Math.max(r.width,220),window.innerWidth-16)+"px";box.style.right="auto";box.style.top=openAbove?"auto":(r.bottom+gap)+"px";box.style.bottom=openAbove?(window.innerHeight-r.top+gap)+"px":"auto";box.style.maxHeight=maxHeight+"px";box.style.overflowY="auto";box.style.zIndex="99999";}
function paintModelSuggestions(list){const box=$("symbolSuggestions");box.innerHTML=list.map(x=>'<button data-symbol="'+x[0]+'"><b>'+x[0]+'</b><small>'+x[1]+' · '+(x[2]?"NIFTY 500":"NSE LISTED")+'</small></button>').join("");box.classList.toggle("hidden",!list.length);if(list.length)positionModelSuggestions();}
async function suggestions(q){const query=String(q||"").trim(),seq=++modelStockSearchSequence;const local=STOCKS.filter(x=>x[0].includes(query.toUpperCase())||x[1].toLowerCase().includes(query.toLowerCase())).slice(0,10);paintModelSuggestions(local);if(query.length<2||!window.NiftyScopePrivate?.searchStocks)return;clearTimeout(modelStockSearchTimer);modelStockSearchTimer=setTimeout(async()=>{try{const remote=await window.NiftyScopePrivate.searchStocks(query);if(seq!==modelStockSearchSequence||$("symbolInput").value.trim()!==query)return;const members=new Set(STOCKS.filter(x=>x[2]).map(x=>x[0])),seen=new Set(local.map(x=>x[0]));paintModelSuggestions(local.concat(remote.filter(x=>!seen.has(x.symbol)).map(x=>[x.symbol,x.name,members.has(x.symbol)])).slice(0,12));}catch{}},250);}
window.addEventListener("resize",positionModelSuggestions);window.addEventListener("scroll",positionModelSuggestions,true);window.visualViewport?.addEventListener("resize",positionModelSuggestions);window.visualViewport?.addEventListener("scroll",positionModelSuggestions);$("symbolInput").addEventListener("input",e=>suggestions(e.target.value));$("symbolInput").addEventListener("focus",e=>suggestions(e.target.value));$("symbolSuggestions").addEventListener("click",e=>{let b=e.target.closest("[data-symbol]");if(b)choose(b.dataset.symbol)});$("symbolDrop").onclick=()=>suggestions($("symbolInput").value);$("timeframes").addEventListener("click",e=>{let b=e.target.closest("[data-tf]");if(!b)return;state.tf=b.dataset.tf;document.querySelectorAll("[data-tf]").forEach(x=>x.classList.toggle("selected",x===b));state.bars=[];render();if(typeof modelLoadLatest==="function")modelLoadLatest();if(typeof restoreOpportunitySnapshot==="function")restoreOpportunitySnapshot(state.tf)});document.querySelectorAll(".filter").forEach(b=>b.onclick=()=>{state.filter=b.dataset.filter;document.querySelectorAll(".filter").forEach(x=>x.classList.toggle("active",x===b));render()});$("refreshBtn").onclick=()=>{state.bars=[];render()};window.addEventListener("resize",()=>{const x=calc();if(x)drawChart(x);});state.bars=[];render();


async function loadModelStockDirectory(){try{const index=await window.NiftyScopePrivate.getUniverse();STOCKS=index.stocks.map(x=>[x.symbol,x.name||x.symbol,true]);const el=$("universeStatus");if(el)el.textContent=index.stocks.length+" official Nifty 500 constituents · type any other NSE stock to search Upstox";}catch(e){const el=$("universeStatus");if(el)el.textContent="Nifty 500 list unavailable: "+e.message;}}
loadModelStockDirectory();
// Interface 03 uses isolated Upstox live and historical data via replay.js; calculations are kept within Model Lab.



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
const SCANNER_CACHE_KEY="niftyscope-original-opportunities-v1";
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
  const alignedCount=ALIGNMENT_TFS.filter(tf=>alignment[tf]?.signal===x.signal).length,unavailableCount=ALIGNMENT_TFS.filter(tf=>alignment[tf]?.signal==="UNAVAILABLE").length;
  return '<tr><td><button class="scanner-symbol" data-symbol="'+x.symbol+'">'+x.symbol+'</button></td><td>₹'+Number(x.price).toLocaleString("en-IN",{maximumFractionDigits:2})+'</td><td class="'+(x.signal==="BUY"?"scanner-buy":"scanner-sell")+'">'+x.signal+'</td><td class="scanner-score">'+x.score+'/100</td><td>'+Number(x.rv||0).toFixed(2)+'×</td><td class="scanner-alignment"><b>'+alignedCount+'/8 aligned with '+x.signal+(unavailableCount?" · "+unavailableCount+" unavailable":"")+'</b><small>'+alignmentText+'</small></td><td>'+x.why+'<small class="scanner-factor-breakdown">'+breakdown+'</small></td></tr>';
 }).join(""):'<tr><td colspan="7">No saved BUY/SELL candidates for this timeframe. Press Scan stocks to run a fresh scan.</td></tr>';
 if(count){const buys=sorted.filter(x=>x.signal==="BUY").length,sells=sorted.filter(x=>x.signal==="SELL").length;count.textContent=sorted.length+" actionable · "+buys+" BUY / "+sells+" SELL"+(meta.unavailable!=null?" · "+meta.unavailable+" unavailable":"");}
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
 if(btn){btn.disabled=true;btn.textContent="Preparing 100 stocks…";}
 if(rows)rows.innerHTML='<tr><td colspan="6">Preparing the 100-stock lower-price NSE candidate pool…</td></tr>';
 const results=[],failures=[],overCap=[];let done=0,eligible=0;
 try{
  const directory=await window.NiftyScopePrivate.getStockDirectory();
  const listed=new Set((directory.stocks||[]).map(x=>x.symbol));
  const stocks=SCANNER_SYMBOLS.filter(symbol=>listed.has(symbol));
  if(stocks.length<50)throw new Error("Only "+stocks.length+" candidate symbols matched the current Nifty 500 directory. Scan stopped.");
  if(status)status.textContent="Checking recent cached candles first; refreshing stale data · "+stocks.length+" candidates · 0/"+stocks.length;
  const worker=async symbol=>{
   try{
    // Reuse a recent completed-candle cache on repeat scans. Calling Upstox for all 100 symbols on every click can exhaust the rate limit.
    const cached=window.NiftyScopePrivate.getCachedMarket(symbol,scanTf);
    const cacheAge=cached?.fetchedAt?Date.now()-Date.parse(cached.fetchedAt):Infinity;
    const scanCacheTtl={"1m":60_000,"5m":5*60_000,"15m":15*60_000,"30m":30*60_000,"1h":60*60_000,"2h":2*60*60_000,"4h":4*60*60_000,"1D":24*60*60_000,"1W":7*24*60*60_000}[scanTf]||60_000;
    const data=cached?.candles?.length>=50&&cacheAge<scanCacheTtl?cached:await window.NiftyScopePrivate.getMarket(symbol,scanTf);
    const price=Number(data.candles?.at(-1)?.close);
    if(!Number.isFinite(price)||price<=0)throw new Error("No valid latest price");
    if(price>1000){overCap.push(symbol);return;}
    eligible++;
    const value=await scannerEvaluate(symbol,data,scanTf);
    if(value&&value.symbol)results.push(value);else throw new Error("Invalid scoring response");
   }catch(e){failures.push(symbol+": "+(e?.message||"data unavailable"));}
   finally{done++;if(runId===scannerRunSequence){if(status)status.textContent="100-stock scan · "+done+"/"+stocks.length+" checked · "+eligible+" at ₹1,000 or below · "+results.length+" scored";if(btn)btn.textContent="Scanning "+done+"/"+stocks.length;}}
  };
  // Two concurrent historical-data requests keep pressure on Upstox low.
  for(let i=0;i<stocks.length;i+=2)await Promise.all(stocks.slice(i,i+2).map(worker));
  if(runId!==scannerRunSequence)return;
  const buyCandidates=results.filter(x=>x.signal==="BUY").sort((a,b)=>Number(b.score)-Number(a.score)).slice(0,12);
  const sellCandidates=results.filter(x=>x.signal==="SELL").sort((a,b)=>Number(a.score)-Number(b.score)).slice(0,8);
  // Target a 6:4 BUY/SELL split (12 BUY, 8 SELL). Never relabel a signal to force the ratio.
  const actionable=[...buyCandidates,...sellCandidates];
  // Alignment is informational only; it never changes the score, signal or ranking.
  if(status)status.textContent="Scoring complete · checking 8-timeframe alignment for top "+actionable.length+" opportunities…";
  const alignOne=async item=>{
   const readings={};
   for(const tf of ALIGNMENT_TFS){
    try{
     const cached=window.NiftyScopePrivate.getCachedMarket(item.symbol,tf);
     const age=cached?.fetchedAt?Date.now()-Date.parse(cached.fetchedAt):Infinity;
     const ttl={"5m":5*60_000,"15m":15*60_000,"30m":30*60_000,"1h":60*60_000,"2h":2*60*60_000,"4h":4*60*60_000,"1D":24*60*60_000,"1W":7*24*60*60_000}[tf];
     let data=cached;
     // Reuse completed candles for their natural timeframe lifetime; refetch only missing/expired caches.
     if(!cached?.candles||cached.candles.length<50||age>=ttl)data=await window.NiftyScopePrivate.getMarket(item.symbol,tf);
     const trend=independentTrend(data?.candles);
     readings[tf]=trend.signal==="INSUFFICIENT"?{signal:"INSUFFICIENT",reason:trend.reason||"NOT_ENOUGH_CANDLES"}:trend;
    }catch(e){readings[tf]={signal:"UNAVAILABLE",reason:e?.message||"DATA_FETCH_FAILED"};}
   }
   item.alignment=readings;
  };
  for(let i=0;i<actionable.length;i+=2){await Promise.all(actionable.slice(i,i+2).map(alignOne));if(runId!==scannerRunSequence)return;if(status)status.textContent="Trend alignment · "+Math.min(i+2,actionable.length)+"/"+actionable.length+" opportunities checked";}
  const savedAt=new Date().toISOString(),snapshot={savedAt,timeframe:scanTf,universe:"NIFTY500_PRICE_CAPPED_CANDIDATE_100",candidateCount:stocks.length,priceCap:1000,eligible,scored:results.length,results:actionable,overCap:overCap.length,unavailable:failures.length};
  try{localStorage.setItem(scannerCacheKey(scanTf),JSON.stringify(snapshot));}catch{}
  const firstFailure=failures[0]||"";
  renderOpportunityResults(actionable,{timeframe:scanTf,savedAt,unavailable:failures.length,status:"100-stock scan complete · "+eligible+" priced ≤ ₹1,000 · "+results.length+" scored · "+overCap.length+" above cap · "+failures.length+" unavailable · "+(firstFailure?"First error: "+firstFailure:"all requests completed")+" · target 12 BUY / 8 SELL (6:4)"});
 }catch(e){
  if(runId===scannerRunSequence){if(status)status.textContent="100-stock scan stopped: "+e.message;if(rows)rows.innerHTML='<tr><td colspan="6">Scan not completed: '+e.message+'</td></tr>';}
 }finally{if(runId===scannerRunSequence&&btn){btn.disabled=false;btn.textContent="↻ Scan 100 stocks (≤ ₹1,000)";}}
}
const scanButton=$("scanOpportunitiesBtn");
restoreOpportunitySnapshot(state.tf);
if(scanButton)scanButton.addEventListener("click",scanModelOpportunities);
const opportunityRows=$("opportunityRows");
if(opportunityRows)opportunityRows.addEventListener("click",e=>{const b=e.target.closest("[data-symbol]");if(b)choose(b.dataset.symbol);});

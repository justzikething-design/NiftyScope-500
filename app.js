let STOCKS=[["RELIANCE","Reliance Industries Ltd."],["HDFCBANK","HDFC Bank Ltd."],["ICICIBANK","ICICI Bank Ltd."],["INFY","Infosys Ltd."],["TCS","Tata Consultancy Services"],["SBIN","State Bank of India"],["BHARTIARTL","Bharti Airtel Ltd."],["ITC","ITC Ltd."],["LT","Larsen & Toubro Ltd."],["AXISBANK","Axis Bank Ltd."],["TATAMOTORS","Tata Motors Ltd."],["MARUTI","Maruti Suzuki India Ltd."],["SUNPHARMA","Sun Pharmaceutical Industries"],["BAJFINANCE","Bajaj Finance Ltd."],["KOTAKBANK","Kotak Mahindra Bank Ltd."]];
const state={symbol:"RELIANCE",tf:"1m",filter:"all",bars:[],liveConnected:false,liveQuote:null,marketData:null};
const $=id=>document.getElementById(id);
function marketSessionLabel(){return window.NiftyScopePrivate?.isMarketOpen()?"MARKET OPEN":"MARKET CLOSED · LATEST AVAILABLE DATA";}
async function loadNifty500Universe(){try{const [directory,index]=await Promise.all([window.NiftyScopePrivate.getStockDirectory(),window.NiftyScopePrivate.getUniverse()]);const members=new Set(index.stocks.map(x=>x.symbol));STOCKS=directory.stocks.map(x=>[x.symbol,x.name||x.symbol,members.has(x.symbol)]);const s=$("universeStatus");if(s)s.textContent=members.size+" official Nifty 500 constituents · type any other NSE stock to search Upstox";suggestions($("symbolInput").value);}catch(e){const s=$("universeStatus");if(s)s.textContent="NSE stock directory unavailable: "+e.message;}}
function sma(a,n){return a.length<n?null:a.slice(-n).reduce((s,x)=>s+x,0)/n}
function emaSeries(a,n){let k=2/(n+1),out=[],v=a[0];for(let i=0;i<a.length;i++){v=i===0?a[i]:a[i]*k+v*(1-k);out.push(v)}return out}
function rsi(a,n=14){if(a.length<=n)return null;let g=0,l=0;for(let i=a.length-n;i<a.length;i++){let d=a[i]-a[i-1];if(d>0)g+=d;else l-=d}let ag=g/n,al=l/n;return al===0?100:100-100/(1+ag/al)}
function atr(b,n=14){if(b.length<=n)return null;let tr=[];for(let i=1;i<b.length;i++)tr.push(Math.max(b[i].high-b[i].low,Math.abs(b[i].high-b[i-1].close),Math.abs(b[i].low-b[i-1].close)));return sma(tr,n)}
function macd(a){let f=emaSeries(a,12),s=emaSeries(a,26),m=f.map((v,i)=>v-s[i]),sig=emaSeries(m.slice(25),9);return {line:m.at(-1),signal:sig.at(-1),hist:m.at(-1)-sig.at(-1)}}
function adx(b,n=14){if(b.length<2*n+2)return null;let trs=[],pdm=[],mdm=[];for(let i=1;i<b.length;i++){let up=b[i].high-b[i-1].high,down=b[i-1].low-b[i].low;trs.push(Math.max(b[i].high-b[i].low,Math.abs(b[i].high-b[i-1].close),Math.abs(b[i].low-b[i-1].close)));pdm.push(up>down&&up>0?up:0);mdm.push(down>up&&down>0?down:0)}let tr=trs.slice(0,n).reduce((a,v)=>a+v,0),p=pdm.slice(0,n).reduce((a,v)=>a+v,0),m=mdm.slice(0,n).reduce((a,v)=>a+v,0),dx=[];for(let i=n;i<trs.length;i++){let pdi=100*p/(tr||1),mdi=100*m/(tr||1);dx.push(100*Math.abs(pdi-mdi)/(pdi+mdi||1));tr=tr-tr/n+trs[i];p=p-p/n+pdm[i];m=m-m/n+mdm[i]}return dx.length>=n?sma(dx.slice(-n),n):null}
function calc(){const b=state.bars;if(b.length<50)return null;const c=b.map(x=>x.close),last=b.at(-1),prev=b.at(-2),e20=emaSeries(c,20),e50=emaSeries(c,50),r=rsi(c),a=atr(b),m=macd(c),d=adx(b),avgVol=sma(b.filter(x=>x.volume!=null&&Number.isFinite(Number(x.volume))).map(x=>Number(x.volume)),20),rv=last.volume!=null&&Number.isFinite(Number(last.volume))&&avgVol>0?Number(last.volume)/avgVol:null,mid=sma(c,20),sd=Math.sqrt(c.slice(-20).reduce((s,x)=>s+(x-mid)**2,0)/20),upper=mid+2*sd,lower=mid-2*sd;
const indicators=[
{name:"EMA 20",value:e20.at(-1),cat:"trend",reading:last.close>e20.at(-1)?"Buy":"Sell",desc:"Price relative to short-term trend"},
{name:"EMA 50",value:e50.at(-1),cat:"trend",reading:last.close>e50.at(-1)?"Buy":"Sell",desc:"Price relative to medium-term trend"},
{name:"SMA 20",value:sma(c,20),cat:"trend",reading:last.close>sma(c,20)?"Buy":"Sell",desc:"20-period average price"},
{name:"SMA 50",value:sma(c,50),cat:"trend",reading:last.close>sma(c,50)?"Buy":"Sell",desc:"50-period average price"},
{name:"RSI (14)",value:r,cat:"momentum",reading:r<30?"Buy":r>70?"Sell":r>=50?"Buy":"Sell",desc:r<30?"Oversold zone":r>70?"Overbought zone":"Momentum midpoint"},
{name:"MACD histogram",value:m.hist,cat:"momentum",reading:m.hist>0?"Buy":"Sell",desc:"MACD momentum vs signal line"},
{name:"ADX (14)",value:d,cat:"momentum",reading:d==null?"Unavailable":d>25?"Buy":"Neutral",desc:d==null?"Insufficient OHLC candles for ADX":"Trend strength elevated or not established"},
{name:"ATR (14)",value:a,cat:"volatility",reading:"Context",desc:"Average true range; not directional"},
{name:"Bollinger %B",value:(last.close-lower)/(upper-lower),cat:"volatility",reading:last.close<lower?"Buy":last.close>upper?"Sell":"Neutral",desc:"Close position within 20-period bands"},
{name:"Relative volume",value:rv,cat:"volume",reading:rv==null?"Unavailable":rv>1.5?"Buy":rv<.7?"Sell":"Neutral",desc:rv==null?"Volume was not supplied for these candles":"Latest volume vs 20-bar average"},
{name:"OBV trend",value:obvSlope(b),cat:"volume",reading:obvSlope(b)==null?"Unavailable":obvSlope(b)>0?"Buy":"Sell",desc:obvSlope(b)==null?"OBV unavailable because candle volume is missing":"Recent on-balance volume direction"}
];return {b,last,prev,e20,e50,r,a,m,d,rv,indicators,mid,upper,lower}}
function obvSlope(b){if(b.length<12||b.slice(-12).some(x=>x.volume==null||!Number.isFinite(Number(x.volume))))return null;let o=0,arr=[];for(let i=1;i<b.length;i++){o+=Math.sign(b[i].close-b[i-1].close)*Number(b[i].volume);arr.push(o)}return arr.length>=10?arr.at(-1)-arr.at(-11):null}
function score(x){let groups={trend:0,momentum:0,participation:0,structure:0};let counts={trend:0,momentum:0,participation:0,structure:0};for(let q of x.indicators){let g=q.cat==="trend"?"trend":q.cat==="momentum"?"momentum":q.cat==="volume"?"participation":null;if(!g||!["Buy","Sell"].includes(q.reading))continue;groups[g]+=q.reading==="Buy"?1:-1;counts[g]++}let close=x.last.close,trend=50+(groups.trend/(counts.trend||1))*38,momentum=50+(groups.momentum/(counts.momentum||1))*35,participation=50+(groups.participation/(counts.participation||1))*28,structure=close>x.e50.at(-1)?68:38;let overall=Math.round(trend*.34+momentum*.25+participation*.18+structure*.23);return {trend:clamp(trend),momentum:clamp(momentum),participation:clamp(participation),structure,overall}}
function clamp(n){return Math.max(0,Math.min(100,Math.round(n)))}
function signal(s){return s>=75?"STRONG BUY":s>=60?"BUY BIAS":s>=43?"NEUTRAL":s>=25?"SELL BIAS":"STRONG SELL"}
function fmt(n){return n==null||!Number.isFinite(Number(n))?"Unavailable":Number(n).toFixed(2)}
function drawChart(x){let cv=$("priceChart"),ctx=cv.getContext("2d"),w=cv.clientWidth,h=190,dpr=window.devicePixelRatio||1;cv.width=w*dpr;cv.height=h*dpr;ctx.scale(dpr,dpr);ctx.clearRect(0,0,w,h);let b=x.b.slice(-75),vals=b.map(z=>z.close),min=Math.min(...vals)*.995,max=Math.max(...vals)*1.005,py=v=>h-15-(v-min)/(max-min)*(h-30),px=i=>8+i*(w-16)/(b.length-1);ctx.strokeStyle="#243146";ctx.lineWidth=1;for(let j=0;j<4;j++){let y=12+j*(h-24)/3;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke()}let e20=emaSeries(x.b.map(z=>z.close),20).slice(-75),e50=emaSeries(x.b.map(z=>z.close),50).slice(-75);function line(arr,color,width){ctx.beginPath();arr.forEach((v,i)=>i?ctx.lineTo(px(i),py(v)):ctx.moveTo(px(i),py(v)));ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()}line(vals,"#d4e2f4",1.7);line(e20,"#5dd6e8",1.4);line(e50,"#b58aff",1.2);ctx.fillStyle="#8795aa";ctx.font="9px DM Mono";ctx.fillText("₹"+Math.round(max),4,10);ctx.fillText("₹"+Math.round(min),4,h-2)}
function render(){let x=calc();if(!x){$("lastPrice").textContent="—";$("priceChange").textContent="No verified data";$("scoreValue").textContent="—";$("overallSignal").textContent="AWAITING UPSTOX";$("outlookTitle").textContent="Live data not available";$("outlookText").textContent="No technical score is calculated until real Upstox candles are loaded.";["trend","momentum","participation","structure"].forEach(k=>{$(k+"Score").textContent="—";$(k+"Bar").style.width="0%";});$("calcStatus").textContent="NO VERIFIED DATA";$("asOf").textContent="Waiting for authenticated Upstox candles";$("volRegime").textContent="Unavailable";$("atrValue").textContent="ATR(14) · unavailable";$("relVolume").textContent="—";$("rsiValue").textContent="—";$("rsiState").textContent="Unavailable";$("adxValue").textContent="—";$("adxState").textContent="Unavailable";const priceTag=document.querySelector(".price-panel .tag");if(priceTag)priceTag.textContent="NO VERIFIED DATA";$("indicatorRows").innerHTML="";$("contributionList").innerHTML="";$("levels").innerHTML="";$("alignment").innerHTML="";const cv=$("priceChart");cv.getContext("2d").clearRect(0,0,cv.width,cv.height);return;}let s=score(x),sig=signal(s.overall),positive=x.last.close>=x.prev.close;const gapEl=$("gapValue"),turnEl=$("turnoverValue"),rsEl=$("relativeStrength");
if(gapEl){const timed=x.b.filter(z=>z.time);if(timed.length){const day=timed.at(-1).time.slice(0,10),today=timed.filter(z=>z.time.slice(0,10)===day),prior=timed.filter(z=>z.time.slice(0,10)!==day);if(today.length&&prior.length){const prevClose=prior.at(-1).close,open=today[0].open;gapEl.textContent=((open/prevClose-1)*100).toFixed(2)+"%";}else gapEl.textContent="Insufficient prior-session candles";}else gapEl.textContent="Requires timestamped intraday candles";}
if(turnEl){const v=x.last.volume;turnEl.textContent=v!=null&&Number.isFinite(Number(v))?"₹"+(Number(v)*x.last.close).toLocaleString("en-IN",{maximumFractionDigits:0})+" estimated":"Unavailable · candle volume missing";}
if(rsEl)rsEl.closest("div")?.remove();
$("deliveryStatus")?.closest("div")?.remove();$("fnoStatus")?.closest("div")?.remove(); $("companyName").textContent=(STOCKS.find(z=>z[0]===state.symbol)||[state.symbol,state.symbol])[1];$("priceTitle").textContent=state.symbol+" · "+state.tf.toUpperCase();$("lastPrice").textContent="₹"+fmt(x.last.close);$("priceChange").innerHTML=(positive?"+":"")+(((x.last.close/x.prev.close)-1)*100).toFixed(2)+"% <small>Upstox</small>";$("priceChange").className=positive?"positive":"negative";$("scoreValue").textContent=s.overall;$("scoreRing").style.background="conic-gradient("+(s.overall>=60?"var(--green)":s.overall>=43?"var(--amber)":"var(--red)")+" 0 "+s.overall+"%,#263348 "+s.overall+"% 100%)";$("overallSignal").textContent=sig;$("overallSignal").className="signal-pill "+(s.overall>=60?"buy":s.overall<43?"sell":"neutral");$("outlookTitle").textContent=s.overall>=60?"Constructive technical backdrop":s.overall<43?"Weak technical backdrop":"Mixed / consolidating";$("outlookText").textContent="Composite built from trend, momentum, participation and price-structure modules. Not a probability forecast.";for(let [k,v] of Object.entries({trend:s.trend,momentum:s.momentum,participation:s.participation,structure:s.structure})){ $(k+"Score").textContent=v;$(k+"Bar").style.width=v+"%";$(k+"Bar").style.background=v>=60?"var(--green)":v<43?"var(--red)":"var(--amber)"}$("rsiValue").textContent=fmt(x.r);$("rsiState").textContent=x.r>70?"Momentum: overbought":x.r<30?"Momentum: oversold":x.r>=50?"Momentum: positive":"Momentum: negative";$("adxValue").textContent=fmt(x.d);$("adxState").textContent=x.d>25?"Trend strength: elevated":"Trend strength: not established";$("atrValue").textContent="ATR(14) · ₹"+fmt(x.a);$("volRegime").textContent=x.a/x.last.close>.025?"HIGH":x.a/x.last.close<.01?"LOW":"NORMAL";$("relVolume").textContent=fmt(x.rv)+"×";$("contributionList").innerHTML=[["Trend",s.trend],["Momentum",s.momentum],["Participation",s.participation],["Structure",s.structure]].map(([n,v])=>'<div class="contribution"><span>'+n+'</span><div class="bar"><i style="width:'+v+'%;background:'+(v>=60?"var(--green)":v<43?"var(--red)":"var(--amber)")+'"></i></div><b>'+v+'</b></div>').join("");$("indicatorRows").innerHTML=x.indicators.filter(q=>state.filter==="all"||q.cat===state.filter).map(q=>'<tr><td>'+q.name+'</td><td>'+fmt(q.value)+'</td><td><span class="reading '+(q.reading==="Buy"?"buy":q.reading==="Sell"?"sell":"neutral")+'">'+q.reading+'</span></td><td>'+q.desc+'</td></tr>').join("");let hi=Math.max(...x.b.slice(-25).map(z=>z.high)),lo=Math.min(...x.b.slice(-25).map(z=>z.low)),p=(hi+lo+x.last.close)/3;$("levels").innerHTML=[["R2",p+(hi-lo)*.5],["R1",2*p-lo],["PIVOT",p],["S1",2*p-hi],["S2",p-(hi-lo)*.5]].map(([n,v])=>'<div class="level"><span>'+n+'</span><b>₹'+fmt(v)+'</b></div>').join("");$("alignment").innerHTML=[["15m",s.overall>55?"BUY":s.overall<43?"SELL":"MIXED"],["1H",sig.replace(" BIAS","")],["4H",s.trend>55?"BUY":s.trend<43?"SELL":"MIXED"],["1D",s.structure>55?"BUY":"MIXED"],["1W",s.structure>60?"BUY":"MIXED"]].map(([t,v])=>'<div class="align-cell"><span>'+t+'</span><b>'+v+'</b></div>').join("");drawChart(x)}
function choose(sym){state.symbol=sym;state.bars=[];$("symbolInput").value=sym;$("symbolSuggestions").classList.add("hidden");render();loadPrivateUpstox();}
let stockSearchSequence=0,stockSearchTimer=null;
function paintStockSuggestions(list){
 $("symbolSuggestions").innerHTML=list.map(x=>'<button data-symbol="'+x[0]+'"><b>'+x[0]+'</b><small>'+x[1]+' · '+(x[2]?"NIFTY 500":"NSE LISTED")+'</small></button>').join("");
 $("symbolSuggestions").classList.toggle("hidden",!list.length);
}
async function suggestions(q){
 const query=String(q||"").trim(),seq=++stockSearchSequence;
 const local=STOCKS.filter(x=>x[0].includes(query.toUpperCase())||x[1].toLowerCase().includes(query.toLowerCase())).slice(0,10);
 paintStockSuggestions(local);
 if(query.length<2||!window.NiftyScopePrivate?.searchStocks)return;
 clearTimeout(stockSearchTimer);
 stockSearchTimer=setTimeout(async()=>{try{
  const remote=await window.NiftyScopePrivate.searchStocks(query);
  if(seq!==stockSearchSequence||$("symbolInput").value.trim()!==query)return;
  const members=new Set(STOCKS.filter(x=>x[2]).map(x=>x[0])),seen=new Set(local.map(x=>x[0]));
  paintStockSuggestions(local.concat(remote.filter(x=>!seen.has(x.symbol)).map(x=>[x.symbol,x.name,members.has(x.symbol)])).slice(0,12));
 }catch{}},250);
}
$("symbolInput").addEventListener("input",e=>suggestions(e.target.value));$("symbolInput").addEventListener("focus",e=>suggestions(e.target.value));$("symbolSuggestions").addEventListener("click",e=>{let b=e.target.closest("[data-symbol]");if(b)choose(b.dataset.symbol)});$("symbolDrop").onclick=()=>suggestions($("symbolInput").value);$("timeframes").addEventListener("click",e=>{let b=e.target.closest("[data-tf]");if(!b)return;state.tf=b.dataset.tf;document.querySelectorAll("[data-tf]").forEach(x=>x.classList.toggle("selected",x===b));state.bars=[];render();loadPrivateUpstox()});document.querySelectorAll(".filter").forEach(b=>b.onclick=()=>{state.filter=b.dataset.filter;document.querySelectorAll(".filter").forEach(x=>x.classList.toggle("active",x===b));render()});$("refreshBtn").onclick=()=>{if(state.liveConnected){loadPrivateUpstox();return;}state.bars=[];render();loadPrivateUpstox()};$("classicTab").onclick=()=>{location.href="./classic.html"};$("intelligenceTab").onclick=()=>{};window.addEventListener("resize",()=>{const x=calc();if(x)drawChart(x);});state.bars=[];render();


// Private Upstox connection: historical candles are only used after authenticated fetch succeeds.
async function loadPrivateUpstox() {
  const button = $("connectDataBtn");
  if (button) { button.disabled = true; button.textContent = "Connecting…"; }
  try {
    const data = await window.NiftyScopePrivate.getMarket(state.symbol, state.tf);
    if (!data) return;
    if(data.symbol)state.symbol=data.symbol;
    state.bars = data.candles.map(c => ({ open:c.open, high:c.high, low:c.low, close:c.close, volume:c.volume, time:c.time, timestamp:c.timestamp }));if(state.bars.length<50)throw new Error("Upstox returned fewer than 50 completed candles; technical score withheld.");
    state.liveQuote = data.quote;
    state.marketData = data;
    state.liveConnected = true;
    render();
    const status = $("marketStatus");
    if (status) status.innerHTML = "<i></i> "+marketSessionLabel();
    const banner = document.querySelector(".demo-banner");
    if (banner) banner.innerHTML = "<span>ⓘ</span><div><b>Upstox data connected.</b> Indicators use the latest completed exchange candles. When the market is closed, the latest available session remains displayed. Latest candle: " + (data.latestCandleTime||"not timestamped") + ". The live WebSocket stream updates automatically; candle and technical calculations are processed once per second when new ticks arrive.</div>";
    if (data.lastPrice != null) $("lastPrice").textContent = "₹" + Number(data.lastPrice).toLocaleString("en-IN", {minimumFractionDigits:2,maximumFractionDigits:2});
    if (data.quoteTimestamp) $("asOf").textContent = "Quote timestamp: " + data.quoteTimestamp;
    $("calcStatus").textContent = marketSessionLabel();
    $("asOf").textContent = "Latest candle: "+(data.latestCandleTime||"timestamp unavailable");
    updateLiveQuote(data.quote);
    if (button) button.textContent = "Refresh Upstox";
  } catch (error) {
    const status=$("marketStatus");if(status)status.innerHTML="<i></i> UPSTOX ERROR";
    state.bars=[];state.liveConnected=false;render();const banner=document.querySelector(".demo-banner");if(banner)banner.innerHTML="<span>ⓘ</span><div><b>UPSTOX DATA UNAVAILABLE.</b> "+error.message+" No generated prices or technical score are displayed.</div>";
    if (button) button.textContent = "Retry Upstox";
  } finally { if (button) button.disabled = false; }
}
$("connectDataBtn")?.addEventListener("click", () => loadPrivateUpstox());
$("timeframes")?.addEventListener("click", () => { if (window.NiftyScopePrivate.hasKey()) setTimeout(loadPrivateUpstox, 0); });


// Complete NSE equity search and automatic Upstox WebSocket updates.
function startLiveStream(){
 if(!state.liveConnected||!window.NiftyScopeLive)return;
 window.NiftyScopeLive.start(state.symbol,{
  onStatus:(status,detail)=>{const el=$("marketStatus");if(el)el.innerHTML="<i></i> "+(status==="connected"?"LIVE STREAM":status==="closed"?"MARKET CLOSED":"STREAM "+status.toUpperCase());if(status==="connected"){const banner=document.querySelector(".demo-banner");if(banner)banner.innerHTML="<span>●</span><div><b>LIVE STREAM CONNECTED.</b> Upstox ticks are processed automatically once per second. Candles and technical readings update without manual refresh.</div>";}if(status==="error"||status==="decode-error"){const banner=document.querySelector(".demo-banner");if(banner)banner.innerHTML="<span>ⓘ</span><div><b>LIVE STREAM RECOVERING.</b> "+detail+"</div>";}},
  onTick:tick=>{state.liveQuote={lastPrice:tick.lastPrice,previousClose:tick.previousClose,fetchedAt:new Date(tick.receivedAt).toISOString(),timestamp:tick.lastTradeTime};state.bars=window.NiftyScopeLive.updateBars(state.bars,state.tf,tick);render();updateLiveQuote(state.liveQuote);},\n  onPulse:(tick,meta)=>{if(!meta.newTick){render();updateLiveQuote(state.liveQuote);}}
 });
}
const originalLiveLoader=loadPrivateUpstox;
loadPrivateUpstox=async function(){await originalLiveLoader();if(state.liveConnected)startLiveStream();};
loadNifty500Universe();
if($("symbolInput"))$("symbolInput").addEventListener("keydown",e=>{if(e.key==="Enter"){const sym=e.target.value.trim().toUpperCase();if(sym){state.symbol=sym;state.bars=[];render();$("symbolSuggestions").classList.add("hidden");loadPrivateUpstox();}}});
if($("connectDataBtn"))setTimeout(()=>loadPrivateUpstox(),250);

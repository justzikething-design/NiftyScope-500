let STOCKS=[["RELIANCE","Reliance Industries Ltd."],["HDFCBANK","HDFC Bank Ltd."],["ICICIBANK","ICICI Bank Ltd."],["INFY","Infosys Ltd."],["TCS","Tata Consultancy Services"],["SBIN","State Bank of India"],["BHARTIARTL","Bharti Airtel Ltd."],["ITC","ITC Ltd."],["LT","Larsen & Toubro Ltd."],["AXISBANK","Axis Bank Ltd."],["TATAMOTORS","Tata Motors Ltd."],["MARUTI","Maruti Suzuki India Ltd."],["SUNPHARMA","Sun Pharmaceutical Industries"],["BAJFINANCE","Bajaj Finance Ltd."],["KOTAKBANK","Kotak Mahindra Bank Ltd."]];
const SCANNER_PRICE_CEILING=1000;
const SCANNER_TARGET=100;
const SCANNER_SYMBOLS=["BANKBARODA","PNB","CANBK","UNIONBANK","INDIANB","BANKINDIA","CENTRALBK","UCOBANK","MAHABANK","IOB","FEDERALBNK","IDFCFIRSTB","YESBANK","RBLBANK","BANDHANBNK","AUBANK","IDBI","J&KBANK","KARURVYSYA","SOUTHBANK","CUB","EQUITASBNK","UJJIVANSFB","NHPC","SJVN","IRFC","IREDA","HUDCO","NBCC","BHEL","BEL","IOC","BPCL","HPCL","GAIL","ONGC","OIL","COALINDIA","NMDC","NALCO","SAIL","NATIONALUM","PFC","RECLTD","RITES","IRCON","CONCOR","PETRONET","MGL","GUJGASLTD","IGL","AEGISCHEM","SUZLON","JPPOWER","RPOWER","IDEA","HFCL","TRIDENT","WELSPUNLIV","FSL","VARDHACRLC","JKLAKSHMI","ORIENTCEM","GNFC","CHAMBLFERT","GSFC","RCF","FACT","DEEPAKFERT","AARTIIND","IOLCP","GRANULES","NATCOPHARM","AUROPHARMA","BIOCON","SYNGENE","ZEEL","MANAPPURAM","IEX","MOTHERSON","ASHOKLEY","TATAPOWER","ADANIPOWER","JINDALSTEL","TATASTEEL","JSWSTEEL","HINDZINC","VEDL","HINDALCO","CESC","TORNTPOWER","NH","CROMPTON","VOLTAS","BLUESTARCO","WHIRLPOOL","RELAXO","BATAINDIA","CAMPUS","CREDITACC","M&MFIN","L&TFH","ABCAPITAL","CHOLAHLDNG","LICHSGFIN","CANFINHOME","JBCHEPHARM","PFIZER","IPCALAB","LALPATHLAB","METROPOLIS","FORTIS","MAXHEALTH","ASTERDM","SUNTV","NETWORK18","TV18BRDCST","PVRINOX","DEVYANI","JUBLFOOD","WESTLIFE","EDELWEISS","IIFL","MOTILALOFS","BIRLACORPN","RAMCOCEM","JKCEMENT","INDIACEM","GSPL","KNRCON","PNCINFRA","KALPATPOWR","ENGINERSIN","RVNL","RAILTEL","TITAGARH","E2E","ROUTE","LATENTVIEW","ZENSARTECH","BSOFT","SONATSOFTW","CYIENT","MASTEK","INTELLECT","COFORGE","PERSISTENT","KPITTECH"];
const ORIGINAL_PREFERENCE_KEY="niftyscope.original.last-selection.v1";
function readOriginalPreferences(){try{const v=JSON.parse(localStorage.getItem(ORIGINAL_PREFERENCE_KEY)||"null");const validTf=["1m","5m","15m","30m","1h","2h","4h","1D","1W"];return {symbol:typeof v?.symbol==="string"&&/^[A-Z0-9&_-]{1,30}$/.test(v.symbol)?v.symbol:"RELIANCE",tf:validTf.includes(v?.tf)?v.tf:"1m"};}catch{return {symbol:"RELIANCE",tf:"1m"};}}
const originalPreferences=readOriginalPreferences();
const state={symbol:originalPreferences.symbol,tf:originalPreferences.tf,filter:"all",bars:[],liveConnected:false,liveQuote:null,tradePlanBars:{intraday:[],swing:[]}};
function saveOriginalPreferences(){try{localStorage.setItem(ORIGINAL_PREFERENCE_KEY,JSON.stringify({symbol:state.symbol,tf:state.tf,savedAt:Date.now()}));}catch{}}
const $=id=>document.getElementById(id);
function sma(a,n){return a.length<n?null:a.slice(-n).reduce((s,x)=>s+x,0)/n}
function emaSeries(a,n){let k=2/(n+1),out=[],v=a[0];for(let i=0;i<a.length;i++){v=i===0?a[i]:a[i]*k+v*(1-k);out.push(v)}return out}
function rsi(a,n=14){if(a.length<=n)return null;let g=0,l=0;for(let i=a.length-n;i<a.length;i++){let d=a[i]-a[i-1];if(d>0)g+=d;else l-=d}let ag=g/n,al=l/n;return al===0?100:100-100/(1+ag/al)}
function atr(b,n=14){if(b.length<=n)return null;let tr=[];for(let i=1;i<b.length;i++)tr.push(Math.max(b[i].high-b[i].low,Math.abs(b[i].high-b[i-1].close),Math.abs(b[i].low-b[i-1].close)));return sma(tr,n)}
function macd(a){let f=emaSeries(a,12),s=emaSeries(a,26),m=f.map((v,i)=>v-s[i]),sig=emaSeries(m.slice(25),9);return {line:m.at(-1),signal:sig.at(-1),hist:m.at(-1)-sig.at(-1)}}
function adx(b,n=14){if(b.length<2*n+2)return null;let trs=[],pdm=[],mdm=[];for(let i=1;i<b.length;i++){let up=b[i].high-b[i-1].high,down=b[i-1].low-b[i].low;trs.push(Math.max(b[i].high-b[i].low,Math.abs(b[i].high-b[i-1].close),Math.abs(b[i].low-b[i-1].close)));pdm.push(up>down&&up>0?up:0);mdm.push(down>up&&down>0?down:0)}let tr=sma(trs,n),p=sma(pdm,n),m=sma(mdm,n);if(!tr)return null;let dx=100*Math.abs(100*p/tr-100*m/tr)/(100*p/tr+100*m/tr||1);return dx}
function calc(){const b=(Array.isArray(state.bars)?state.bars:[]).filter(c=>!c.forming);if(b.length<50)return null;const c=b.map(x=>x.close),last=b.at(-1),prev=b.at(-2),e20=emaSeries(c,20),e50=emaSeries(c,50),r=rsi(c),a=atr(b),m=macd(c),d=adx(b),avgVol=sma(b.map(x=>x.volume),20),rv=last.volume/avgVol,mid=sma(c,20),sd=Math.sqrt(c.slice(-20).reduce((s,x)=>s+(x-mid)**2,0)/20),upper=mid+2*sd,lower=mid-2*sd;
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
function buildRealisticPlan(rawBars,mode){
 const bars=(rawBars||[]).filter(b=>[b.open,b.high,b.low,b.close].every(v=>Number.isFinite(Number(v)))).slice(-160);
 const minimum=mode==="intraday"?35:35;
 if(bars.length<minimum)return {state:"NO DATA",reason:"Need at least 35 valid "+(mode==="intraday"?"15-minute":"daily")+" candles to calculate reliable levels."};
 const closes=bars.map(b=>Number(b.close)),last=bars.at(-1),entry=Number(last.close),atrValue=atr(bars,14);
 if(!(entry>0&&atrValue>0))return {state:"NO TRADE",reason:"Volatility or price data is invalid."};
 const e20=emaSeries(closes,20).at(-1),e50=emaSeries(closes,50).at(-1),r=rsi(closes,14);
 const bullish=entry>e20&&e20>e50&&r>=45&&r<=78;
 const bearish=mode==="intraday"&&entry<e20&&e20<e50&&r>=22&&r<=58;
 if(!bullish&&!bearish)return {state:"NO TRADE",reason:mode==="intraday"?"No aligned 15m trend and momentum. Wait for a confirmed long or intraday short.":"No aligned daily bullish trend. Delivery equity plan is BUY-only; no overnight short is suggested."};
 const isLong=bullish,lookback=mode==="intraday"?10:12,prior=bars.slice(-lookback-1,-1);
 const buffer=atrValue*(mode==="intraday"?.15:.20);
 const swingLow=Math.min(...prior.map(b=>Number(b.low))),swingHigh=Math.max(...prior.map(b=>Number(b.high)));
 const atrFloor=atrValue*(mode==="intraday"?1.1:1.5);
 const stop=isLong?Math.min(entry-atrFloor,swingLow-buffer):Math.max(entry+atrFloor,swingHigh+buffer);
 const risk=Math.abs(entry-stop),riskPct=risk/entry*100;
 if(!Number.isFinite(risk)||risk<=0||risk>atrValue*(mode==="intraday"?2.5:3.0))return {state:"NO TRADE",reason:"The structural stop is too wide relative to current ATR. Skipping the setup is safer than forcing a target."};
 const history=bars.slice(-(mode==="intraday"?40:35),-1);
 const pivots=[];
 for(let i=2;i<history.length-2;i++){
  const b=history[i],prev=history[i-1],next=history[i+1];
  if(isLong&&b.high>=prev.high&&b.high>=next.high&&b.high>entry+risk*.75)pivots.push(Number(b.high));
  if(!isLong&&b.low<=prev.low&&b.low<=next.low&&b.low<entry-risk*.75)pivots.push(Number(b.low));
 }
 const levels=[...new Set(pivots)].sort((a,b)=>isLong?a-b:b-a);
 const sign=isLong?1:-1;
 const project=(rr)=>entry+sign*risk*rr;
 const first=levels.find(v=>Math.abs(v-entry)>=risk*.85&&Math.abs(v-entry)<=risk*1.6);
 const second=levels.find(v=>Math.abs(v-entry)>=risk*1.45&&Math.abs(v-entry)<=risk*2.8&&(!first||Math.abs(v-first)>=risk*.35));
 const target1=first||project(mode==="intraday"?1.2:1.5);
 const target2=second||project(mode==="intraday"?2:2.2);
 if((target1-entry)*sign<risk*.8||(target2-entry)*sign<risk*1.3)return {state:"NO TRADE",reason:"Nearby supply/demand leaves insufficient room for a realistic reward relative to the stop."};
 const rr1=Math.abs(target1-entry)/risk,rr2=Math.abs(target2-entry)/risk;
 return {state:isLong?"BUY":"SELL",entry,stop,target1,target2,risk,riskPct,atr:atrValue,rr1,rr2,source:mode==="intraday"?"15m":"1D",mode,reason:mode==="intraday"?"15-minute ATR and the recent 10-bar swing structure; SELL is intraday-only.":"Daily ATR and recent 12-session structure; BUY-only for a 3–5 session equity hold."};
}
function updateTradePlan(x,s){
 const el=$("tradePlan");if(!el)return;
 const plans=state.tradePlanBars||{};
 const money=v=>"₹"+Number(v).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
 const card=(title,p,mode)=>{
  if(!p||p.state==="NO DATA"||p.state==="NO TRADE")return '<section class="trade-plan-variant"><h3>'+title+'</h3><div class="trade-plan-empty"><b>'+(p?.state||"AWAITING DATA")+'</b><span>'+(p?.reason||"Waiting for verified candles.")+'</span></div></section>';
  return '<section class="trade-plan-variant"><h3>'+title+' · '+p.state+'</h3><div class="trade-plan-grid"><div><span>ENTRY REFERENCE</span><b>'+money(p.entry)+'</b></div><div><span>STOP LOSS</span><b class="plan-stop">'+money(p.stop)+'</b><small>'+p.riskPct.toFixed(2)+'% risk/share</small></div><div><span>TARGET 1 · STRUCTURE</span><b>'+money(p.target1)+'</b><small>'+p.rr1.toFixed(2)+'R</small></div><div><span>TARGET 2 · EXTENSION</span><b>'+money(p.target2)+'</b><small>'+p.rr2.toFixed(2)+'R</small></div></div><p class="trade-plan-note">Based on '+p.source+' candles · ATR(14) '+money(p.atr)+'. '+p.reason+' Levels are estimates, not guaranteed fills.</p></section>';
 };
 const intraday=buildRealisticPlan(plans.intraday,"intraday"),swing=buildRealisticPlan(plans.swing,"swing");
 el.innerHTML='<div class="trade-plan-head"><span class="trade-plan-side">REALISTIC TRADE LEVELS</span><small>'+state.symbol+' · recalculated from dedicated timeframes</small></div><div class="trade-plan-variants">'+card("INTRADAY",intraday,"intraday")+card("3–5 DAY EQUITY",swing,"swing")+'</div><p class="trade-plan-note">Entry is the latest completed candle close, not a live executable order. Recalculate before entry; gaps, circuits, liquidity, brokerage, taxes and slippage can change actual risk. Never widen the stop to avoid a loss.</p>';
}

function signal(s){return s>=75?"STRONG BUY":s>=60?"BUY BIAS":s>=43?"NEUTRAL":s>=25?"SELL BIAS":"STRONG SELL"}
function fmt(n){return n==null?"—":Number(n).toFixed(2)}
function drawChart(x){let cv=$("priceChart"),ctx=cv.getContext("2d"),w=cv.clientWidth,h=190,dpr=window.devicePixelRatio||1;cv.width=w*dpr;cv.height=h*dpr;ctx.scale(dpr,dpr);ctx.clearRect(0,0,w,h);let b=x.b.slice(-75),vals=b.map(z=>z.close),min=Math.min(...vals)*.995,max=Math.max(...vals)*1.005,py=v=>h-15-(v-min)/(max-min)*(h-30),px=i=>8+i*(w-16)/(b.length-1);ctx.strokeStyle="#243146";ctx.lineWidth=1;for(let j=0;j<4;j++){let y=12+j*(h-24)/3;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke()}let e20=emaSeries(x.b.map(z=>z.close),20).slice(-75),e50=emaSeries(x.b.map(z=>z.close),50).slice(-75);function line(arr,color,width){ctx.beginPath();arr.forEach((v,i)=>i?ctx.lineTo(px(i),py(v)):ctx.moveTo(px(i),py(v)));ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()}line(vals,"#d4e2f4",1.7);line(e20,"#5dd6e8",1.4);line(e50,"#b58aff",1.2);ctx.fillStyle="#8795aa";ctx.font="9px DM Mono";ctx.fillText("₹"+Math.round(max),4,10);ctx.fillText("₹"+Math.round(min),4,h-2)}
function updateStockIntelligence(x,s){
 const title=$("intelligenceTitle"),summary=$("intelligenceSummary"),positive=$("intelligencePositive"),risks=$("intelligenceRisks"),action=$("intelligenceAction"),confidence=$("intelligenceConfidence");
 if(!title||!summary)return;
 if(!x||!s){title.textContent="Waiting for sufficient market data";summary.textContent="No analysis is produced until enough valid candles are available.";positive.innerHTML="<li>Awaiting readings</li>";risks.innerHTML="<li>Awaiting readings</li>";action.textContent="Wait for verified market data.";confidence.textContent="NO DATA";return;}
 const c=x.last.close,e20=x.e20.at(-1),e50=x.e50.at(-1),r=Number.isFinite(x.r)?x.r:50,atrValue=Number.isFinite(x.a)?x.a:0,rv=Number.isFinite(x.rv)?x.rv:0;
 const up=c>e20&&e20>e50,down=c<e20&&e20<e50,macdUp=x.m.hist>0;
 const prior=x.b.slice(-21,-1),hi=Math.max(...prior.map(z=>z.high)),lo=Math.min(...prior.map(z=>z.low));
 const breakout=c>hi,breakdown=c<lo,dist=atrValue>0?Math.abs(c-e20)/atrValue:0;
 const good=[],bad=[];
 if(up)good.push("Price is above EMA20 and EMA50, with the short EMA above the medium EMA.");
 else if(down)bad.push("Price is below EMA20 and EMA50; the short-term trend is bearish.");
 else bad.push("EMA20/EMA50 alignment is mixed; trend confirmation is incomplete.");
 if(macdUp)good.push("MACD histogram is positive, indicating positive momentum.");else bad.push("MACD histogram is negative, so momentum is not currently supportive.");
 if(r>=52&&r<=68)good.push("RSI at "+r.toFixed(1)+" is in a constructive momentum zone.");
 else if(r>70)bad.push("RSI at "+r.toFixed(1)+" is elevated; chasing may expose the trade to a pullback.");
 else if(r<45)bad.push("RSI at "+r.toFixed(1)+" shows weak momentum.");
 if(rv>=1.5)good.push("Recent volume is "+rv.toFixed(2)+"× its 20-candle average, supporting participation.");
 else if(rv<.8)bad.push("Relative volume is only "+rv.toFixed(2)+"× average; participation is weak.");
 if(breakout)good.push("Price has moved above the recent 20-candle high.");
 else if(breakdown)bad.push("Price has moved below the recent 20-candle low.");
 else bad.push("Price remains inside the recent 20-candle range; breakout confirmation is absent.");
 if(dist>1.8)bad.push("Price is "+dist.toFixed(1)+" ATR away from EMA20, increasing pullback risk.");
 const direction=up&&s.overall>=60?"BULLISH":down&&s.overall<=40?"BEARISH":"MIXED";
 title.textContent=direction+" · "+s.overall+"/100 technical score";
 summary.textContent=state.symbol+" at ₹"+c.toLocaleString("en-IN",{maximumFractionDigits:2})+" on "+state.tf.toUpperCase()+". RSI "+r.toFixed(1)+", MACD histogram "+x.m.hist.toFixed(4)+", ATR ₹"+(atrValue||0).toFixed(2)+" ("+(atrValue/c*100).toFixed(2)+"% of price), relative volume "+rv.toFixed(2)+"×. "+(breakout?"The latest close is above the recent range high.":breakdown?"The latest close is below the recent range low.":"Price is still inside its recent range.");
 positive.innerHTML=(good.length?good:["No strong bullish confirmation is present."]).map(v=>"<li>"+v+"</li>").join("");
 risks.innerHTML=(bad.length?bad:["No major technical warning detected in the available readings."]).map(v=>"<li>"+v+"</li>").join("");
 let advice;
 if(up&&s.overall>=65&&r<72&&dist<1.8)advice="Action: bullish conditions are constructive. Avoid chasing a stretched candle; look for a pullback that holds EMA20 or a clean continuation close. Place risk below the relevant swing support.";
 else if(down&&s.overall<=40)advice="Action: bearish conditions are present. This can be considered only as an intraday short setup; do not carry a naked equity short overnight.";
 else if(r>72||dist>=1.8)advice="Action: wait. Price is extended or momentum is hot; let it cool and reassess after a pullback or consolidation.";
 else advice="Action: wait for confirmation. A stronger setup needs trend alignment, improving momentum and volume participation to agree.";
 action.textContent=advice;
 confidence.textContent=s.overall>=75?"STRONG ALIGNMENT":s.overall>=60?"MODERATE ALIGNMENT":"MIXED / DEVELOPING";
}
function render(){let x=calc();if(!x){$("lastPrice").textContent="—";$("priceChange").textContent="Select cached candles";$("scoreValue").textContent="—";$("overallSignal").textContent="AWAITING REPLAY";$("outlookTitle").textContent="No replay data loaded";$("outlookText").textContent="Choose a cached date and candle position below to calculate a historical snapshot.";["trend","momentum","participation","structure"].forEach(k=>{$(k+"Score").textContent="—";$(k+"Bar").style.width="0%";});$("indicatorRows").innerHTML="";$("contributionList").innerHTML="";$("levels").innerHTML="";$("alignment").innerHTML="";updateTradePlan(null,null);updateStockIntelligence(null,null);return;}let s=score(x),sig=signal(s.overall),positive=x.last.close>=x.prev.close;updateTradePlan(x,s);updateStockIntelligence(x,s); $("companyName").textContent=(STOCKS.find(z=>z[0]===state.symbol)||[state.symbol,state.symbol])[1];$("priceTitle").textContent=state.symbol+" · "+state.tf.toUpperCase();$("lastPrice").textContent="₹"+fmt(x.last.close);$("priceChange").innerHTML=(positive?"+":"")+(((x.last.close/x.prev.close)-1)*100).toFixed(2)+"% <small>replay</small>";$("priceChange").className=positive?"positive":"negative";$("scoreValue").textContent=s.overall;$("scoreRing").style.background="conic-gradient("+(s.overall>=60?"var(--green)":s.overall>=43?"var(--amber)":"var(--red)")+" 0 "+s.overall+"%,#263348 "+s.overall+"% 100%)";$("overallSignal").textContent=sig;$("overallSignal").className="signal-pill "+(s.overall>=60?"buy":s.overall<43?"sell":"neutral");$("outlookTitle").textContent=s.overall>=60?"Constructive technical backdrop":s.overall<43?"Weak technical backdrop":"Mixed / consolidating";$("outlookText").textContent="Composite built from trend, momentum, participation and price-structure modules. Not a probability forecast.";for(let [k,v] of Object.entries({trend:s.trend,momentum:s.momentum,participation:s.participation,structure:s.structure})){ $(k+"Score").textContent=v;$(k+"Bar").style.width=v+"%";$(k+"Bar").style.background=v>=60?"var(--green)":v<43?"var(--red)":"var(--amber)"}$("rsiValue").textContent=fmt(x.r);$("rsiState").textContent=x.r>70?"Momentum: overbought":x.r<30?"Momentum: oversold":x.r>=50?"Momentum: positive":"Momentum: negative";$("adxValue").textContent=fmt(x.d);$("adxState").textContent=x.d>25?"Trend strength: elevated":"Trend strength: not established";$("atrValue").textContent="ATR(14) · ₹"+fmt(x.a);$("volRegime").textContent=x.a/x.last.close>.025?"HIGH":x.a/x.last.close<.01?"LOW":"NORMAL";$("relVolume").textContent=fmt(x.rv)+"×";$("contributionList").innerHTML=[["Trend",s.trend],["Momentum",s.momentum],["Participation",s.participation],["Structure",s.structure]].map(([n,v])=>'<div class="contribution"><span>'+n+'</span><div class="bar"><i style="width:'+v+'%;background:'+(v>=60?"var(--green)":v<43?"var(--red)":"var(--amber)")+'"></i></div><b>'+v+'</b></div>').join("");$("indicatorRows").innerHTML=x.indicators.filter(q=>state.filter==="all"||q.cat===state.filter).map(q=>'<tr><td>'+q.name+'</td><td>'+fmt(q.value)+'</td><td><span class="reading '+(q.reading==="Buy"?"buy":q.reading==="Sell"?"sell":"neutral")+'">'+q.reading+'</span></td><td>'+q.desc+'</td></tr>').join("");let hi=Math.max(...x.b.slice(-25).map(z=>z.high)),lo=Math.min(...x.b.slice(-25).map(z=>z.low)),p=(hi+lo+x.last.close)/3;$("levels").innerHTML=[["R2",p+(hi-lo)*.5],["R1",2*p-lo],["PIVOT",p],["S1",2*p-hi],["S2",p-(hi-lo)*.5]].map(([n,v])=>'<div class="level"><span>'+n+'</span><b>₹'+fmt(v)+'</b></div>').join("");renderBaseTrendAlignment();loadMultiTimeframeTrendAlignment();drawChart(x)}
// Independent multi-timeframe alignment. Every timeframe runs the same calc()/score()/signal()
// pipeline used by the main selected-timeframe panel, so a timeframe's signal is invariant
// when the user switches the chart timeframe.
const ALIGNMENT_TIMEFRAMES=["1m","5m","15m","30m","1h","2h","4h","1D","1W"];
const alignmentDataCache=new Map();
const alignmentInFlight=new Map();
let alignmentRequestSequence=0,alignmentAbortController=null;
const ALIGNMENT_DURATION={"1m":60000,"5m":300000,"15m":900000,"30m":1800000,"1h":3600000,"2h":7200000,"4h":14400000,"1D":86400000,"1W":604800000};
// Live alignment always uses one shared wall-clock cutoff, never the currently selected chart's last candle.
// Historical replay uses the close of the selected replay candle as its common as-of point.
function alignmentAsOf(options={}){
 if(options.forceLive)return Date.now();
 if(state.replayMode==="live")return Number(state.marketAsOf)||Date.now();
 const last=state.bars?.at(-1);
 if(!last)return Date.now();
 const stamp=Number(last.timestamp)||Date.parse(last.time);
 return stamp+(ALIGNMENT_DURATION[state.tf]||60000);
}
function alignmentDate(ts){
 return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(ts));
}
function alignmentBucketKey(tf,asOf){
 const date=alignmentDate(asOf),midnight=Date.parse(date+"T00:00:00+05:30"),sessionStart=midnight+555*60000,sessionClose=midnight+930*60000;
 if(window.NiftyScopePrivate?.isMarketOpen&&!window.NiftyScopePrivate.isMarketOpen())return date+"|CLOSED";
 if(tf==="1D")return date+(asOf>=sessionClose?"|CLOSED":"|PRE-CLOSE");
 if(tf==="1W"){
  const day=new Date(midnight).getUTCDay(),mondayOffset=(day+6)%7;
  return "WEEK|"+new Date(midnight-mondayOffset*86400000).toISOString().slice(0,10);
 }
 const minutes=({"1m":1,"5m":5,"15m":15,"30m":30,"1h":60,"2h":120,"4h":240})[tf]||1;
 if(asOf<sessionStart)return date+"|PRE-OPEN";
 const elapsed=Math.min(375,Math.max(0,(asOf-sessionStart)/60000));
 return date+"|"+Math.floor(elapsed/minutes);
}
function alignmentCompletedBars(bars,tf,asOf,liveMode=state.replayMode==="live"){
 return (bars||[]).filter(c=>{
  const stamp=Number(c.timestamp)||Date.parse(c.time);
  if(!Number.isFinite(stamp))return false;
  // Match the main market-data module's completed-candle policy for NSE daily candles.
  if(tf==="1D"&&liveMode){
   const date=alignmentDate(stamp);
   const sessionClose=Date.parse(date+"T15:30:00+05:30");
   return sessionClose<=asOf;
  }
  return stamp+(ALIGNMENT_DURATION[tf]||60000)<=asOf;
 });
}
function alignmentSignalForBars(bars){
 const previous=state.bars;
 try{
  state.bars=Array.isArray(bars)?bars:[];
  const x=calc();
  if(!x)return {signal:"N/A",score:null,count:0};
  const s=score(x);
  return {signal:signal(s.overall),score:s.overall,count:state.bars.length,overall:s.overall};
 }finally{state.bars=previous;}
}
async function getAlignmentBars(symbol,tf,asOf,selectedBars=null,forceLive=false,signal=null){
 if(!forceLive&&symbol===state.symbol&&tf===state.tf&&Array.isArray(selectedBars)&&selectedBars.length)return selectedBars;
 const historical=!forceLive&&state.replayMode!=="live";
 const date=alignmentDate(asOf);
 const cacheKey=symbol+"|"+tf+"|"+(historical?date:"LIVE");
 const bucket=historical?date:alignmentBucketKey(tf,asOf);
 const cached=alignmentDataCache.get(cacheKey);
 if(cached?.bucket===bucket)return alignmentCompletedBars(cached.bars,tf,asOf,!historical);
 const requestKey=cacheKey+"|"+bucket;
 const pendingAlignment=alignmentInFlight.get(requestKey);
 if(pendingAlignment&&!pendingAlignment.signal?.aborted)return pendingAlignment.promise;
 const task=(async()=>{
  const data=historical
   ? await window.NiftyScopePrivate.getHistoricalMarket(symbol,tf,date,{signal})
   : await window.NiftyScopePrivate.getMarket(symbol,tf,{candlesOnly:true,signal});
  const raw=Array.isArray(data?.candles)?data.candles:[];
  if(!raw.length)throw new Error("No "+tf+" candles returned");
  alignmentDataCache.set(cacheKey,{bucket,bars:raw});
  while(alignmentDataCache.size>600)alignmentDataCache.delete(alignmentDataCache.keys().next().value);
  const bars=alignmentCompletedBars(raw,tf,asOf,!historical);
  if(!bars.length)throw new Error("No completed "+tf+" candles available at the common as-of time");
  return bars;
 })();
 const alignmentEntry={promise:task,signal};alignmentInFlight.set(requestKey,alignmentEntry);
 try{return await task;}
 finally{if(alignmentInFlight.get(requestKey)===alignmentEntry)alignmentInFlight.delete(requestKey);}
}
function renderBaseTrendAlignment(){
 const panel=$("alignment");if(!panel)return;
 panel.innerHTML=ALIGNMENT_TIMEFRAMES.map(tf=>'<div class="align-cell" data-align-tf="'+tf+'"><span>'+tf.toUpperCase()+'</span><b class="align-loading">LOADING</b><small class="align-score">Waiting for shared as-of snapshot</small></div>').join("");
}
async function loadMultiTimeframeTrendAlignment(){
 const panel=$("alignment");
 if(!panel||!window.NiftyScopePrivate?.getMarket||!state.symbol)return;
 if(alignmentAbortController)alignmentAbortController.abort();
 alignmentAbortController=new AbortController();
 const signal=alignmentAbortController.signal;
 const sequence=++alignmentRequestSequence,symbol=state.symbol,selectedTf=state.tf;
 const asOf=alignmentAsOf(),selectedBars=(state.bars||[]).map(c=>({...c}));
 const historical=state.replayMode!=="live";
 if(!historical){const selectedKey=symbol+"|"+selectedTf+"|LIVE";alignmentDataCache.set(selectedKey,{bucket:alignmentBucketKey(selectedTf,asOf),bars:selectedBars.filter(c=>!c.forming)});}
 const results=await Promise.all(ALIGNMENT_TIMEFRAMES.map(async tf=>{
  try{
   const bars=await getAlignmentBars(symbol,tf,asOf,selectedBars,false,signal);
   if(!bars||bars.length<50)return {tf,signal:"N/A",score:null,count:bars?.length||0,reason:"Need at least 50 completed candles"};
   return {tf,...alignmentSignalForBars(bars)};
  }catch(e){return {tf,signal:"N/A",score:null,count:0,reason:e?.message||"Data unavailable"};}
 }));
 if(sequence!==alignmentRequestSequence||symbol!==state.symbol||selectedTf!==state.tf)return;
 const selected=results.find(x=>x.tf===selectedTf);
 if(selected&&selectedBars.length>=50){
  const main=calc();
  if(main)Object.assign(selected,alignmentSignalForBars(selectedBars));
 }
 panel.innerHTML=results.map(x=>{
  const cls=x.signal.includes("BUY")?"align-buy":x.signal.includes("SELL")?"align-sell":"align-neutral";
  const detail=x.score==null?(x.reason||"Unavailable"):"Score "+x.score+"/100 · "+x.count+" candles";
  return '<div class="align-cell" data-align-tf="'+x.tf+'"><span>'+x.tf.toUpperCase()+'</span><b class="'+cls+'">'+x.signal+'</b><small class="align-score">'+detail+'</small></div>';
 }).join("");
 const note=$("alignmentStatus");
 if(note)note.textContent=(historical?"Historical as-of ":"Common live as-of ")+new Date(asOf).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})+" IST · all nine signals use the same cutoff and the chart's exact calculation"+(results.some(x=>x.signal==="N/A")?" · unavailable timeframes are not scored":"");
}
function choose(sym){state.symbol=sym;saveOriginalPreferences();$("symbolInput").value=sym;$("symbolSuggestions").classList.add("hidden");if(typeof modelLoadLatest==="function")modelLoadLatest()}
let modelStockSearchSequence=0,modelStockSearchTimer=null;
function positionModelSuggestions(){const box=$("symbolSuggestions"),anchor=$("symbolInput");if(!box||!anchor||box.classList.contains("hidden"))return;const r=anchor.getBoundingClientRect(),vv=window.visualViewport,viewTop=vv?vv.offsetTop:0,viewHeight=vv?vv.height:window.innerHeight,viewBottom=viewTop+viewHeight,gap=8;const below=Math.max(0,viewBottom-r.bottom-gap),above=Math.max(0,r.top-viewTop-gap);const openAbove=below<180&&above>below;const maxHeight=Math.max(100,Math.min(420,(openAbove?above:below)-gap));box.style.position="fixed";box.style.left=Math.max(8,Math.min(r.left,window.innerWidth-Math.max(r.width,220)-8))+"px";box.style.width=Math.min(Math.max(r.width,220),window.innerWidth-16)+"px";box.style.right="auto";box.style.top=openAbove?"auto":(r.bottom+gap)+"px";box.style.bottom=openAbove?(window.innerHeight-r.top+gap)+"px":"auto";box.style.maxHeight=maxHeight+"px";box.style.overflowY="auto";box.style.zIndex="99999";}
function paintModelSuggestions(list){const box=$("symbolSuggestions");box.innerHTML=list.map(x=>'<button data-symbol="'+x[0]+'"><b>'+x[0]+'</b><small>'+x[1]+' · '+(x[2]?"NIFTY 500":"NSE LISTED")+'</small></button>').join("");box.classList.toggle("hidden",!list.length);if(list.length)positionModelSuggestions();}
async function suggestions(q){const query=String(q||"").trim(),seq=++modelStockSearchSequence;const local=STOCKS.filter(x=>x[0].includes(query.toUpperCase())||x[1].toLowerCase().includes(query.toLowerCase())).slice(0,10);paintModelSuggestions(local);if(query.length<2||!window.NiftyScopePrivate?.searchStocks)return;clearTimeout(modelStockSearchTimer);modelStockSearchTimer=setTimeout(async()=>{try{const remote=await window.NiftyScopePrivate.searchStocks(query);if(seq!==modelStockSearchSequence||$("symbolInput").value.trim()!==query)return;const members=new Set(STOCKS.filter(x=>x[2]).map(x=>x[0])),seen=new Set(local.map(x=>x[0]));paintModelSuggestions(local.concat(remote.filter(x=>!seen.has(x.symbol)).map(x=>[x.symbol,x.name,members.has(x.symbol)])).slice(0,12));}catch{}},250);}
window.addEventListener("resize",positionModelSuggestions);window.addEventListener("scroll",positionModelSuggestions,true);window.visualViewport?.addEventListener("resize",positionModelSuggestions);window.visualViewport?.addEventListener("scroll",positionModelSuggestions);$("symbolInput").addEventListener("input",e=>suggestions(e.target.value));$("symbolInput").addEventListener("focus",e=>suggestions(e.target.value));$("symbolSuggestions").addEventListener("click",e=>{let b=e.target.closest("[data-symbol]");if(b)choose(b.dataset.symbol)});$("symbolDrop").onclick=()=>suggestions($("symbolInput").value);$("timeframes").addEventListener("click",e=>{let b=e.target.closest("[data-tf]");if(!b)return;state.tf=b.dataset.tf;saveOriginalPreferences();document.querySelectorAll("[data-tf]").forEach(x=>x.classList.toggle("selected",x===b));if(typeof modelLoadLatest==="function")modelLoadLatest();restoreOpportunitySnapshot("1m+5m+15m+1h+4h+1D",scannerMode())});document.querySelectorAll(".filter").forEach(b=>b.onclick=()=>{state.filter=b.dataset.filter;document.querySelectorAll(".filter").forEach(x=>x.classList.toggle("active",x===b));render()});$("refreshBtn").onclick=()=>{state.bars=[];render()};window.addEventListener("resize",()=>{const x=calc();if(x)drawChart(x);});$("symbolInput").addEventListener("change",e=>{const sym=e.target.value.trim().toUpperCase();if(sym){state.symbol=sym;saveOriginalPreferences();}});$("symbolInput").addEventListener("keydown",e=>{if(e.key==="Enter"){const sym=e.target.value.trim().toUpperCase();if(sym){state.symbol=sym;saveOriginalPreferences();}}});document.querySelectorAll("[data-tf]").forEach(b=>b.classList.toggle("selected",b.dataset.tf===state.tf));$("symbolInput").value=state.symbol;saveOriginalPreferences();state.bars=[];render();


async function loadModelStockDirectory(){try{const index=await window.NiftyScopePrivate.getUniverse();STOCKS=index.stocks.map(x=>[x.symbol,x.name||x.symbol,true]);const el=$("universeStatus");if(el)el.textContent=index.stocks.length+" official Nifty 500 constituents · type any other NSE stock to search Upstox";}catch(e){const el=$("universeStatus");if(el)el.textContent="Nifty 500 list unavailable: "+e.message;}}
loadModelStockDirectory();
// Interface 03 uses isolated Upstox live and historical data via replay.js; calculations are kept within Model Lab.



const SCANNER_CACHE_KEY="niftyscope-original-opportunities-v6-retracement-research";
let scannerRunSequence=0;
function scannerMode(){return $("scannerMode")?.value==="swing"?"swing":"intraday";}
function scannerCacheKey(tf=state.tf,mode=scannerMode()){return SCANNER_CACHE_KEY+"-"+mode+"-"+String(tf||"1m");}
function renderOpportunityResults(results,meta={}){
 const rows=$("opportunityRows"),researchRows=$("retracementRows"),status=$("scannerStatus");if(!rows)return;
 const mode=meta.mode||scannerMode();
 const actionable=(results||[]).filter(x=>x.signal==="BUY"||(mode==="intraday"&&x.signal==="SELL"));
 const buys=actionable.filter(x=>x.signal==="BUY").sort((a,b)=>b.score-a.score).slice(0,20);
 const sells=actionable.filter(x=>x.signal==="SELL").sort((a,b)=>a.score-b.score).slice(0,5);
 const sorted=[...buys,...sells];
 rows.innerHTML=sorted.length?sorted.map(x=>'<tr><td><button class="scanner-symbol" data-symbol="'+x.symbol+'">'+x.symbol+'</button></td><td>₹'+Number(x.price).toLocaleString("en-IN",{maximumFractionDigits:2})+'</td><td class="'+(x.signal==="BUY"?"scanner-buy":"scanner-sell")+'">'+x.signal+'</td><td class="scanner-score">'+x.score+'/100</td><td>'+String(x.why||"").replace(/[<>]/g,"")+'</td></tr>').join(""):'<tr><td colspan="5">No confirmed '+(mode==="swing"?"3–5 day BUY":"intraday BUY / SELL")+' signals in the latest scan.</td></tr>';
 const research=(meta.researchResults||[]).slice().sort((a,b)=>b.researchScore-a.researchScore).slice(0,10);
 if(researchRows)researchRows.innerHTML=research.length?research.map(x=>'<tr><td><button class="scanner-symbol" data-symbol="'+x.symbol+'">'+x.symbol+'</button></td><td>₹'+Number(x.price).toLocaleString("en-IN",{maximumFractionDigits:2})+'</td><td class="scanner-score">'+String(x.trend||"RETRACE WATCH")+'</td><td class="scanner-score">'+x.researchScore+'/100</td><td>'+String(x.why||"").replace(/[<>]/g,"")+'</td></tr>').join(""):'<tr><td colspan="5">No clear higher-timeframe trend with a 1m/5m retracement condition in this scan.</td></tr>';
 if(status)status.textContent=meta.status||"Last scan · "+(meta.timeframe||state.tf)+" · "+(meta.savedAt?new Date(meta.savedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}):"time unavailable")+" · "+buys.length+" BUY"+(mode==="intraday"?" · "+sells.length+" SELL":"")+" · "+research.length+" research watches";
}
function restoreOpportunitySnapshot(tf=state.tf,mode=scannerMode()){
 try{const saved=JSON.parse(localStorage.getItem(scannerCacheKey(tf,mode))||"null");
  if(saved&&Array.isArray(saved.results))renderOpportunityResults(saved.results,{timeframe:tf,mode,savedAt:saved.savedAt,status:"Showing saved "+(mode==="swing"?"3–5 day":"intraday")+" scan · "+(saved.savedAt?new Date(saved.savedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})+" IST":""),researchResults:saved.researchResults||[]});
  else renderOpportunityResults([],{timeframe:tf,mode,status:"Ready · run a manual "+(mode==="swing"?"3–5 day BUY":"intraday BUY / SELL")+" scan"});
 }catch{renderOpportunityResults([],{timeframe:tf,mode,status:"No saved actionable signals for this setup yet"});}
}
function classifyScannerTimeframe(result){
 const signal=String(result?.signal||"").toUpperCase();
 if(signal.includes("BUY"))return "BUY";
 if(signal.includes("SELL"))return "SELL";
 if(signal.includes("NEUTRAL"))return "NEUTRAL";
 return signal==="N/A"?"UNKNOWN":"MIXED";
}
function scannerTrendDirection(evaluations){
 const high=["1h","4h","1D"].map(tf=>evaluations[tf]).filter(Boolean);
 const buys=high.filter(x=>x.state==="BUY").length,sells=high.filter(x=>x.state==="SELL").length;
 if(buys>=2)return {direction:"BULLISH",count:buys,confidence:high.filter(x=>x.state==="BUY").reduce((s,x)=>s+x.score,0)/buys};
 if(sells>=2)return {direction:"BEARISH",count:sells,confidence:high.filter(x=>x.state==="SELL").reduce((s,x)=>s+(100-x.score),0)/sells};
 return {direction:"MIXED",count:Math.max(buys,sells),confidence:0};
}
async function scannerPrefilterSymbol(symbol,asOf){
 const bars=await getAlignmentBars(symbol,"1h",asOf,null,true);
 if(!Array.isArray(bars)||bars.length<50)throw new Error("1H has only "+(bars?.length||0)+" completed candles");
 const reading=alignmentSignalForBars(bars),stateName=classifyScannerTimeframe(reading);
 if(stateName!=="BUY"&&stateName!=="SELL")return null;
 return {symbol,state:stateName,score:reading.score,price:Number(bars.at(-1).close),bars:bars.length};
}
// The broad 100-stock pass uses one 1H request per symbol. Detailed six-timeframe
// analysis is reserved for the strongest 12 directional candidates to control API use.
async function scannerEvaluateMultiTimeframe(symbol,mode,asOf=alignmentAsOf({forceLive:true}),prefilter=null){
 const frames=["1m","5m","15m","1h","4h","1D"],evaluations={},errors=[];
 for(const tf of frames){
  try{
   if(tf==="1h"&&prefilter){evaluations[tf]={...prefilter,state:prefilter.state};continue;}
   const bars=await getAlignmentBars(symbol,tf,asOf,null,true);
   if(!Array.isArray(bars)||bars.length<50)throw new Error(tf+" has only "+(bars?.length||0)+" completed candles");
   const reading=alignmentSignalForBars(bars);
   if(reading.signal==="N/A")throw new Error(tf+" calculation unavailable");
   evaluations[tf]={...reading,state:classifyScannerTimeframe(reading),price:Number(bars.at(-1).close),bars:bars.length};
  }catch(e){errors.push(tf+": "+(e?.message||"data unavailable"));}
 }
 const required=["1m","5m","15m","1h","4h","1D"];
 const missing=required.filter(tf=>!evaluations[tf]);
 if(missing.length)return {error:errors.join(" | ")||"Missing timeframe data: "+missing.join(", "),evaluations};
 const highTrend=scannerTrendDirection(evaluations);
 const high=["1h","4h","1D"].map(tf=>evaluations[tf]);
 const highBuys=high.filter(x=>x.state==="BUY").length,highSells=high.filter(x=>x.state==="SELL").length;
 const low=["1m","5m"].map(tf=>evaluations[tf]);
 const lowPullbacks=low.filter(x=>highTrend.direction==="BULLISH"?(x.state==="SELL"||x.state==="NEUTRAL"||x.state==="MIXED"):(highTrend.direction==="BEARISH"?(x.state==="BUY"||x.state==="NEUTRAL"||x.state==="MIXED"):false)).length;
 const highScore=high.reduce((sum,x)=>sum+(highTrend.direction==="BEARISH"?100-x.score:x.score),0)/high.length;
 const baseScore=highScore*.65+evaluations["15m"].score*.2+evaluations["5m"].score*.1+evaluations["1m"].score*.05;
 let signal="WATCH",score=0;
 if(mode==="intraday"){
  const low5=evaluations["5m"].state,low15=evaluations["15m"].state;
  const buyAligned=(low5==="MIXED"||low5==="NEUTRAL"||low5==="BUY")&&low15==="BUY"&&highBuys>=2;
  const sellAligned=(low5==="MIXED"||low5==="NEUTRAL"||low5==="SELL")&&low15==="SELL"&&highSells>=2;
  if(buyAligned){signal="BUY";score=Math.round(Math.min(100,Math.max(0,baseScore+10+(low5==="MIXED"||low5==="NEUTRAL"?8:5)+highBuys*7)));}
  else if(sellAligned){signal="SELL";score=Math.round(Math.min(100,Math.max(0,baseScore+10+(low5==="MIXED"||low5==="NEUTRAL"?8:5)+highSells*7)));}
 }else if(highBuys===3&&lowPullbacks>=1){
  signal="BUY";score=Math.round(Math.min(100,Math.max(0,baseScore+lowPullbacks*8+highBuys*8)));
 }
 let research=null;
 if(highTrend.direction!=="MIXED"&&lowPullbacks>=1){
  const low1=evaluations["1m"].state,low5=evaluations["5m"].state;
  const divergence=x=>highTrend.direction==="BULLISH"?(x==="SELL"?2:x==="NEUTRAL"||x==="MIXED"?1:0):(x==="BUY"?2:x==="NEUTRAL"||x==="MIXED"?1:0);
  const researchScore=Math.min(99,Math.round(highTrend.count*22+divergence(low1)*12+divergence(low5)*12+Math.max(0,highTrend.confidence-60)*.35));
  research={symbol,signal:"RETRACE WATCH",trend:highTrend.direction==="BULLISH"?"BULLISH TREND · PULLBACK":"BEARISH TREND · BOUNCE",researchScore,price:Number(evaluations["5m"].price||evaluations["1m"].price),why:"1m "+evaluations["1m"].signal+" · 5m "+evaluations["5m"].signal+" · 15m "+evaluations["15m"].signal+" · 1H "+evaluations["1h"].signal+" · 4H "+evaluations["4h"].signal+" · 1D "+evaluations["1D"].signal+" · research only; wait for reversal confirmation",timeframes:Object.fromEntries(required.map(tf=>[tf,{state:evaluations[tf].state,signal:evaluations[tf].signal,score:evaluations[tf].score,price:evaluations[tf].price,bars:evaluations[tf].bars}]))};
 }
 const why="1m "+evaluations["1m"].signal+" · 5m "+evaluations["5m"].signal+" · 15m "+evaluations["15m"].signal+" · 1H "+evaluations["1h"].signal+" · 4H "+evaluations["4h"].signal+" · 1D "+evaluations["1D"].signal;
 const price=Number(evaluations["5m"].price||evaluations["15m"].price);
 const primary=mode==="intraday"?evaluations["15m"]:evaluations["1h"];
 return {symbol,signal,score,price,why,mode,asOf,timeframes:Object.fromEntries(required.map(tf=>[tf,{state:evaluations[tf].state,signal:evaluations[tf].signal,score:evaluations[tf].score,price:evaluations[tf].price,bars:evaluations[tf].bars}])),analysis:{summary:why,highTimeframeBuys:highBuys,highTimeframeSells:highSells,lowTimeframePullbacks:lowPullbacks},primary,research};
}
async function scanModelOpportunities(){
 const mode=scannerMode(),scanTf="1m+5m+15m+1h+4h+1D",scanAsOf=alignmentAsOf({forceLive:true}),runId=++scannerRunSequence,btn=$("scanOpportunitiesBtn"),status=$("scannerStatus"),rows=$("opportunityRows");
 if(!window.NiftyScopePrivate){if(status)status.textContent="Scanner stopped: market-data module is unavailable.";return;}
 if(btn){btn.disabled=true;btn.textContent="Scanning…";}
 if(rows)rows.innerHTML='<tr><td colspan="5">Screening 100 stocks for a directional 1H trend…</td></tr>';
 if(status)status.textContent="Stage 1/2 · broad 1H trend screen · 100 stocks…";
 const failures=[],prefiltered=[];let completed=0,validData=0;
 const candidates=SCANNER_SYMBOLS.slice(0,SCANNER_TARGET);
 const prefilterWorker=async symbol=>{
  try{
   const item=await scannerPrefilterSymbol(symbol,scanAsOf);
   if(item&&Number(item.price)>0&&Number(item.price)<=SCANNER_PRICE_CEILING)prefiltered.push(item);
   else if(item&&Number(item.price)>SCANNER_PRICE_CEILING)failures.push(symbol+": above ₹"+SCANNER_PRICE_CEILING+" price limit");
  }catch(e){failures.push(symbol+": "+(e?.message||"1H data unavailable"));}
  finally{completed++;if(runId===scannerRunSequence&&status)status.textContent="Stage 1/2 · "+completed+"/"+candidates.length+" screened · "+prefiltered.length+" directional candidates";}
 };
 try{
  for(let i=0;i<candidates.length;i+=3)await Promise.all(candidates.slice(i,i+3).map(prefilterWorker));
  prefiltered.sort((a,b)=>Math.abs(b.score-50)-Math.abs(a.score-50));
  const shortlist=prefiltered.slice(0,12),results=[],researchResults=[];
  if(rows)rows.innerHTML='<tr><td colspan="5">Stage 2/2 · detailed 1m, 5m, 15m, 1H, 4H and 1D evaluation · '+shortlist.length+' candidates…</td></tr>';
  if(status)status.textContent="Stage 2/2 · detailed retracement and trend analysis · "+shortlist.length+" shortlisted stocks…";
  let detailed=0;
  const fullWorker=async item=>{
   try{
    const scored=await scannerEvaluateMultiTimeframe(item.symbol,mode,scanAsOf,item);
    if(scored.error)throw new Error(scored.error);
    validData++;
    if(Number(scored.price)>0&&Number(scored.price)<=SCANNER_PRICE_CEILING){
     if(scored.signal==="BUY"||(mode==="intraday"&&scored.signal==="SELL"))results.push(scored);
     if(scored.research)researchResults.push(scored.research);
    }
   }catch(e){failures.push(item.symbol+": "+(e?.message||"detailed timeframe data unavailable"));}
   finally{detailed++;if(runId===scannerRunSequence&&status)status.textContent="Stage 2/2 · "+detailed+"/"+shortlist.length+" detailed · "+researchResults.length+" retracement research candidates";}
  };
  for(let i=0;i<shortlist.length;i+=2)await Promise.all(shortlist.slice(i,i+2).map(fullWorker));
  const actionable=results.filter(x=>x.signal==="BUY"||(mode==="intraday"&&x.signal==="SELL"));
  researchResults.sort((a,b)=>b.researchScore-a.researchScore);
  const snapshot={savedAt:new Date().toISOString(),asOf:new Date(scanAsOf).toISOString(),timeframe:scanTf,mode,results:actionable,researchResults:researchResults.slice(0,10),unavailable:failures.length,analysed:completed,shortlisted:shortlist.length,validData};
  try{localStorage.setItem(scannerCacheKey(scanTf,mode),JSON.stringify(snapshot));}catch{}
  if(runId===scannerRunSequence&&scannerMode()===mode){
   const finalStatus="Scan complete · "+completed+"/"+candidates.length+" screened · "+shortlist.length+" detailed · "+actionable.length+" actionable · "+snapshot.researchResults.length+" retracement research watches"+(failures.length?" · "+failures.length+" data gaps":"")+" · "+new Date(snapshot.savedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})+" IST";
   renderOpportunityResults(actionable,{timeframe:scanTf,mode,savedAt:snapshot.savedAt,status:finalStatus,researchResults:snapshot.researchResults});
   if(!actionable.length&&!snapshot.researchResults.length&&failures.length&&status)status.textContent=finalStatus+" First issue: "+failures.slice(0,2).join(" | ");
  }
 }catch(e){
  if(runId===scannerRunSequence&&status)status.textContent="Scanner error: "+(e?.message||"Unknown error");
  if(rows)rows.innerHTML='<tr><td colspan="5">Scanner error: '+String(e?.message||"Unknown error").replace(/[<>]/g,"")+'</td></tr>';
 }finally{if(runId===scannerRunSequence&&btn){btn.disabled=false;btn.textContent="↻ Scan opportunities";}}
}
const scanButton=$("scanOpportunitiesBtn");
restoreOpportunitySnapshot("1m+5m+15m+1h+4h+1D",scannerMode());
if(scanButton){scanButton.textContent="↻ Scan opportunities";scanButton.addEventListener("click",scanModelOpportunities);}
$("scannerMode")?.addEventListener("change",()=>restoreOpportunitySnapshot("1m+5m+15m+1h+4h+1D",scannerMode()));
const opportunityRows=$("opportunityRows"),retracementRows=$("retracementRows");
for(const tableBody of [opportunityRows,retracementRows])if(tableBody)tableBody.addEventListener("click",e=>{const b=e.target.closest("[data-symbol]");if(b)choose(b.dataset.symbol);});

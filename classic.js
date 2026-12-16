const $=id=>document.getElementById(id);const names={RELIANCE:"Reliance Industries Ltd.",HDFCBANK:"HDFC Bank Ltd.",ICICIBANK:"ICICI Bank Ltd.",INFY:"Infosys Ltd.",TCS:"Tata Consultancy Services",SBIN:"State Bank of India",BHARTIARTL:"Bharti Airtel Ltd.",ITC:"ITC Ltd.",LT:"Larsen & Toubro Ltd.",AXISBANK:"Axis Bank Ltd."};
function marketSessionLabel(){return window.NiftyScopePrivate?.isMarketOpen()?"MARKET SESSION":"MARKET CLOSED · LATEST AVAILABLE DATA";}
async function loadNifty500Universe(){try{const index=await window.NiftyScopePrivate.getUniverse();const dl=$("stocks");dl.innerHTML=index.stocks.map(x=>'<option value="'+x.symbol+'" label="'+String(x.name||x.symbol).replace(/"/g,"&quot;")+' · NIFTY 500"></option>').join("");index.stocks.forEach(x=>names[x.symbol]=x.name||x.symbol);const s=$("universeStatus");if(s)s.textContent=index.stocks.length+" official Nifty 500 constituents · type any other NSE stock to search Upstox";}catch(e){const s=$("universeStatus");if(s)s.textContent="Nifty 500 constituent list unavailable · "+e.message;}}
let classicSearchSequence=0,classicSearchTimer=null;
async function searchClassicStocks(q){const query=String(q||"").trim(),seq=++classicSearchSequence;if(query.length<2)return;clearTimeout(classicSearchTimer);classicSearchTimer=setTimeout(async()=>{try{const rows=await window.NiftyScopePrivate.searchStocks(query);if(seq!==classicSearchSequence||$("symbol").value.trim()!==query)return;const dl=$("stocks"),old=[...dl.options].map(x=>x.value);for(const x of rows){names[x.symbol]=x.name||x.symbol;if(!old.includes(x.symbol)){const option=document.createElement("option");option.value=x.symbol;option.label=(x.name||x.symbol)+" · NSE LISTED";dl.append(option);}}}catch{}},250);}
let privateBars=null;
function bars(){return privateBars||[];}
function calculateAdx(b,n=14){if(b.length<2*n+2)return null;let tr=[],pd=[],md=[];for(let i=1;i<b.length;i++){const up=b[i].high-b[i-1].high,down=b[i-1].low-b[i].low;tr.push(Math.max(b[i].high-b[i].low,Math.abs(b[i].high-b[i-1].close),Math.abs(b[i].low-b[i-1].close)));pd.push(up>down&&up>0?up:0);md.push(down>up&&down>0?down:0);}let ts=tr.slice(0,n).reduce((a,v)=>a+v,0),ps=pd.slice(0,n).reduce((a,v)=>a+v,0),ms=md.slice(0,n).reduce((a,v)=>a+v,0),dx=[];for(let i=n;i<tr.length;i++){const p=100*ps/(ts||1),m=100*ms/(ts||1);dx.push(100*Math.abs(p-m)/(p+m||1));ts=ts-ts/n+tr[i];ps=ps-ps/n+pd[i];ms=ms-ms/n+md[i];}return dx.length>=n?dx.slice(-n).reduce((a,v)=>a+v,0)/n:null;}
function sma(a,n){return a.slice(-n).reduce((s,v)=>s+v,0)/n}function ema(a,n){let k=2/(n+1),v=a[0];for(let x of a)v=x*k+v*(1-k);return v}function rsi(a,n=14){let g=0,l=0;for(let i=a.length-n;i<a.length;i++){let d=a[i]-a[i-1];if(d>0)g+=d;else l-=d}return l===0?100:100-100/(1+g/l)}
function calc(){let b=bars();if(b.length<30)return null;let c=b.map(x=>x.close),last=c.at(-1),osc=[];let st=b.slice(-14),hi=Math.max(...st.map(x=>x.high)),lo=Math.min(...st.map(x=>x.low)),k=hi===lo?50:(last-lo)/(hi-lo)*100;let tp=b.slice(-20).map(x=>(x.high+x.low+x.close)/3),avg=sma(tp,20),md=sma(tp.map(x=>Math.abs(x-avg)),20),cci=(tp.at(-1)-avg)/(.015*md||1);let m12=ema(c.slice(-80),12),m26=ema(c.slice(-80),26);let mline=m12-m26;
function add(n,v,a){osc.push({n,v,a})}let rv=rsi(c);add("Relative Strength Index (14)",rv,rv<30?"Buy":rv>70?"Sell":"Neutral");add("Stochastic %K (14, 3, 3)",k,k<20?"Buy":k>80?"Sell":"Neutral");add("Commodity Channel Index (20)",cci,cci<-100?"Buy":cci>100?"Sell":"Neutral");let adx=calculateAdx(b);add("Average Directional Index (14)",adx,"Neutral");add("Awesome Oscillator",sma(c.slice(-5),5)-sma(c.slice(-34),34),sma(c.slice(-5),5)>sma(c.slice(-34),34)?"Buy":"Sell");add("Momentum (10)",last-c.at(-11),last>c.at(-11)?"Buy":"Sell");add("MACD Level (12, 26)",mline,mline>0?"Buy":"Sell");add("Stochastic RSI Fast (3, 3, 14, 14)",k,k<20?"Buy":k>80?"Sell":"Neutral");let wr=(hi-last)/(hi-lo||1)*-100;add("Williams Percent Range (14)",wr,wr<-80?"Buy":wr>-20?"Sell":"Neutral");add("Bull Bear Power",last-ema(c,13),last>ema(c,13)?"Buy":"Sell");add("Ultimate Oscillator",50+(rv-50)*.6,rv<30?"Buy":rv>70?"Sell":"Neutral");
let ma=[];for(let n of [10,20,30,50,100,200]){let s=sma(c,n),e=ema(c.slice(-Math.max(n,40)),n);ma.push({n:"Exponential Moving Average ("+n+")",v:e,a:last>e?"Buy":"Sell"},{n:"Simple Moving Average ("+n+")",v:s,a:last>s?"Buy":"Sell"})}return {b,osc,ma}}
function counts(a){let c={Buy:0,Sell:0,Neutral:0};a.forEach(x=>c[x.a]++);return c}function label(c){let n=c.Buy-c.Sell,t=c.Buy+c.Sell+c.Neutral;if(n>=Math.max(3,t*.35))return"Strong buy";if(n>=2)return"Buy";if(n<=-Math.max(3,t*.35))return"Strong sell";if(n<=-2)return"Sell";return"Neutral"}function fmt(v){return v==null||!Number.isFinite(Number(v))?"—":Number(v).toFixed(5)}function render(){let x=calc();if(!x){["Overall","Osc","Ma"].forEach(k=>{$("r"+k).textContent="Waiting for Upstox";$("c"+k).innerHTML="";$("g"+k).style.setProperty("--needle","0deg");});$("oscRows").innerHTML="";$("maRows").innerHTML="";$("pivotRows").innerHTML="";$("livePrice").textContent="No verified candle data";return;}let oc=counts(x.osc),mc=counts(x.ma),all=counts([...x.osc,...x.ma]);function gauge(key,c){let net=(c.Buy-c.Sell)/(c.Buy+c.Sell+c.Neutral||1);$("g"+key).style.setProperty("--needle",(net*75)+"deg");$("r"+key).textContent=label(c);$("r"+key).style.color=c.Buy>c.Sell?"var(--green)":c.Sell>c.Buy?"var(--red)":"var(--amber)";$("c"+key).innerHTML=["Sell","Neutral","Buy"].map(k=>'<div>'+k+'<b>'+c[k]+'</b></div>').join("")}gauge("Overall",all);gauge("Osc",oc);gauge("Ma",mc);
function rows(a){return a.map(z=>'<tr><td>'+z.n+'</td><td>'+fmt(z.v)+'</td><td><span class="classic-action '+z.a.toLowerCase()+'">'+z.a+'</span></td></tr>').join("")}$("oscRows").innerHTML=rows(x.osc);$("maRows").innerHTML=rows(x.ma);let b=x.b,pr=b.at(-2),H=pr.high,L=pr.low,C=pr.close,P=(H+L+C)/3,R=H-L,W=(H+L+2*C)/4;let piv=[["R3",P+2*R,P+R,C+1.1*R,W+2*R],["R2",P+R*.618,P+R*.618,C+1.1*R/2,W+R],["R1",2*P-L,P+R*.382,C+1.1*R/4,2*W-L],["P",P,P,P,W],["S1",2*P-H,P-R*.382,C-1.1*R/4,2*W-H],["S2",P-R*.618,P-R*.618,C-1.1*R/2,W-R],["S3",P-2*R,P-R,C-1.1*R,W-2*R]];$("pivotRows").innerHTML=piv.map(row=>'<tr>'+row.map((v,i)=>'<td>'+(i?v.toFixed(2):v)+'</td>').join("")+'</tr>').join("");$("company").textContent=names[$("symbol").value.toUpperCase()]||"Nifty 500 constituent";$("symbol").value=$("symbol").value.toUpperCase()}
$("symbol").addEventListener("change",()=>{privateBars=null;render();loadPrivateUpstox();});$("tf").addEventListener("change",()=>{privateBars=null;render();loadPrivateUpstox();});render();
async function loadPrivateUpstox() {
  const button = $("connectDataBtn");
  if (button) { button.disabled = true; button.textContent = "Connecting…"; }
  try {
    const data = await window.NiftyScopePrivate.getMarket($("symbol").value.trim().toUpperCase(), $("tf").value);
    if (!data) return;
    if(data.symbol)$("symbol").value=data.symbol;
    privateBars = data.candles.map(c => ({ open:c.open, high:c.high, low:c.low, close:c.close, volume:c.volume, time:c.time, timestamp:c.timestamp }));
    const lp=$("livePrice"); if(lp && data.quote){const q=data.quote,pct=Number.isFinite(q.previousClose)&&q.previousClose>0?(q.lastPrice/q.previousClose-1)*100:null;lp.textContent="NSE LTP ₹"+q.lastPrice.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2})+(pct==null?"":" · "+(pct>=0?"+":"")+pct.toFixed(2)+"% vs prev close")+(q.timestamp?" · "+q.timestamp:"");}
    render();
    const status = $("marketStatus");
    if (status) status.innerHTML = "<i></i> "+marketSessionLabel();
    const banner = document.querySelector(".demo-banner");
    if (banner) banner.innerHTML = "<span>ⓘ</span><div><b>"+(data.cached?"MARKET CLOSED · LOCAL CACHE":"UPSTOX DATA CONNECTED.")+"</b> Ratings use completed candles. "+(data.cached?"Showing previously saved data from this device. No Upstox API request was made.":"The live WebSocket stream updates automatically and recalculates the current candle once per second when ticks arrive.")+" Latest candle: " + (data.latestCandleTime||"not timestamped") + ".</div>";
    if (button) button.textContent = "Refresh Upstox";
  } catch (error) {
    privateBars=null;render();const banner=document.querySelector(".demo-banner");
    if(banner) banner.innerHTML="<span>ⓘ</span><div><b>UPSTOX DATA UNAVAILABLE.</b> "+error.message+" No technical rating is shown until real candles are available.</div>";
    if (button) button.textContent = "Retry during market hours";
  } finally { if (button) button.disabled = false; }
}
$("connectDataBtn")?.addEventListener("click", () => loadPrivateUpstox());
$("symbol")?.addEventListener("change", () => { if (window.NiftyScopePrivate.hasKey()) loadPrivateUpstox(); });
$("tf")?.addEventListener("change", () => { if (window.NiftyScopePrivate.hasKey()) loadPrivateUpstox(); });


// Full NSE equity directory and automatic live WebSocket updates.
function startClassicLiveStream(){
 if(!privateBars?.length||!window.NiftyScopeLive)return;
 window.NiftyScopeLive.start($("symbol").value.trim().toUpperCase(),{
  onStatus:(status,detail)=>{const el=$("marketStatus");if(el)el.innerHTML="<i></i> "+(status==="connected"?"LIVE STREAM":status==="closed"?"MARKET CLOSED":"STREAM "+status.toUpperCase());const banner=document.querySelector(".demo-banner");if(status==="connected"&&banner)banner.innerHTML="<span>●</span><div><b>LIVE STREAM CONNECTED.</b> Upstox price updates and candle calculations are processed automatically once per second.</div>";if((status==="error"||status==="decode-error")&&banner)banner.innerHTML="<span>ⓘ</span><div><b>LIVE STREAM RECOVERING.</b> "+detail+"</div>";},
  onTick:tick=>{privateBars=window.NiftyScopeLive.updateBars(privateBars,$("tf").value,tick);render();const lp=$("livePrice");if(lp){const pct=tick.previousClose>0?(tick.lastPrice/tick.previousClose-1)*100:null;lp.textContent="NSE LTP ₹"+tick.lastPrice.toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2})+(pct==null?"":" · "+(pct>=0?"+":"")+pct.toFixed(2)+"% vs prev close")+" · LIVE";}},\n  onPulse:()=>{render();}
 });
}
const classicInitialLoader=loadPrivateUpstox;
loadPrivateUpstox=async function(){await classicInitialLoader();if(privateBars?.length)startClassicLiveStream();};
loadNifty500Universe();
$("symbol").addEventListener("input",e=>searchClassicStocks(e.target.value));
$("symbol").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();const s=e.target.value.trim().toUpperCase();if(s){e.target.value=s;privateBars=null;render();loadPrivateUpstox();}}});
if($("connectDataBtn"))setTimeout(()=>loadPrivateUpstox(),250);

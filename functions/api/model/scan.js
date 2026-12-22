const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"private, no-store"};
function reply(data,status=200){return new Response(JSON.stringify(data),{status,headers:HEADERS});}
const clamp=(x,a=0,b=100)=>Math.max(a,Math.min(b,x));
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:0;
function ema(a,n){if(!a.length)return 0;const k=2/(n+1);let v=a[0];for(let i=1;i<a.length;i++)v=a[i]*k+v*(1-k);return v;}
function rsi(a,n=14){if(a.length<n+1)return 50;let g=0,l=0;for(let i=a.length-n;i<a.length;i++){const d=a[i]-a[i-1];g+=Math.max(0,d);l+=Math.max(0,-d);}const ag=g/n,al=l/n;return al===0?100:100-100/(1+ag/al);}
function adx(bars,n=14){
 const tr=[],plusDm=[],minusDm=[];
 for(let i=1;i<bars.length;i++){
  const c=bars[i],p=bars[i-1],up=c.high-p.high,down=p.low-c.low;
  tr.push(Math.max(c.high-c.low,Math.abs(c.high-p.close),Math.abs(c.low-p.close)));
  plusDm.push(up>down&&up>0?up:0);minusDm.push(down>up&&down>0?down:0);
 }
 const dx=[];
 for(let i=n-1;i<tr.length;i++){
  const t=tr.slice(i-n+1,i+1).reduce((x,y)=>x+y,0);
  const p=plusDm.slice(i-n+1,i+1).reduce((x,y)=>x+y,0);
  const m=minusDm.slice(i-n+1,i+1).reduce((x,y)=>x+y,0);
  const pdi=t?100*p/t:0,mdi=t?100*m/t:0;
  dx.push({value:100*Math.abs(pdi-mdi)/(pdi+mdi||1),plus:pdi,minus:mdi});
 }
 const latest=dx.at(-1)||{value:0,plus:0,minus:0};
 return {adx:mean(dx.slice(-n).map(x=>x.value)),plus:latest.plus,minus:latest.minus};
}
function analyse(bars,mode="intraday"){
 const c=bars.map(x=>x.close),last=bars.at(-1),prev=bars.at(-2),prior=bars.slice(-21,-1);
 const e9=ema(c.slice(-80),9),e20=ema(c.slice(-100),20),e50=ema(c.slice(-150),50),e100=ema(c.slice(-200),100);
 const r=rsi(c),fast=ema(c.slice(-100),12),slow=ema(c.slice(-100),26),macd=fast-slow;
 const macdSeries=[];for(let i=0;i<c.length;i++)macdSeries.push(ema(c.slice(0,i+1),12)-ema(c.slice(0,i+1),26));
 const hist=macdSeries.at(-1)-ema(macdSeries.slice(-80),9),prevHist=macdSeries.at(-2)-ema(macdSeries.slice(-81,-1),9);
 const tr=bars.slice(-14).map((x,i)=>{const p=bars[bars.length-14+i-1]||x;return Math.max(x.high-x.low,Math.abs(x.high-p.close),Math.abs(x.low-p.close));});
 const atr=mean(tr),atrPct=atr/last.close*100;
 const directional=adx(bars),window=bars.slice(-14),stochLow=Math.min(...window.map(x=>x.low)),stochHigh=Math.max(...window.map(x=>x.high)),stoch=stochHigh===stochLow?50:100*(last.close-stochLow)/(stochHigh-stochLow);
 const bbMid=mean(c.slice(-20)),bbStd=Math.sqrt(mean(c.slice(-20).map(x=>(x-bbMid)**2))),bbPercent=bbStd?((last.close-(bbMid-2*bbStd))/(4*bbStd)):0.5;
 let obv=0;for(let i=Math.max(1,bars.length-20);i<bars.length;i++)obv+=Math.sign(bars[i].close-bars[i-1].close)*bars[i].volume;
 const avgVol=mean(prior.map(x=>x.volume).filter(x=>x>0)),rv=avgVol>0?last.volume/avgVol:0;
 const high=Math.max(...prior.map(x=>x.high)),low=Math.min(...prior.map(x=>x.low));
 const typical=bars.slice(-20),vsum=typical.reduce((s,x)=>s+(x.volume||0),0),vwap=vsum?typical.reduce((s,x)=>s+((x.high+x.low+x.close)/3)*(x.volume||0),0)/vsum:null;
 const up=last.close>e20&&e20>e50,down=last.close<e20&&e20<e50;
 const trend=clamp(50+(last.close>e20?13:-13)+(e20>e50?17:e20<e50?-17:0)+(e9>e20?9:e9<e20?-9:0)+(e50>e100?8:e50<e100?-8:0));
 const momentum=clamp(50+(r-50)*.75+(hist>0?12:-12)+(hist>prevHist?5:-5));
 const structure=last.close>high?88:last.close<low?12:last.close>prev.high?68:last.close<prev.low?32:clamp(50+((last.close-(high+low)/2)/(high-low||1))*30);
 const participation=clamp(45+(rv-1)*22+(last.close>=last.open?9:-9));
 const vwapScore=vwap==null?50:(last.close>vwap?72:28);
 const strength=clamp(directional.adx*1.8+(rv>1.2?8:0));
 const score=Math.round(trend*.30+momentum*.22+structure*.18+participation*.12+vwapScore*.10+strength*.08);
 const stretched=atr>0&&Math.abs(last.close-e20)>atr*1.8;
 const signal=mode==="swing"?(score>=58&&up&&r>=45&&r<=78&&!stretched?"BUY":"WATCH"):(score>=55&&up&&r<82&&!stretched?"BUY":score<=42&&down&&r>18?"SELL":"WATCH");
 const factors={trend:Math.round(trend),momentum:Math.round(momentum),structure:Math.round(structure),participation:Math.round(participation),vwap:Math.round(vwapScore),trendStrength:Math.round(strength)};
 const positives=[],risks=[];
 if(up)positives.push("price is above EMA20 and EMA20 is above EMA50");else if(down)positives.push("price is below EMA20 and EMA20 is below EMA50");else risks.push("short- and medium-term EMA trend is not aligned");
 if(hist>0)positives.push("MACD momentum is positive");else risks.push("MACD momentum is negative");
 if(hist>prevHist)positives.push("MACD histogram is improving");
 if(rv>=1.5)positives.push("volume is "+rv.toFixed(2)+" times its recent average");else if(rv<.8)risks.push("participation is below its recent average");
 if(last.close>high)positives.push("price has closed above the recent 20-candle high");else if(last.close<low)risks.push("price has broken below the recent 20-candle low");
 if(vwap!=null&&last.close>vwap)positives.push("price is above the recent volume-weighted reference");else if(vwap!=null)risks.push("price is below the recent volume-weighted reference");
 if(r>=70)risks.push("RSI is elevated; chasing may expose the entry to a pullback");else if(r<40)risks.push("RSI is weak and momentum needs to recover");
 if(stoch>=85)risks.push("Stochastic is in an overbought zone");else if(stoch<=15)risks.push("Stochastic is deeply oversold; wait for a reversal rather than assuming a bounce");
 if(bbPercent>1)risks.push("Price is above the upper Bollinger Band, so volatility expansion may be overextended");
 if(stretched)risks.push("price is extended more than 1.8 ATR from EMA20");
 const side=signal==="BUY"?"BUY":signal==="SELL"?"SELL":"WAIT";
 let action=mode==="swing"?"For a 3–5 session equity idea, consider only a fresh BUY after the price holds its support or confirms the breakout.":side==="BUY"?"A long setup is forming; prefer entry on a controlled pullback or a confirmed continuation candle.":side==="SELL"?"This is an intraday bearish setup only; do not treat it as a delivery short.":"No clean entry is confirmed. Wait for trend, momentum and participation to agree.";
 const explanation=(side==="WAIT"?"No actionable "+(mode==="swing"?"3–5 day BUY":"intraday trade")+" is confirmed. ":"")+("Trend: "+(up?"bullish":down?"bearish":"mixed")+". RSI "+r.toFixed(1)+", MACD histogram "+hist.toFixed(4)+", relative volume "+rv.toFixed(2)+"×, ATR "+atrPct.toFixed(2)+"% of price. ")+(positives.length?"Supporting evidence: "+positives.join("; ")+". ":"")+(risks.length?"Risks: "+risks.join("; ")+". ":"")+action;
 const stopDist=Math.max(atr*1.25,Math.abs(last.close-(up?Math.min(...bars.slice(-10).map(x=>x.low)):Math.max(...bars.slice(-10).map(x=>x.high)))));
 const entry=last.close,stop=side==="SELL"?entry+stopDist:entry-stopDist,target=side==="SELL"?entry-2*stopDist:entry+2*stopDist;
 return {signal,score,price:entry,rv:Number(rv.toFixed(2)),why:(positives.slice(0,2).concat(risks.slice(0,1))).join(" · ")||"Mixed technical evidence",mode,
  analysis:{headline:side==="WAIT"?"Wait for confirmation":side+" setup detected",summary:explanation,positives,risks,action,confidenceBand:score>=78?"Strong technical alignment":score>=65?"Moderate technical alignment":"Developing / low alignment"},
  factors:{...factors,adx:Number(directional.adx.toFixed(2)),plusDI:Number(directional.plus.toFixed(2)),minusDI:Number(directional.minus.toFixed(2))},indicators:{rsi:Number(r.toFixed(2)),stochasticK:Number(stoch.toFixed(2)),bollingerPercentB:Number(bbPercent.toFixed(3)),macdHistogram:Number(hist.toFixed(5)),atr:Number(atr.toFixed(4)),atrPercent:Number(atrPct.toFixed(2)),adx:Number(directional.adx.toFixed(2)),plusDI:Number(directional.plus.toFixed(2)),minusDI:Number(directional.minus.toFixed(2)),obvMomentum:Number(obv.toFixed(2)),ema9:Number(e9.toFixed(4)),ema20:Number(e20.toFixed(4)),ema50:Number(e50.toFixed(4)),ema100:Number(e100.toFixed(4)),relativeVolume:Number(rv.toFixed(2)),vwap:vwap==null?null:Number(vwap.toFixed(4)),recentHigh:high,recentLow:low},
  plan:{entry:Number(entry.toFixed(4)),stopLoss:Number(stop.toFixed(4)),target2R:Number(target.toFixed(4)),riskPerShare:Number(stopDist.toFixed(4)),rewardRisk:2},bars:bars.length,timeframe:null,modelVersion:"NiftyScope Adaptive Technical Intelligence 3.0"};
}
export async function onRequestPost({request}){
 try{
  const body=await request.json(),symbol=String(body.symbol||"").toUpperCase(),timeframe=String(body.timeframe||""),mode=body.mode==="swing"?"swing":"intraday";
  const raw=Array.isArray(body.candles)?body.candles:[];
  if(!/^[A-Z0-9&._-]{1,24}$/.test(symbol)||!/^(1m|5m|15m|30m|1h|2h|4h|1D|1W)$/.test(timeframe)||raw.length<50||raw.length>500)return reply({error:"Invalid symbol, timeframe or candle count (50–500 required)."},400);
  const bars=raw.map(x=>({open:Number(x.open),high:Number(x.high),low:Number(x.low),close:Number(x.close),volume:Number.isFinite(Number(x.volume))?Number(x.volume):0})).filter(x=>[x.open,x.high,x.low,x.close].every(Number.isFinite)&&x.high>=Math.max(x.open,x.close)&&x.low<=Math.min(x.open,x.close)&&x.high>=x.low);
  if(bars.length<50)return reply({error:"Insufficient valid OHLC candles; at least 50 are required."},400);
  const result=analyse(bars,mode);result.symbol=symbol;result.timeframe=timeframe;
  return reply(result);
 }catch(e){return reply({error:"Invalid scanner request: "+(e?.message||"unknown error")},400);}
}

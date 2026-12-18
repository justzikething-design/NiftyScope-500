const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"private, no-store"};
function reply(data,status=200){return new Response(JSON.stringify(data),{status,headers:HEADERS});}
const clamp=(x,a=0,b=100)=>Math.max(a,Math.min(b,x));
function ema(values,n){if(!values.length)return 0;const k=2/(n+1);let v=values[0];for(let i=1;i<values.length;i++)v=values[i]*k+v*(1-k);return v;}
function rsi(values,n=14){if(values.length<=n)return 50;let gain=0,loss=0;for(let i=1;i<=n;i++){const d=values[i]-values[i-1];gain+=Math.max(0,d);loss+=Math.max(0,-d);}let ag=gain/n,al=loss/n;for(let i=n+1;i<values.length;i++){const d=values[i]-values[i-1];ag=(ag*(n-1)+Math.max(0,d))/n;al=(al*(n-1)+Math.max(0,-d))/n;}return al===0?100:100-100/(1+ag/al);}
function mean(a){return a.length?a.reduce((x,y)=>x+y,0)/a.length:0;}
function adx(bars,n=14){if(bars.length<n+2)return 0;let tr=0,p=0,m=0;for(let i=bars.length-n;i<bars.length;i++){const c=bars[i],q=bars[i-1];tr+=Math.max(c.high-c.low,Math.abs(c.high-q.close),Math.abs(c.low-q.close));const up=c.high-q.high,down=q.low-c.low;p+=up>down&&up>0?up:0;m+=down>up&&down>0?down:0;}if(!tr)return 0;const dx=100*Math.abs(p-m)/(p+m||1);return clamp(dx);}
export async function onRequestPost({request}){
 try{
  const body=await request.json(),symbol=String(body.symbol||"").toUpperCase(),timeframe=String(body.timeframe||"");
  const raw=Array.isArray(body.candles)?body.candles:[];
  if(!/^[A-Z0-9&._-]{1,24}$/.test(symbol)||!/^(1m|5m|15m|30m|1h|2h|4h|1D|1W)$/.test(timeframe)||raw.length<55||raw.length>500)
   return reply({error:"Invalid symbol, timeframe or candle count (55–500 required)."},400);
  const bars=raw.map(x=>({open:Number(x.open),high:Number(x.high),low:Number(x.low),close:Number(x.close),volume:Number.isFinite(Number(x.volume))?Number(x.volume):0}))
   .filter(x=>[x.open,x.high,x.low,x.close].every(Number.isFinite)&&x.high>=Math.max(x.open,x.close)&&x.low<=Math.min(x.open,x.close)&&x.high>=x.low);
  if(bars.length<55)return reply({error:"Insufficient valid OHLC candles; at least 55 are required."},400);
  const recent=bars.slice(-100),closes=recent.map(x=>x.close),last=recent.at(-1),prev=recent.at(-2);
  const e9=ema(closes.slice(-60),9),e20=ema(closes.slice(-80),20),e50=ema(closes,50),r=rsi(closes),strength=adx(recent);
  const atr=mean(recent.slice(-14).map((c,i,a)=>{const q=recent[recent.length-14+i-1]||c;return Math.max(c.high-c.low,Math.abs(c.high-q.close),Math.abs(c.low-q.close));}));
  const prior=recent.slice(-21,-1),avgVol=mean(prior.map(x=>x.volume).filter(x=>x>0)),rv=avgVol>0?last.volume/avgVol:0;
  const rangeHigh=Math.max(...recent.slice(-21,-1).map(x=>x.high)),rangeLow=Math.min(...recent.slice(-21,-1).map(x=>x.low));
  const trend=clamp(50+(last.close>e20?12:-12)+(e20>e50?18:e20<e50?-18:0)+(e9>e20?10:e9<e20?-10:0));
  const momentum=clamp(r);
  const structure=last.close>rangeHigh?90:last.close<rangeLow?10:last.close>prev.high?70:last.close<prev.low?30:clamp(50+((last.close-(rangeHigh+rangeLow)/2)/(rangeHigh-rangeLow||1))*35);
  const participation=rv>=2?(last.close>=last.open?90:10):rv>=1.3?(last.close>=last.open?72:28):50;
  const strengthScore=clamp(35+strength*2.1);
  const weights={trend:.30,momentum:.20,structure:.20,participation:.15,strength:.15};
  const score=Math.round(trend*weights.trend+momentum*weights.momentum+structure*weights.structure+participation*weights.participation+strengthScore*weights.strength);
  const alignedUp=last.close>e20&&e20>e50,alignedDown=last.close<e20&&e20<e50;
  const signal=score>=65&&alignedUp&&r>=52?"BUY":score<=35&&alignedDown&&r<=48?"SELL":"WATCH";
  const why=[];
  why.push(alignedUp?"EMA trend aligned bullish":alignedDown?"EMA trend aligned bearish":"EMA trend not fully aligned");
  why.push("RSI "+r.toFixed(0));
  why.push("range structure "+(last.close>rangeHigh?"breakout":last.close<rangeLow?"breakdown":"inside recent range"));
  why.push("relative volume "+rv.toFixed(2)+"×");
  why.push("ADX "+strength.toFixed(0));
  return reply({symbol,price:last.close,signal,score,rv:Number(rv.toFixed(2)),why:why.join(" · "),factors:{trend:Math.round(trend),momentum:Math.round(momentum),structure:Math.round(structure),participation:Math.round(participation),trendStrength:Math.round(strengthScore)},indicators:{rsi:Number(r.toFixed(2)),adx:Number(strength.toFixed(2)),ema9:e9,ema20:e20,ema50:e50,atr:Number(atr.toFixed(4))},bars:recent.length,timeframe,modelVersion:"NiftyScope Directional Model 2.0"});
 }catch(e){return reply({error:"Invalid scanner request: "+(e?.message||"unknown error")},400);}
}

const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"private, no-store"};
function reply(data,status=200){return new Response(JSON.stringify(data),{status,headers:HEADERS});}
function ema(values,n){if(!values.length)return 0;const k=2/(n+1);let v=values[0];for(let i=1;i<values.length;i++)v=values[i]*k+v*(1-k);return v;}
function rsi(values,n=14){if(values.length<=n)return 50;let up=0,down=0;for(let i=values.length-n;i<values.length;i++){const d=values[i]-values[i-1];if(d>0)up+=d;else down-=d;}return down===0?100:100-100/(1+up/down);}
export async function onRequestPost({request}){
 try{
  const body=await request.json();
  const symbol=String(body.symbol||"").toUpperCase();
  const timeframe=String(body.timeframe||"");
  const candles=Array.isArray(body.candles)?body.candles:[];
  if(!/^[A-Z0-9&._-]{1,24}$/.test(symbol)||!/^(1m|5m|15m|30m|1h|2h|4h|1D|1W)$/.test(timeframe)||candles.length<25||candles.length>500)
   return reply({error:"Invalid symbol, timeframe or candle count (25–500 required)."},400);
  const bars=candles.filter(x=>Number.isFinite(Number(x.close))&&Number.isFinite(Number(x.volume))&&Number.isFinite(Number(x.open)));
  if(bars.length<25)return reply({error:"Insufficient valid candles."},400);
  const recent=bars.slice(-100),closes=recent.map(x=>Number(x.close)),last=recent.at(-1);
  const e20=ema(closes,20),e50=ema(closes,50),rsiValue=rsi(closes);
  const vols=recent.slice(-21,-1).map(x=>Number(x.volume)).filter(Number.isFinite);
  const avg=vols.length?vols.reduce((a,b)=>a+b,0)/vols.length:0,rv=avg>0?Number(last.volume)/avg:0;
  const bullish=Number(last.close)>e20&&e20>e50,bearish=Number(last.close)<e20&&e20<e50;
  const trend=bullish?92:bearish?8:50,momentum=Math.max(0,Math.min(100,rsiValue));
  const participation=rv>=2?(Number(last.close)>=Number(last.open)?92:8):rv>=1.3?(Number(last.close)>=Number(last.open)?75:25):50;
  const overall=Math.round(trend*.45+momentum*.30+participation*.25);
  const signal=overall>=68&&bullish&&rsiValue>=50?"BUY":overall<=32&&bearish&&rsiValue<=50?"SELL":"WATCH";
  const why=[bullish?"EMA20 above EMA50":bearish?"EMA20 below EMA50":"moving averages mixed","RSI "+rsiValue.toFixed(0),"relative volume "+rv.toFixed(2)+"×"];
  return reply({symbol,price:Number(last.close),signal,score:overall,rv,why:why.join(" · "),bars:recent.length,timeframe});
 }catch{return reply({error:"Invalid scanner request."},400);}
}

const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const source=fs.readFileSync("original.js","utf8");
const start=source.indexOf("function buildRealisticPlan(");
const end=source.indexOf("\nfunction updateTradePlan(",start);
assert.ok(start>=0&&end>start,"Realistic plan calculator must exist");
const helpers=source.slice(start,end);
const context={
 atr:(bars,n=14)=>{const tr=[];for(let i=1;i<bars.length;i++)tr.push(Math.max(bars[i].high-bars[i].low,Math.abs(bars[i].high-bars[i-1].close),Math.abs(bars[i].low-bars[i-1].close)));return tr.slice(-n).reduce((a,b)=>a+b,0)/Math.min(n,tr.length);},
 emaSeries:(a,n)=>{const k=2/(n+1),out=[];let v=a[0];for(let i=0;i<a.length;i++){v=i===0?a[i]:a[i]*k+v*(1-k);out.push(v);}return out;},
 rsi:(a,n=14)=>{if(a.length<=n)return null;let g=0,l=0;for(let i=a.length-n;i<a.length;i++){const d=a[i]-a[i-1];if(d>0)g+=d;else l-=d;}return l===0?100:100-100/(1+g/l);}
};
vm.createContext(context);
vm.runInContext(helpers+";this.buildRealisticPlan=buildRealisticPlan;",context);
const bullish=Array.from({length:120},(_,i)=>{const close=100+i*.12+Math.sin(i*1.25)*.45;return {open:close-.1,high:close+.55,low:close-.55,close,volume:1000};});
const daily=context.buildRealisticPlan(bullish,"swing");
assert.ok(["BUY","NO TRADE"].includes(daily.state),"Swing must never create a SELL recommendation");
if(daily.state==="BUY"){assert.ok(daily.stop<daily.entry);assert.ok(daily.target1>daily.entry);assert.ok(daily.target2>daily.target1);assert.ok(daily.riskPct>0&&daily.rr1>=.8&&daily.rr2>=1.3);}
const bearish=Array.from({length:120},(_,i)=>{const close=200-i*.12+Math.sin(i*1.25)*.45;return {open:close+.1,high:close+.55,low:close-.55,close,volume:1000};});
const intraday=context.buildRealisticPlan(bearish,"intraday");
assert.ok(["SELL","NO TRADE"].includes(intraday.state),"Intraday may be SELL or no-trade when conditions fail");
if(intraday.state==="SELL"){assert.ok(intraday.stop>intraday.entry);assert.ok(intraday.target1<intraday.entry);assert.ok(intraday.target2<intraday.target1);}
assert.equal(context.buildRealisticPlan(bullish.slice(0,20),"intraday").state,"NO DATA");
console.log("Realistic trade-plan tests passed: structure-based stops/targets, long-only swing, intraday short direction and insufficient-data guard.");

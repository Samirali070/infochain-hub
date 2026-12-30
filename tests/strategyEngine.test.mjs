import test from 'node:test';
import assert from 'node:assert/strict';
import {parseStrategyProposal,extractStrategyProposal,closedCandles,indicatorValues,conditionMet,assessStrategy} from '../src/app/strategyEngine.ts';

const rsi={indicator:"RSI",period:14,operator:"CROSS_ABOVE",threshold:30};
const ema={indicator:"PRICE_VS_EMA",period:20,operator:"ABOVE",threshold:0};
const strategy={market:"BTC",timeframe:"4h",direction:"LONG",conditions:[rsi,ema]};
test("strict strategy schema preserves all typed AND rules; rejects action/sizing and invalid inputs",()=>{
  assert.deepEqual(parseStrategyProposal({strategy,reason:"Two explicit rules."}).strategy,strategy);
  for(const s of [{...strategy,size:5},{...strategy,timeframe:"5m"},{...strategy,conditions:[]},{...strategy,conditions:[{...rsi,threshold:101}]},{...strategy,conditions:[{...ema,threshold:1}]},{...strategy,conditions:[{...rsi,period:"14"}]},{...strategy,conditions:[{...rsi,indicator:"STOCHASTIC"}]}])
    assert.throws(()=>parseStrategyProposal({strategy:s,reason:"bad"}));
  assert.equal(parseStrategyProposal({strategy:null,reason:"Need timeframe."}).strategy,null);
  assert.throws(()=>extractStrategyProposal({candidates:[{finishReason:"MAX_TOKENS",content:{parts:[]}}]}));
  assert.deepEqual(extractStrategyProposal({candidates:[{finishReason:"STOP",content:{parts:[{thought:true,text:"ignored"},{text:JSON.stringify({strategy,reason:"ok"})}]}}]}).strategy,strategy);
});
test("closed candles reject stale, duplicate, malformed and gapped records; exclude newest",()=>{
  const step=3600000, now=Date.UTC(2026,0,1,12,30);
  const base=Date.UTC(2026,0,1,8);
  const rows=Array.from({length:5},(_,i)=>({timestamp:(base+i*step)/1000,close:String(100+i)}));
  const result=closedCandles([...rows].reverse(),"1h",now);
  assert.equal(result.length,4);assert.equal(result.at(-1).close,103);
  assert.throws(()=>closedCandles(rows,"1h",now+10*step));
  assert.throws(()=>closedCandles([rows[0],rows[2],rows[3],rows[4]],"1h",now));
  assert.throws(()=>closedCandles([...rows,rows[4]],"1h",now));
  assert.throws(()=>closedCandles([...rows.slice(0,4),{...rows[4],close:"0"}],"1h",now));
});
test("Wilder RSI known edge cases and standard seed",()=>{
  assert.equal(indicatorValues(Array.from({length:20},(_,i)=>10+i),rsi)[14],100);
  assert.equal(indicatorValues(Array.from({length:20},(_,i)=>30-i),rsi)[14],0);
  assert.equal(indicatorValues(Array(20).fill(10),rsi)[14],50);
  const known=[44.34,44.09,44.15,43.61,44.33,44.83,45.10,45.42,45.84,46.08,45.89,46.03,45.61,46.28,46.28];
  assert.ok(Math.abs(indicatorValues(known,rsi)[14]-70.464)<0.01);
});
test("EMA and price change math, strict crossing semantics",()=>{
  assert.deepEqual(indicatorValues([1,2,3,4],{...ema,period:2}),[null,0.5,0.5,0.5]);
  assert.equal(indicatorValues([100,110],{indicator:"CHANGE_PCT",period:1,operator:"ABOVE",threshold:5})[1].toFixed(2),"10.00");
  assert.equal(conditionMet(rsi,31,30),true);
  assert.equal(conditionMet(rsi,31,31),false);
  assert.equal(conditionMet(rsi,30,29),false);
  assert.equal(conditionMet(rsi,31,null),false);
});
test("AND across same candle, no lookahead, no insufficient warmup",()=>{
  const candles=Array.from({length:100},(_,i)=>({timestamp:i*3600000,close:100+i}));
  assert.throws(()=>assessStrategy(strategy,candles.slice(0,10)));
  const scan=assessStrategy({...strategy,conditions:[{...rsi,operator:"ABOVE",threshold:50},ema]},candles);
  assert.equal(scan.latest.matched,true);assert.equal(scan.matches,scan.history.length);
  const blocked=assessStrategy(strategy,candles);
  assert.equal(blocked.latest.matched,false);
  const prefix=assessStrategy({...strategy,conditions:[{...rsi,operator:"ABOVE",threshold:50},ema]},candles.slice(0,90));
  assert.deepEqual(prefix.latest,scan.history.find(b=>b.timestamp===prefix.latest.timestamp));
});

test("order handoff accepts only newest matching closed candle and unchanged reviewed signal",async()=>{
  const {requireCurrentSignal}=await import("../src/app/strategyEngine.ts");
  const now=Date.UTC(2026,0,1,12,30), ts=Date.UTC(2026,0,1,8);
  const latest={timestamp:ts,close:100,matched:true};
  assert.doesNotThrow(()=>requireCurrentSignal(strategy,latest,now,{timestamp:ts,close:100}));
  for(const candidate of [{...latest,matched:false},{...latest,timestamp:ts-4*3600000},{...latest,timestamp:ts+4*3600000},{...latest,close:NaN}])assert.throws(()=>requireCurrentSignal(strategy,candidate,now));
  assert.throws(()=>requireCurrentSignal(strategy,latest,now,{timestamp:ts,close:101}));
  assert.throws(()=>requireCurrentSignal(strategy,latest,now+4*3600000));
});

const condition=(indicator,period,operator="ABOVE",threshold=0)=>({indicator,period,operator,threshold});
test("SMA and Bollinger percent B use only the trailing window and population deviation",()=>{
  assert.deepEqual(indicatorValues([1,3,7],condition("PRICE_VS_SMA",2)),[null,1,2]);
  assert.deepEqual(indicatorValues([1,3,7,7],condition("BB_PERCENT_B",2)),[null,75,75,null]);
  assert.equal(indicatorValues([3,1],condition("BB_PERCENT_B",2))[1],25);
});
test("MACD histogram fixed 12/26/9 uses SMA seeded EMAs",()=>{
  const values=indicatorValues([...Array(34).fill(100),110],condition("MACD_HIST",26));
  assert.equal(values[32],null);
  assert.equal(values[33],0);
  assert.ok(Math.abs(values[34]-(20/13-20/27)*0.8)<1e-10);
});
test("normalized Wilder ATR consumes real high/low and previous close including gaps",()=>{
  const bars=[{close:100,high:101,low:99},{close:102,high:104,low:101},{close:101,high:103,low:100},{close:110,high:112,low:109}];
  const c=condition("ATR_PCT",2),closes=bars.map(b=>b.close);
  const values=indicatorValues(closes,c,bars);
  assert.equal(values[1],null);
  assert.ok(Math.abs(values[2]-350/101)<1e-10);
  assert.ok(Math.abs(values[3]-725/110)<1e-10);
  assert.throws(()=>indicatorValues(closes,c));
  assert.throws(()=>indicatorValues(closes,c,[...bars.slice(0,3),{close:110,high:109,low:100}]));
  const now=Date.UTC(2026,0,1,12,30),start=Date.UTC(2026,0,1,8);
  const raw=bars.map((b,i)=>({...b,timestamp:(start+i*3600000)/1000,high:String(b.high),low:String(b.low)}));
  assert.equal(closedCandles(raw,"1h",now)[2].high,103);
});
test("flat OR and AND have distinct semantics, legacy AND unchanged and no future values",()=>{
  const candles=Array.from({length:100},(_,i)=>({timestamp:i*3600000,close:100+i}));
  const conditions=[condition("PRICE_VS_SMA",10),condition("RSI",14,"BELOW",30)];
  const or={...strategy,logic:"OR",conditions},and={...or,logic:"AND"};
  assert.equal(assessStrategy(or,candles).latest.matched,true);
  assert.equal(assessStrategy(and,candles).latest.matched,false);
  assert.deepEqual(assessStrategy(or,candles.slice(0,90)).latest,assessStrategy(or,candles).history.find(b=>b.timestamp===candles[89].timestamp));
  assert.equal(assessStrategy({...strategy,conditions},candles).latest.matched,false);
});
test("OR cannot hide missing or undefined indicators; invalid rule shapes rejected",()=>{
  const candles=Array.from({length:100},(_,i)=>({timestamp:i*3600000,close:100}));
  assert.throws(()=>assessStrategy({...strategy,logic:"OR",conditions:[condition("RSI",14,"ABOVE",0),condition("ATR_PCT",14)]},candles));
  assert.throws(()=>assessStrategy({...strategy,logic:"OR",conditions:[condition("RSI",14,"ABOVE",0),condition("BB_PERCENT_B",20)]},candles));
  const s={...strategy,logic:"OR",conditions:[condition("PRICE_VS_SMA",20),condition("MACD_HIST",26),condition("ATR_PCT",14,"ABOVE",1),condition("BB_PERCENT_B",20,"BELOW",0),rsi]};
  assert.deepEqual(parseStrategyProposal({strategy:s,reason:"Explicit five OR condition strategy"}).strategy,s);
  for(const invalid of [{...s,logic:"XOR"},{...s,conditions:[...s.conditions,rsi]},{...s,conditions:[condition("MACD_HIST",14)]},{...s,conditions:[condition("PRICE_VS_SMA",20,"ABOVE",1)]},{...s,conditions:[condition("ATR_PCT",14,"ABOVE",-1)]},{...s,conditions:[{...rsi,logic:"OR"}]}])assert.throws(()=>parseStrategyProposal({strategy:invalid,reason:"invalid"}));
});

test("every-candle rules compile only as standalone unconditional signals",()=>{
  const every={...strategy,timeframe:"15m",logic:"AND",conditions:[condition("EVERY_BAR",1)]};
  assert.deepEqual(parseStrategyProposal({strategy:every,reason:"Future paper open, not guaranteed exact execution."}).strategy,every);
  const candles=[{timestamp:0,close:100},{timestamp:900000,close:90},{timestamp:1800000,close:110}];
  const scan=assessStrategy(every,candles);
  assert.equal(scan.matches,2);assert.equal(scan.latest.matched,true);
  for(const s of [{...every,logic:"OR"},{...every,conditions:[...every.conditions,rsi]},{...every,conditions:[condition("EVERY_BAR",2)]},{...every,conditions:[condition("EVERY_BAR",1,"CROSS_ABOVE")]},{...every,conditions:[condition("EVERY_BAR",1,"ABOVE",1)]}])assert.throws(()=>parseStrategyProposal({strategy:s,reason:"invalid"}));
});
test("absolute price crossing uses consecutive completed closes",()=>{
  const s={...strategy,timeframe:"1h",logic:"AND",conditions:[condition("PRICE_LEVEL",1,"CROSS_ABOVE",100)]};
  assert.deepEqual(parseStrategyProposal({strategy:s,reason:"price crossing"}).strategy,s);
  const candles=[90,100,101,110,99].map((close,i)=>({timestamp:i*3600000,close}));
  const scan=assessStrategy(s,candles);
  assert.equal(scan.matches,1);assert.equal(scan.latest.matched,false);
  assert.equal(scan.history.find(b=>b.close===101).matched,true);
});
test("breakouts exclude signal candle range and reject missing ranges",()=>{
  const candles=[100,101,102,107,96].map((close,i)=>({timestamp:i*3600000,close,high:close+2,low:close-2}));
  const high=condition("CLOSE_VS_PRIOR_HIGH",2),low=condition("CLOSE_VS_PRIOR_LOW",2,"BELOW");
  const s={...strategy,timeframe:"1h",logic:"AND",conditions:[high]};
  assert.deepEqual(parseStrategyProposal({strategy:s,reason:"breakout"}).strategy,s);
  assert.deepEqual(indicatorValues(candles.map(b=>b.close),high,candles),[null,null,-1,3,-13]);
  assert.equal(assessStrategy(s,candles.slice(0,4)).latest.matched,true);
  assert.equal(assessStrategy({...s,conditions:[low]},candles).latest.matched,true);
  assert.throws(()=>assessStrategy(s,candles.map(({timestamp,close})=>({timestamp,close}))));
});

test("multi-timeframe schema preserves only explicit slower frames and rejects faster or excessive frames",()=>{
  const base={...strategy,timeframe:"15m",logic:"AND",conditions:[condition("PRICE_LEVEL",1,"ABOVE",50),{...condition("PRICE_LEVEL",1,"ABOVE",100),timeframe:"4h"}]};
  assert.deepEqual(parseStrategyProposal({strategy:base,reason:"two frames"}).strategy,base);
  const same={...base,conditions:[{...base.conditions[0],timeframe:"15m"},base.conditions[1]]};
  assert.deepEqual(parseStrategyProposal({strategy:same,reason:"same frame canonical"}).strategy,base);
  assert.throws(()=>parseStrategyProposal({strategy:{...base,timeframe:"1h",conditions:[{...base.conditions[0],timeframe:"15m"}]},reason:"faster"}));
  assert.throws(()=>parseStrategyProposal({strategy:{...base,conditions:["1h","4h","1d"].map(timeframe=>({...base.conditions[0],timeframe}))},reason:"too many"}));
});
test("higher timeframe crossing fires once at its close, ordinary filters carry, no lookahead",()=>{
  const step=900000,hour=4*step;
  const fast=Array.from({length:16},(_,i)=>({timestamp:i*step,close:100}));
  const slow=[90,95,110,115].map((close,i)=>({timestamp:i*hour,close}));
  const cross={...strategy,timeframe:"15m",logic:"AND",conditions:[condition("PRICE_LEVEL",1,"ABOVE",50),{...condition("PRICE_LEVEL",1,"CROSS_ABOVE",100),timeframe:"1h"}]};
  const a=assessStrategy(cross,fast,{"1h":slow});
  assert.deepEqual(a.history.filter(b=>b.matched).map(b=>b.timestamp),[11*step]);
  const filter={...cross,conditions:[cross.conditions[0],{...cross.conditions[1],operator:"ABOVE"}]};
  const b=assessStrategy(filter,fast,{"1h":slow});
  assert.deepEqual(b.history.filter(b=>b.matched).map(b=>b.timestamp),[11,12,13,14,15].map(i=>i*step));
  assert.equal(assessStrategy(filter,fast.slice(0,11),{"1h":slow}).latest.matched,false);
  assert.throws(()=>assessStrategy(filter,fast,{"1h":slow.slice(0,3)}));
  assert.throws(()=>assessStrategy(filter,fast));
});
test("fetch each unique frame once and independently validate closed data",async()=>{
  const {fetchStrategyCandles,higherCandles}=await import("../src/app/strategyEngine.ts");
  const s={...strategy,timeframe:"15m",logic:"AND",conditions:[{...rsi,timeframe:"1h"},{...ema,timeframe:"1h"}]};
  const requests=[],now=Date.UTC(2026,0,1,12,1),frames={"15m":900000,"1h":3600000};
  const raw=await fetchStrategyCandles(s,"BTC",250,async p=>{
    requests.push(p);const step=frames[p.timeframe],end=Math.floor(now/step)*step;
    return Array.from({length:8},(_,i)=>({timestamp:(end-(7-i)*step)/1000,close:100+i}));
  });
  assert.equal(requests.length,2);
  assert.equal(higherCandles(s,raw,now)["1h"].at(-1).timestamp,Date.UTC(2026,0,1,11));
});

test("advanced manual JSON uses exact declarative schema and refuses code or unknown fields",async()=>{
  const {parseManualStrategy}=await import("../src/app/strategyEngine.ts");
  const s={market:"BTC",timeframe:"1h",direction:"LONG",logic:"AND",conditions:[{indicator:"EVERY_BAR",period:1,operator:"ABOVE",threshold:0}]};
  assert.deepEqual(parseManualStrategy(JSON.stringify(s)).strategy,s);
  for(const raw of ['null','(()=>42)()',JSON.stringify({...s,execute:true}),JSON.stringify({...s,market:"SOL"})," ".repeat(4001)])assert.throws(()=>parseManualStrategy(raw));
});

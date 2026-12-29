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

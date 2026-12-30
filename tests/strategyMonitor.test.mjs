import test from "node:test";
import assert from "node:assert/strict";
import {scanDueStrategies} from "../src/app/strategyMonitor.ts";
const wallet="0x"+"1".repeat(40);
const interval=900000,now=interval*100+1000;
const row={id:"test",name:"Test",prompt:"BTC closes",proposal:{strategy:{market:"BTC",timeframe:"15m",direction:"LONG",conditions:[{indicator:"CHANGE_PCT",period:1,operator:"ABOVE",threshold:0}]},reason:"Test"},settings:{amount:"",leverage:"",stopLoss:"",slippage:"",noStop:false},history_limit:250,last_status:"NOT_CHECKED",last_checked_candle:null};
const candles=Array.from({length:10},(_,i)=>({timestamp:interval*(91+i)/1000,close:100+i}));
function fixture({claim=true,finish=true,saved=row,fail=false}={}){
  const calls=[];
  const db=async(table,query,init)=>{
    calls.push({table,query,init});
    if(table==="rpc/infochain_finish_scan")return finish;
    return init?.method==="PATCH"?(claim?[saved]:[]):[saved];
  };
  const fetchCandles=async()=>{if(fail)throw Error("offline");return candles;};
  return {calls,run:()=>scanDueStrategies(wallet,db,fetchCandles,()=>now)};
}
test("shared worker scopes each claim to owner, writes newest completed match",async()=>{
  const f=fixture();assert.equal((await f.run()).checked,1);
  assert.equal(f.calls[0].query.wallet,"eq."+wallet);
  assert.equal(f.calls[1].query.wallet,"eq."+wallet);
  const finish=JSON.parse(f.calls[2].init.body);
  assert.equal(finish.p_wallet,wallet);assert.equal(finish.p_candle,interval*99);
  assert.equal(finish.p_status,"MATCH");assert.equal(finish.p_close,108);
});
test("shared worker does not finish unclaimed or superseded work",async()=>{
  const f=fixture({claim:false});assert.equal((await f.run()).skipped,1);assert.equal(f.calls.length,2);
  assert.equal((await fixture({finish:false}).run()).skipped,1);
});
test("shared worker preserves prior checkpoint on failure and already checked candle",async()=>{
  const f=fixture({fail:true});assert.equal((await f.run()).unavailable,1);
  let p=JSON.parse(f.calls[2].init.body);
  assert.equal(p.p_candle,null);assert.equal(p.p_status,"UNAVAILABLE");
  const dup=fixture({saved:{...row,last_checked_candle:interval*99,last_status:"MATCH"}});
  assert.equal((await dup.run()).alreadyChecked,1);
  p=JSON.parse(dup.calls[2].init.body);assert.equal(p.p_candle,null);assert.equal(p.p_status,"MATCH");
});
test("worker understands new OR strategy while keeping legacy checkpoints",async()=>{
  const saved={...row,proposal:{...row.proposal,strategy:{...row.proposal.strategy,logic:"OR",conditions:[
    {indicator:"PRICE_VS_SMA",period:2,operator:"ABOVE",threshold:0},
    {indicator:"CHANGE_PCT",period:1,operator:"BELOW",threshold:0}
  ]}}};
  const f=fixture({saved});
  assert.equal((await f.run()).checked,1);
  assert.equal(JSON.parse(f.calls[2].init.body).p_status,"MATCH");
});

test("monitor fetches higher timeframe once and blocks a missing higher close",async()=>{
  const strategy={...row.proposal.strategy,logic:"AND",conditions:[...row.proposal.strategy.conditions,{indicator:"PRICE_LEVEL",period:1,operator:"ABOVE",threshold:90,timeframe:"1h"}]};
  const saved={...row,proposal:{strategy,reason:"multi"}};
  const calls=[],writes=[];
  const db=async(table,query,init)=>{if(table==="rpc/infochain_finish_scan"){writes.push(JSON.parse(init.body));return true;}return [saved];};
  const slow=Array.from({length:10},(_,i)=>({timestamp:(Math.floor(now/3600000)*3600000-(9-i)*3600000)/1000,close:110+i}));
  const result=await scanDueStrategies(wallet,db,async p=>{calls.push(p.timeframe);return p.timeframe==="15m"?candles:slow;},()=>now);
  assert.equal(result.checked,1);assert.equal(writes[0].p_status,"MATCH");assert.deepEqual(calls.sort(),["15m","1h"]);
  const missing=await scanDueStrategies(wallet,db,async p=>p.timeframe==="15m"?candles:slow.slice(0,-1),()=>now);
  assert.equal(missing.unavailable,1);assert.equal(writes[1].p_candle,null);
});

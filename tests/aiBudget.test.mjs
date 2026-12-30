import test from "node:test";
import assert from "node:assert/strict";
import {parseLimits,reserveBudget,combinedPolicy,dayKey} from "../src/app/aiBudget.ts";
import {parseLogin} from "../src/app/api/login/validation.ts";
const now=Date.UTC(2026,11,30,12,5),start=Date.UTC(2026,11,30,11);
const limits={maxTrade:10,dailyCap:15,maxLeverage:3,maxSlippage:1,mandatoryStopLoss:true,stopped:false,gmxEnabled:true};
const budget={revision:0,limits,day:"",spent_cents:0,last_attempt:0,signals:[]};
const order={action:"OPEN_PERP",pair:"BTC-USD",side:"LONG",collateral_usdc:5,leverage:2,stop_loss:45000,margin_mode:"ISOLATED",route:"GMX_V2"};
const key="BTC:LONG:1h:"+start;
test("reserve exact cents atomically; duplicate, cooldown and mismatched signals rejected",()=>{
  const next=reserveBudget(budget,order,.5,key,now);
  assert.equal(next.spent_cents,500);assert.equal(next.revision,1);assert.equal(next.day,dayKey(now));
  assert.throws(()=>reserveBudget({...budget,...next},order,.5,key,now+180000),/already attempted/);
  assert.throws(()=>reserveBudget({...budget,...next},order,.5,key,now+1),/Recent attempt/);
  assert.throws(()=>reserveBudget(budget,order,.5,"ETH:LONG:1h:"+start,now),/identity/);
  assert.throws(()=>reserveBudget(budget,order,.5,key,now+3600000),/expired/);
});
test("durable budget refuses cap, invalid slippage, missing SL and stopped state",()=>{
  assert.throws(()=>reserveBudget({...budget,day:dayKey(now),spent_cents:1100},order,.5,key,now),/cap/);
  assert.throws(()=>reserveBudget(budget,order,1.1,key,now),/limits/);
  assert.throws(()=>reserveBudget(budget,{...order,stop_loss:null},.5,key,now),/limits/);
  assert.throws(()=>reserveBudget({...budget,limits:{...limits,stopped:true}},order,.5,key,now),/limits/);
  assert.throws(()=>parseLimits({...limits,maxTrade:NaN}));
});
test("UTC rollover does not clear replay protection; saved limits can tighten local settings",()=>{
  const n=reserveBudget({...budget,day:"2026-12-29",spent_cents:1500},order,.5,key,now);
  assert.equal(n.spent_cents,500);
  const local={...limits,dailySpent:1,maxTrade:100,enabledDexs:["GMX V2"],allowedPairs:[]};
  const policy=combinedPolicy(local,{...budget,...n},now);
  assert.equal(policy.maxTrade,10);assert.equal(policy.dailySpent,5);
});
test("wallet login rejects NaN, missing, string and stale timestamps",()=>{
  const address="0x"+"1".repeat(40),signature="0x"+"a".repeat(130);
  assert.equal(parseLogin({address,signature,time:now},now).user,address);
  for(const time of [undefined,NaN,""+now,now-300001,Infinity])assert.throws(()=>parseLogin({address,signature,time},now));
});

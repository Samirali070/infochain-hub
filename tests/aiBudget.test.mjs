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

test("server reservation checks current matched rules independently, rejects changed close, mismatched and expired signals",async()=>{
  const {verifyReservationSignal}=await import("../src/app/aiBudget.ts");
  const strategy={market:"BTC",timeframe:"1h",direction:"LONG",conditions:[{indicator:"CHANGE_PCT",period:1,operator:"ABOVE",threshold:0}]};
  const rows=Array.from({length:250},(_,i)=>({timestamp:(start+(i-248)*3600000)/1000,close:100+i}));
  // Provider returns current open bar as last row, matching the browser's completed-bar convention.
  const proof={strategy,historyLimit:250,close:348};
  const fetchCandles=async p=>{assert.deepEqual(p,{symbol:"BTC",timeframe:"1h",limit:250});return rows;};
  await verifyReservationSignal(proof,key,fetchCandles,()=>now);
  await assert.rejects(verifyReservationSignal({...proof,close:350},key,fetchCandles,()=>now),/changed/);
  await assert.rejects(verifyReservationSignal({...proof,strategy:{...strategy,direction:"SHORT"}},key,fetchCandles,()=>now),/identity/);
  await assert.rejects(verifyReservationSignal({...proof,strategy:{...strategy,conditions:[{...strategy.conditions[0],operator:"BELOW"}]}},key,fetchCandles,()=>now),/No matching/);
  await assert.rejects(verifyReservationSignal({...proof,historyLimit:1001},key,fetchCandles,()=>now),/Invalid/);
  await assert.rejects(verifyReservationSignal(proof,key,async()=>rows.slice(0,-1),()=>now),/No matching/);
  let t=now;
  await assert.rejects(verifyReservationSignal(proof,key,async()=>{t+=3600000;return rows;},()=>t),/No matching/);
});

test("preflight runs with execution disabled and never writes a reservation; actual attempts still require flag and CAS",async()=>{
  const {parseBudgetAction,checkBudgetAction}=await import("../src/app/aiBudget.ts");
  const strategy={market:"BTC",timeframe:"1h",direction:"LONG",conditions:[{indicator:"CHANGE_PCT",period:1,operator:"ABOVE",threshold:0}]};
  const rows=Array.from({length:250},(_,i)=>({timestamp:(start+(i-248)*3600000)/1000,close:100+i}));
  const request={intent:order,slippage:.5,signalKey:key,signal:{strategy,historyLimit:250,close:348}};
  const before=structuredClone(budget);
  let reads=0,writes=0;
  const fetchCandles=async()=>{reads++;return rows;};
  const commit=async patch=>{writes++;assert.equal(patch.spent_cents,500);return true;};
  const action=parseBudgetAction({...request,mode:"check"});
  assert.deepEqual(await checkBudgetAction(budget,action,false,fetchCandles,commit,()=>now,async()=>{}),{ok:true,reviewOnly:true});
  assert.equal(reads,1);assert.equal(writes,0);assert.deepEqual(budget,before);
  await assert.rejects(checkBudgetAction(budget,parseBudgetAction(request),false,fetchCandles,commit,()=>now,async()=>{}),/disabled/);
  assert.equal(reads,1);assert.equal(writes,0);
  await assert.rejects(checkBudgetAction(budget,parseBudgetAction({...request,mode:"check",signal:{...request.signal,close:349}}),false,fetchCandles,commit,()=>now,async()=>{}),/changed/);
  assert.equal(writes,0);
  await assert.rejects(checkBudgetAction(budget,parseBudgetAction(request),true,fetchCandles,async()=>false,()=>now,async()=>{}),/Concurrent/);
  assert.deepEqual(await checkBudgetAction(budget,parseBudgetAction(request),true,fetchCandles,commit,()=>now,async()=>{}),{ok:true});
  assert.equal(writes,1);
  assert.throws(()=>parseBudgetAction({...request,mode:"reserve"}));
  assert.throws(()=>parseBudgetAction({...request,mode:"check",extra:true}));
  assert.throws(()=>parseBudgetAction({mode:"check"}));
});

test("server preflight independently checks higher timeframe and blocks missing or nonmatching higher data",async()=>{
  const {verifyReservationSignal}=await import("../src/app/aiBudget.ts");
  const strategy={market:"BTC",timeframe:"1h",direction:"LONG",logic:"AND",conditions:[
    {indicator:"PRICE_LEVEL",period:1,operator:"ABOVE",threshold:100},
    {indicator:"PRICE_LEVEL",period:1,operator:"ABOVE",threshold:200,timeframe:"4h"}]};
  const data=(step)=>Array.from({length:250},(_,i)=>({timestamp:(Math.floor(now/step)*step+(i-249)*step)/1000,close:100+i}));
  const req={strategy,historyLimit:250,close:348};
  const calls=[];
  await verifyReservationSignal(req,key,async p=>{calls.push(p.timeframe);return data(p.timeframe==="1h"?3600000:14400000);},()=>now);
  assert.deepEqual(calls.sort(),["1h","4h"]);
  await assert.rejects(verifyReservationSignal(req,key,async p=>p.timeframe==="1h"?data(3600000):data(14400000).map(b=>({...b,close:100})),()=>now),/No matching/);
  await assert.rejects(verifyReservationSignal(req,key,async p=>p.timeframe==="1h"?data(3600000):undefined,()=>now),/unavailable/);
});
test("policy verification required before committing, hash reports immutable and budget unchanged",async()=>{
 const {reportAttemptHash}=await import("../src/app/aiBudget.ts");
 const b={...budget,...reserveBudget(budget,order,.5,key,now)};
 const hash="0x"+"1".repeat(64);
 const patch=reportAttemptHash(b,{signalKey:key,hash},now);
 assert.deepEqual(patch.signals[0].hashes,[hash]);
 assert.equal(patch.spent_cents,undefined);
 assert.equal(reportAttemptHash({...b,...patch},{signalKey:key,hash},now),null);
 assert.throws(()=>reportAttemptHash(b,{signalKey:"wrong",hash},now));
 assert.throws(()=>reportAttemptHash(b,{signalKey:key,hash},now+172800000));
 const {decodePolicy,enforcePolicy}=await import("../src/app/chainPolicyRead.ts");
 const enc=(...n)=>"0x"+n.map(v=>v.toString(16).padStart(64,"0")).join("");
 const policy=decodePolicy(enc(10,3,0));
 enforcePolicy(policy,5,2,enc(1));
 assert.throws(()=>enforcePolicy(policy,10.01,2,enc(1)),/block/);
 assert.throws(()=>enforcePolicy({...policy,killed:true},5,2,enc(1)),/block/);
 assert.throws(()=>enforcePolicy(policy,5,2,enc(0)),/block/);
 assert.throws(()=>decodePolicy(enc(10,3,2)),/unavailable/);
 const {checkBudgetAction,parseBudgetAction}=await import("../src/app/aiBudget.ts");
 const strategy={market:"BTC",timeframe:"1h",direction:"LONG",conditions:[{indicator:"CHANGE_PCT",period:1,operator:"ABOVE",threshold:0}]};
 const rows=Array.from({length:250},(_,i)=>({timestamp:(start+(i-248)*3600000)/1000,close:100+i}));
 const action=parseBudgetAction({intent:order,slippage:.5,signalKey:key,signal:{strategy,historyLimit:250,close:348}});
 await assert.rejects(checkBudgetAction(budget,action,true,async()=>rows,async()=>{assert.fail("no write")},()=>now,async()=>{throw Error("Policy unavailable")}),/Policy unavailable/);
});

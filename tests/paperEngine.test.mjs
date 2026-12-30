import test from "node:test";
import assert from "node:assert/strict";
import {advancePaper,initialPaperState,stopPaper} from "../src/app/paperEngine.ts";
import {scanPaperRuns} from "../src/app/paperWorker.ts";
import {defaultBacktestSettings} from "../src/app/backtest.ts";
const step=3600000,base=Date.UTC(2026,0,1);
const strategy={market:"BTC",timeframe:"1h",direction:"LONG",conditions:[{indicator:"CHANGE_PCT",period:1,operator:"ABOVE",threshold:0}]};
const settings={...defaultBacktestSettings,feeBps:0,slippageBps:0,stopPct:10,targetPct:10,maxBars:2};
const row={id:"test",name:"Test",strategy,settings,history_limit:250,state:initialPaperState(settings),status:"RUNNING",revision:0,created_at:new Date(base).toISOString()};
const raw=(n,changes={})=>Array.from({length:n+1},(_,i)=>({timestamp:(base+i*step)/1000,open:100+i,high:100+i,low:100+i,close:100+i,...changes[i]}));
const run=(r,n,c={})=>advancePaper(r,raw(n,c),base+n*step+1000);
const first=()=>({...row,...run(row,5)});
test("forward simulation never enters historical fills, queues only a strictly future opening",()=>{
  const a=first();
  assert.equal(a.state.checkpoint,base+4*step);
  assert.equal(a.state.queuedEntry,base+6*step);assert.equal(a.state.count,0);assert.equal(a.state.position,null);
  const b={...a,...run(a,6)};
  assert.equal(b.state.position,null);assert.equal(b.state.queuedEntry,base+6*step);
  const c={...b,...run(b,7)};
  assert.equal(c.state.position.entryAt,base+6*step);assert.equal(c.state.position.entryPrice,106);assert.equal(c.state.count,0);
  assert.deepEqual(run(c,7).state,c.state);
  const d=run(c,8);
  assert.equal(d.state.count,1);assert.equal(d.state.trades[0].reason,"TIME");assert.equal(d.state.position,null);assert.ok(d.state.realized>0);
});
test("catchup only executes a previously scheduled entry and does not backfill extra positions",()=>{
  const a=first(),d=run(a,12);
  assert.equal(d.state.count,1);
  assert.equal(d.state.trades[0].entryAt,base+6*step);
  assert.equal(d.state.queuedEntry,base+13*step);
  assert.equal(d.state.position,null);
});
test("paper stop cancels queued entry; open paper trade drains with no new entries",()=>{
  const a=first(),stopped={...a,...stopPaper(a)};
  assert.equal(stopped.state.queuedEntry,null);assert.equal(stopped.status,"STOPPED");assert.equal(run(stopped,8).state.count,0);
  const opened={...a,...run(a,7)},drain={...opened,...stopPaper(opened)};
  assert.equal(drain.status,"DRAINING");
  const done=run(drain,8);assert.equal(done.status,"STOPPED");assert.equal(done.state.position,null);assert.equal(done.state.queuedEntry,null);assert.equal(done.state.count,1);
});
test("paper exits conservative both-touch; stale/gap rejected without mutating state",()=>{
  const a=first();
  const result=run(a,7,{6:{open:106,close:106,high:130,low:80}});
  assert.equal(result.state.trades[0].reason,"STOP");
  assert.equal(a.state.count,0);
  assert.throws(()=>advancePaper(a,raw(8).filter((_,i)=>i!==6),base+8*step+1000));
  assert.throws(()=>advancePaper(a,raw(8),base+12*step+1000));
});
test("paper worker uses owner scope and revision CAS; conflict skips update and provider failure preserves ledger",async()=>{
  const wallet="0x"+"1".repeat(40),calls=[];
  const db=async(table,query,init)=>{calls.push({table,query,init});return init?.method==="PATCH"?[]:[row];};
  const r=await scanPaperRuns(wallet,db,async()=>raw(5),()=>base+5*step+1000);
  assert.equal(r.skipped,1);assert.equal(calls[0].query.wallet,"eq."+wallet);
  assert.equal(calls[1].query.revision,"eq.0");assert.equal(calls[1].query.status,"eq.RUNNING");
  assert.equal(JSON.parse(calls[1].init.body).revision,1);
  calls.length=0;await scanPaperRuns(wallet,db,async()=>{throw Error("offline");},()=>base+5*step+1000);
  const patch=JSON.parse(calls[1].init.body);assert.equal(patch.data_status,"UNAVAILABLE");assert.equal("state" in patch,false);
});

test("worker persists signal, entry, exit and aggregate totals across independent scans", async()=>{
  const wallet="0x"+"1".repeat(40);
  let saved=structuredClone(row);
  const db=async(_table,q,init)=>{
    assert.equal(q.wallet,"eq."+wallet);
    if(init?.method==="PATCH"){
      assert.equal(q.revision,"eq."+saved.revision);
      saved={...saved,...JSON.parse(init.body)};
      return [structuredClone(saved)];
    }
    return [structuredClone(saved)];
  };
  for(const n of [5,6,7,8]){
    const result=await scanPaperRuns(wallet,db,async()=>raw(n),()=>base+n*step+1000);
    assert.equal(result.checked,1);
    if(n===5)assert.equal(saved.state.queuedEntry,base+6*step);
    if(n===7)assert.ok(saved.state.position);
  }
  assert.equal(saved.revision,4);
  assert.equal(saved.state.count,1);
  assert.equal(saved.state.position,null);
  assert.ok(saved.state.realized>0);
  const {paperStats}=await import("../src/app/paperStats.ts");
  const totals=paperStats([saved]);
  assert.equal(totals.closed,1);
  assert.equal(totals.winRate,100);
  assert.ok(Math.abs(totals.net-totals.realized)<1e-8);
  assert.ok(Math.abs(totals.openNet)<1e-8);
  assert.equal(paperStats([]).winRate,null);
});

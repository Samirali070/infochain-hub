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

test("committed forward paper exit flows to RADAR exactly once with actual modeled ledger PnL",async()=>{
  const {scanTelegram}=await import("../src/app/telegramWorker.ts");
  const wallet="0x"+"1".repeat(40);
  let saved=structuredClone(row),link={wallet,revision:0,challenge_hash:null,issued_at:base,chat_id:"123",linked_at:base+step,daily:false,trades:true,kill_alerts:false,last_killed:null,kill_changed_at:0,last_worker_at:0};
  const outbox=new Map(),messages=[];
  const db=async(table,q,init={})=>{
    if(q.wallet)assert.equal(q.wallet,"eq."+wallet);
    const body=init.body?JSON.parse(init.body):null;
    if(table==="infochain_paper_runs"){
      if(init.method==="PATCH"){assert.equal(q.revision,"eq."+saved.revision);saved={...saved,...body};}
      return [structuredClone(saved)];
    }
    if(table==="infochain_telegram_links"){
      if(q.revision!==undefined&&q.revision!=="eq."+link.revision)return [];
      if(init.method==="PATCH")link={...link,...body};
      return [structuredClone(link)];
    }
    if(init.method==="POST"){assert.ok(!outbox.has(body.event_key));outbox.set(body.event_key,body);return [body];}
    if(init.method==="PATCH"){const k=q.event_key.slice(3);outbox.set(k,{...outbox.get(k),...body});return [];}
    return [...outbox.values()];
  };
  const bot=async(method,body)=>{if(method==="getUpdates")return [];assert.equal(method,"sendMessage");assert.equal(body.chat_id,"123");messages.push(body.text);return {};};
  for(const n of [5,6,7,8]){
    const clock=()=>base+n*step+61000;
    assert.equal((await scanPaperRuns(wallet,db,async()=>raw(n),clock)).checked,1);
    await scanTelegram(wallet,db,bot,"https://example.invalid",clock);
    if(n<8)assert.equal(messages.filter(m=>m.includes("virtual exit")).length,0);
  }
  assert.equal(saved.state.count,1);
  const exits=messages.filter(m=>m.includes("virtual exit"));
  assert.equal(exits.length,1);
  assert.ok(exits[0].includes("virtual only"));
  assert.ok(exits[0].includes("$"+saved.state.trades[0].netPnl.toFixed(2)));
  assert.ok(exits[0].includes("Reason: TIME"));
  await scanTelegram(wallet,db,bot,"https://example.invalid",()=>base+8*step+361000);
  assert.equal(messages.filter(m=>m.includes("virtual exit")).length,1);
});

test("every-candle signal queues future paper entry without stacking or retrospective fills",()=>{
  const every={...row,strategy:{...strategy,logic:"AND",conditions:[{indicator:"EVERY_BAR",period:1,operator:"ABOVE",threshold:0}]}};
  const a={...every,...run(every,5)};
  assert.equal(a.state.queuedEntry,base+6*step);assert.equal(a.state.position,null);
  const b={...a,...run(a,7)};
  assert.equal(b.state.position.entryAt,base+6*step);assert.equal(b.state.queuedEntry,null);
  const c=run(b,8);
  assert.equal(c.state.count,1);assert.equal(c.state.position,null);
  assert.equal(c.state.queuedEntry,base+9*step);
});

test("paper persists tightened stop only after close, exits on later bar and resumes legacy settings",()=>{
  const managed={...row,settings:{...settings,maxBars:10,targetPct:50,breakEvenAfterPct:2,trailPct:3},strategy:{...strategy,logic:"AND",conditions:[{indicator:"EVERY_BAR",period:1,operator:"ABOVE",threshold:0}]}};
  const a={...managed,...run(managed,5)};
  const b={...a,...run(a,7,{6:{open:106,close:112,high:113,low:105}})};
  assert.ok(b.state.position);
  assert.ok(Math.abs(b.state.position.stop-108.64)<1e-8);
  const c=run(b,8,{7:{open:108,close:108,high:109,low:107}});
  assert.equal(c.state.trades[0].reason,"STOP");assert.equal(c.state.trades[0].exitPrice,108);
});

test("paper ladder adds only previously queued future bar, stop cancels add, no offline backfill",()=>{
  const ladder={...row,settings:{...settings,entryMode:"DCA",entryCount:3,entryIntervalBars:1,maxBars:12,targetPct:80}};
  const a={...ladder,...run(ladder,5)},b={...a,...run(a,7)};
  assert.equal(b.state.position.entries,1);assert.equal(b.state.queuedEntry,base+8*step);
  const c={...b,...run(b,11)};
  assert.equal(c.state.position.entries,2);assert.equal(c.state.queuedEntry,base+12*step);
  const draining={...b,...stopPaper(b)},d=run(draining,11);
  assert.equal(d.state.position.entries,1);assert.equal(d.state.queuedEntry,null);
});
test("paper partial realizes immediately, ledger final campaign does not double count and queued adds cancel",()=>{
  const ladder={...row,settings:{...settings,entryMode:"DCA",entryCount:2,entryIntervalBars:1,maxBars:12,targetPct:10,partialTargetPct:3,partialClosePct:50}};
  const a={...ladder,...run(ladder,5)},b={...a,...run(a,7)};
  assert.equal(b.state.queuedEntry,base+8*step);
  const c={...b,...run(b,8,{7:{open:107,close:111,low:107,high:111}})};
  assert.ok(c.state.position.partial);assert.equal(c.state.queuedEntry,null);assert.equal(c.state.count,0);
  assert.equal(c.state.realized,c.state.position.partial.netPnl);
  const d=run(c,9,{7:{open:107,close:111,low:107,high:111},8:{open:112,close:118,low:112,high:118}});
  assert.equal(d.state.count,1);assert.equal(d.state.position,null);
  assert.equal(d.state.trades[0].netPnl,d.state.realized);
  assert.ok(Math.abs(d.state.cash-ladder.settings.balance-d.state.realized)<1e-8);
});

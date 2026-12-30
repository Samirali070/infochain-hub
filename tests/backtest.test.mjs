import test from "node:test";
import assert from "node:assert/strict";
import {completedOhlc,runBacktest,defaultBacktestSettings} from "../src/app/backtest.ts";
const step=3600000,base=Date.UTC(2026,0,1);
const strategy={market:"BTC",timeframe:"1h",direction:"LONG",conditions:[{indicator:"CHANGE_PCT",period:1,operator:"ABOVE",threshold:5}]};
const cfg={...defaultBacktestSettings,stopPct:10,targetPct:10,maxBars:24,feeBps:0,slippageBps:0};
const bar=(open,close=open,low=Math.min(open,close),high=Math.max(open,close))=>({open,close,low,high});
const prefix=[bar(100),bar(100),bar(110)];
function raw(bars){return [...bars,bar(100)].map((b,i)=>({...b,timestamp:(base+i*step)/1000}));}
function run(bars,settings=cfg,s=strategy){return runBacktest(raw(bars),s,settings,base+bars.length*step+1000);}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
test("next-open entry, time close, exact fees and adverse slippage on both sides",()=>{
  for(const direction of ["LONG","SHORT"]){
    const r=run([...prefix,bar(100,105)],{...cfg,stopPct:50,targetPct:50,maxBars:1,feeBps:10,slippageBps:100},{...strategy,direction});
    assert.equal(r.trades.length,1);const t=r.trades[0],side=direction==="LONG"?1:-1;
    const entry=100*(1+side*.01),exit=105*(1-side*.01),qty=100/entry,fees=(100+exit*qty)*.001;
    assert.equal(t.entryAt,base+3*step);assert.equal(t.reason,"TIME");
    near(t.entryPrice,entry);near(t.exitPrice,exit);near(t.fees,fees);near(t.netPnl,side*(exit-entry)*qty-fees);near(r.netPnl,t.netPnl);
    near(r.endingBalance,r.equity.at(-1).equity);
  }
});
test("same-bar stop wins over take profit, long and short",()=>{
  for(const direction of ["LONG","SHORT"]){
    const r=run([...prefix,bar(100,100,80,120)],cfg,{...strategy,direction});
    assert.equal(r.trades.length,1);assert.equal(r.trades[0].reason,"STOP");
    near(r.netPnl,-10);near(r.winRate,0);near(r.maxDrawdownPct,1);near(r.profitFactor,0);
  }
});
test("gap through stop fills at worse open, gap through take profit receives target conservatively",()=>{
  const stopped=run([...prefix,bar(100),bar(80,82)]);
  assert.equal(stopped.trades[0].reason,"STOP");near(stopped.trades[0].exitPrice,80);near(stopped.netPnl,-20);
  const target=run([...prefix,bar(100),bar(120,121)]);
  assert.equal(target.trades[0].reason,"TARGET");near(target.trades[0].exitPrice,110);near(target.netPnl,10);
});
test("margin exhaustion is capped at isolated collateral plus entry fee, not actual liquidation",()=>{
  const r=run([...prefix,bar(100),bar(50)],{...cfg,leverage:10,stopPct:30,feeBps:10});
  assert.equal(r.trades[0].reason,"MARGIN");near(r.netPnl,-101);near(r.endingBalance,899);
});
test("marks open trade at candle close, closes at end, no entry from final signal",()=>{
  const r=run([...prefix,bar(100,95),bar(95,103)],{...cfg,stopPct:50,targetPct:50});
  assert.equal(r.trades.length,1);assert.equal(r.trades[0].reason,"END");near(r.netPnl,3);near(r.maxDrawdownPct,.5);
  assert.equal(run(prefix).trades.length,0);
});
test("skip when capital cannot cover margin plus entry fee; no trades and empty win rate",()=>{
  const r=run([...prefix,bar(100)],{...cfg,balance:100,feeBps:10});
  assert.equal(r.skippedCapital,1);assert.equal(r.trades.length,0);assert.equal(r.winRate,null);assert.equal(r.profitFactor,null);near(r.netPnl,0);
});
test("no lookahead: appending future candles does not change completed earlier trades",()=>{
  const bars=[...prefix,bar(100,105)];
  const a=run(bars,{...cfg,maxBars:1});
  const b=run([...bars,bar(200,20,10,250),bar(20)],{...cfg,maxBars:1});
  assert.deepEqual(a.trades[0],b.trades[0]);
  const data=raw(bars);data.at(-1).close=999999;data.at(-1).high=999999;
  assert.deepEqual(runBacktest(data,strategy,{...cfg,maxBars:1},base+bars.length*step+1000).trades,a.trades);
});
test("reject invalid settings, malformed OHLC, gaps, stale data, and insufficient warmup",()=>{
  const bars=[...prefix,bar(100)],data=raw(bars),now=base+bars.length*step+1000;
  for(const s of [{...cfg,leverage:0},{...cfg,feeBps:NaN},{...cfg,maxBars:1.5},{...cfg,balance:50}])
    assert.throws(()=>runBacktest(data,strategy,s,now));
  assert.throws(()=>runBacktest(data,{...strategy,direction:"SHORT"},{...cfg,targetPct:100},now));
  const malformed=structuredClone(data);delete malformed[2].high;
  assert.throws(()=>completedOhlc(malformed,"1h",now));
  const inconsistent=structuredClone(data);inconsistent[2].low=500;
  assert.throws(()=>completedOhlc(inconsistent,"1h",now));
  assert.throws(()=>completedOhlc(data.filter((_,i)=>i!==2),"1h",now));
  assert.throws(()=>completedOhlc(data,"1h",now+step*8));
  assert.throws(()=>runBacktest(data,{...strategy,conditions:[{indicator:"RSI",period:14,operator:"ABOVE",threshold:50}]},cfg,now));
});

test("break-even is never retroactive, and costs remain in realized PnL",()=>{
  const r=run([...prefix,bar(100,105,95,106),bar(104,100,99,105)],{...cfg,breakEvenAfterPct:3,stopPct:10,targetPct:50,feeBps:10});
  assert.equal(r.trades[0].reason,"STOP");
  near(r.trades[0].exitPrice,100);
  near(r.trades[0].netPnl,-.2);
  assert.throws(()=>run(prefix,{...cfg,trailPct:-1}));
  assert.throws(()=>run(prefix,{...cfg,breakEvenAfterPct:null}));
});
test("trailing stops tighten only on completed closes; long/short mirror and gaps remain adverse",()=>{
  const long=run([...prefix,bar(100,110,96,112),bar(110,108,106,111),bar(103)],{...cfg,trailPct:5,targetPct:50});
  assert.equal(long.trades[0].reason,"STOP");near(long.trades[0].exitPrice,103);
  const short=run([...prefix,bar(100,90,88,104),bar(90,92,89,93),bar(97)],{...cfg,trailPct:5,targetPct:50},{...strategy,direction:"SHORT"});
  assert.equal(short.trades[0].reason,"STOP");near(short.trades[0].exitPrice,97);
});

test("partial TP splits exposure and fees, final campaign includes partial only once",()=>{
  const r=run([...prefix,bar(100,105,99,106),bar(105,111)],{...cfg,partialTargetPct:5,partialClosePct:50,feeBps:10});
  const t=r.trades[0];assert.equal(t.reason,"TARGET");assert.ok(t.partial);
  near(t.partial.notional,50);near(t.partial.netPnl,2.5-.05-.0525);
  near(t.netPnl,7.5-.1-.0525-.055);near(r.netPnl,t.netPnl);near(t.fees,.2075);
  const same=run([...prefix,bar(100,111,99,112)],{...cfg,partialTargetPct:5,partialClosePct:50,feeBps:10});
  near(same.netPnl,r.netPnl);
  const adverse=run([...prefix,bar(100,110,89,112)],{...cfg,partialTargetPct:5,partialClosePct:50});
  assert.equal(adverse.trades[0].reason,"STOP");assert.equal(adverse.trades[0].partial,undefined);
});
test("DCA divides total budget, averages fill prices and never loosens stop; grid waits for completed adverse level",()=>{
  const d=run([...prefix,bar(100),bar(95),bar(95)],{...cfg,entryMode:"DCA",entryCount:2,entryIntervalBars:1,targetPct:50});
  const t=d.trades[0];assert.equal(t.entries,2);near(t.notional,100);near(t.entryPrice,100/(50/100+50/95));near(t.netPnl,-2.5);
  const g=run([...prefix,bar(100,98,97,100),bar(97),bar(89)],{...cfg,entryMode:"GRID",entryCount:2,gridStepPct:2,targetPct:50});
  assert.equal(g.trades[0].entries,2);assert.equal(g.trades[0].reason,"STOP");near(g.trades[0].exitPrice,89);near(g.trades[0].notional,100);
  const noAdd=run([...prefix,bar(100,98,97,100),bar(89)],{...cfg,entryMode:"GRID",entryCount:2,gridStepPct:2,targetPct:50});
  assert.equal(noAdd.trades[0].entries,1);near(noAdd.trades[0].notional,50);
  assert.throws(()=>run(prefix,{...cfg,entryMode:"GRID",entryCount:5,gridStepPct:3}));
  assert.throws(()=>run(prefix,{...cfg,partialTargetPct:10}));
  assert.throws(()=>run(prefix,{...cfg,entryCount:6}));
});
test("short partial and ladder liquidation conserve campaign PnL and collateral cap",()=>{
  const short={...strategy,direction:"SHORT"};
  const r=run([...prefix,bar(100,94,93,101),bar(94,89,88,95)],{...cfg,partialTargetPct:5,partialClosePct:25},short);
  near(r.netPnl,8.75);near(r.trades[0].partial.netPnl,1.25);
  const d=run([...prefix,bar(100),bar(99),bar(40)],{...cfg,entryMode:"DCA",entryCount:2,entryIntervalBars:1,leverage:10,stopPct:50,targetPct:50,feeBps:10});
  assert.equal(d.trades[0].reason,"MARGIN");near(d.netPnl,-101);
});

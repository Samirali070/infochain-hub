import {test} from "node:test";
import assert from "node:assert/strict";
import {parseTradeHistory,recentExitPnl,reconcileAttempt,exitPnl} from "../src/app/tradeEvidence.ts";
const wallet="0x"+"1".repeat(40),market="0x"+"2".repeat(40),collateral="0x"+"3".repeat(40),hash="0x"+"4".repeat(64),orderKey="0x"+"5".repeat(64);
const at=Date.UTC(2026,11,30);
const seed={id:"c",account:wallet,marketAddress:market,initialCollateralTokenAddress:collateral,isLong:true,orderType:2,eventName:"OrderCreated",sizeDeltaUsd:10n**31n,timestamp:at/1000,transactionHash:hash,orderKey};
const attempt={key:"BTC:LONG:1h:"+at,at,intent:{pair:"BTC-USD",side:"LONG",collateral_usdc:5,leverage:2},hashes:[hash]};
test("correlates exact reported create hash and own market/side/size/order key; no inferred fill",()=>{
 const unrelated={...seed,id:"other",eventName:"OrderExecuted",orderKey:"0x"+"6".repeat(64)};
 const created=parseTradeHistory([seed,unrelated],wallet);
 assert.match(reconcileAttempt(attempt,created,market,collateral).status,/CREATED/);
 const filled=parseTradeHistory([seed,{...seed,id:"e",eventName:"OrderExecuted",transactionHash:"0x"+"7".repeat(64),timestamp:seed.timestamp+10}],wallet);
 assert.equal(reconcileAttempt(attempt,filled,market,collateral).status,"GMX ENTRY EXECUTED");
 assert.match(reconcileAttempt(attempt,filled,"0x"+"8".repeat(40),collateral).status,/UNVERIFIED/);
 assert.match(reconcileAttempt(attempt,parseTradeHistory([unrelated],wallet),market,collateral).status,/UNVERIFIED/);
 assert.match(reconcileAttempt(attempt,parseTradeHistory([seed,{...seed,id:"e",eventName:"OrderCancelled"}],wallet),market,collateral).status,/CANCELLED/);
});
test("exit PnL excludes entry, cancellation and foreign wallet; missing exit value is unknown",()=>{
 const exit={...seed,id:"x",orderType:4,eventName:"OrderExecuted",pnlUsd:-10n};
 const rows=parseTradeHistory([exit,exit,{...seed,id:"e",eventName:"OrderExecuted",pnlUsd:100n},{...exit,id:"z",account:"0x"+"9".repeat(40)}],wallet);
 assert.equal(rows.length,2);assert.equal(recentExitPnl(rows),-10n);assert.equal(exitPnl(rows.find(r=>r.id==="e")),undefined);
 assert.equal(recentExitPnl(parseTradeHistory([{...exit,pnlUsd:undefined}],wallet)),null);
 assert.throws(()=>parseTradeHistory([exit,{...exit,pnlUsd:20n}],wallet),/Conflicting/);
});
test("recent performance keeps provider costs in native collateral and missing values unknown",async()=>{
 const {recentPerformance}=await import("../src/app/tradeEvidence.ts");
 const e={...seed,id:"e",eventName:"OrderExecuted",collateralTotalCostAmount:2n};
 const x={...e,id:"x",orderKey:"0x"+"7".repeat(64),orderType:4,pnlUsd:9n,basePnlUsd:10n,collateralTotalCostAmount:1n};
 const r=recentPerformance(parseTradeHistory([e,x],wallet),collateral);
 assert.deepEqual(r,{fills:2,exits:1,pnl:9n,base:10n,costs:3n,positive:1});
 assert.equal(recentPerformance(parseTradeHistory([e,{...x,collateralTotalCostAmount:undefined}],wallet),collateral).costs,null);
 assert.equal(recentPerformance(parseTradeHistory([e,x],wallet),"0x"+"8".repeat(40)).costs,null);
});

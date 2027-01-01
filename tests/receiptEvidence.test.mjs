import test from "node:test";
import assert from "node:assert/strict";
import {Interface,zeroPadValue} from "ethers";
import {emitterInterface,SEPOLIA_ROUTER,SEPOLIA_EMITTER,checkedReceipt,ownCreatedOrders,executedPosition,completeSingleTrade,tokenFlow,providerTerminal} from "../src/app/receiptEvidence.ts";
import {auditLifecycle} from "../src/app/lifecycleAudit.ts";
const addr=n=>"0x"+n.repeat(40),hash=n=>"0x"+n.repeat(64);
const wallet=addr("1"),market=addr("2"),collateral=addr("3"),keeper=addr("4"),key=hash("5"),posKey=hash("6"),exitKey=hash("7"),stopKey=hash("8");
const size=10n*10n**30n,fee=12345n,price=10n**24n;
const event=(name,a={},u={},b={},h={},i={})=>{
 const data=[a,u,i,b,h,{},{}].map(x=>[Object.entries(x),[]]);
 return {address:SEPOLIA_EMITTER,...emitterInterface.encodeEventLog("EventLog2",[keeper,name,name,h.key??h.orderKey??key,zeroPadValue(wallet,32),data])};
};
const receipt=(tx,logs,block=1,from=wallet,to=SEPOLIA_ROUTER)=>({transactionHash:tx,from,to,status:"0x1",blockNumber:"0x"+block.toString(16),blockHash:hash("a"),gasUsed:"0x5208",effectiveGasPrice:"0x1",logs});
const created=(orderKey=key,type=2)=>event("OrderCreated",{account:wallet,receiver:wallet,market,initialCollateralToken:collateral},{orderType:BigInt(type),sizeDeltaUsd:size,initialCollateralDeltaAmount:5n*10n**6n,triggerPrice:type===6?1400n:0n,acceptablePrice:3000n},{isLong:true},{key:orderKey});
const fill=(orderKey=key,increase=true,remaining=increase?size:0n)=>[
 event("OrderExecuted",{account:wallet},{},{},{key:orderKey}),
 event(increase?"PositionIncrease":"PositionDecrease",{account:wallet,market,collateralToken:collateral},{sizeDeltaUsd:size,sizeInUsd:remaining,executionPrice:2000n},{isLong:true},{orderKey,positionKey:posKey},increase?{}:{basePnlUsd:10n**30n}),
 event("PositionFeesCollected",{market,collateralToken:collateral},{tradeSizeUsd:size,totalCostAmount:fee,"collateralTokenPrice.min":price,"collateralTokenPrice.max":price+1n},{isIncrease:increase},{orderKey,positionKey:posKey})
];
const a=receipt(hash("1"),[created(),created(stopKey,6)]),b=receipt(hash("2"),fill(),2,keeper,keeper),c=receipt(hash("3"),[created(exitKey,4)],3),d=receipt(hash("4"),fill(exitKey,false),4,keeper,keeper);
test("ABI-encoded GMX receipt verifies owner creation, separately executed position and fee range",()=>{
 const orders=ownCreatedOrders(checkedReceipt(a,a.transactionHash),wallet);
 assert.equal(orders.length,2);
 const filled=executedPosition(b,wallet,orders[0]);
 assert.equal(filled.key,posKey);assert.equal(filled.feeLow,fee*price);
 assert.equal(filled.feeHigh,fee*(price+1n));
 const close=executedPosition(d,wallet,ownCreatedOrders(c,wallet)[0]);
 assert.equal(completeSingleTrade(filled,close),true);
 assert.equal(completeSingleTrade(filled,{...close,sizeAfter:1n}),false);
});
test("rejects foreign receipt, emitter impersonation, contradictory terminal and missing fee information",()=>{
 assert.throws(()=>ownCreatedOrders({...a,from:keeper},wallet));
 assert.throws(()=>ownCreatedOrders({...a,logs:a.logs.map(l=>({...l,address:keeper}))},wallet));
 assert.throws(()=>checkedReceipt(a,b.transactionHash));
 const order=ownCreatedOrders(a,wallet)[0];
 assert.equal(executedPosition({...b,logs:[...b.logs,event("OrderCancelled",{}, {},{}, {key})]},wallet,order),null);
 assert.equal(executedPosition({...b,logs:b.logs.slice(0,2)},wallet,order).feeLow,null);
});
test("receipt audit reports full observed endpoints, no inferred stop protection or missing fees",async()=>{
 const trade=(r,orderKey,type)=>({id:orderKey,account:wallet,marketAddress:market,initialCollateralTokenAddress:collateral,isLong:true,orderType:type,eventName:"OrderExecuted",sizeDeltaUsd:size,timestamp:1000,transactionHash:r.transactionHash,orderKey});
 const trades=[trade(b,key,2),trade(d,exitKey,4)];
 const result=await auditLifecycle({wallet,hashes:[a.transactionHash,c.transactionHash],trades,positions:[],orders:[],collateral:{address:collateral,decimals:6},receipt:async h=>[a,b,c,d].find(r=>r.transactionHash===h)??null});
 assert.match(result.lifecycle,/MATCHING FULL/);
 assert.equal(result.orders[0].status,"ENTRY EXECUTED ON-CHAIN");
 assert.equal(result.stopStatus,"NO UNIQUE CURRENT POSITION · REVIEW");
 assert.ok(result.fees);assert.ok(result.flows);assert.equal(result.basePnl,"1");assert.ok(result.baseLessCosts);
 const missing=await auditLifecycle({wallet,hashes:[a.transactionHash],trades:null,positions:null,orders:null,collateral:null,receipt:async()=>a});
 assert.match(missing.lifecycle,/WAITING/);assert.equal(missing.fees,null);
 const event1=trades[0],order=ownCreatedOrders(a,wallet)[0];
 assert.equal(providerTerminal([event1,{...event1,eventName:"OrderCancelled"}],wallet,order).conflict,true);
});
test("observed transfer flows use only exact token and wallet",()=>{
 const abi=new Interface(["event Transfer(address indexed from,address indexed to,uint256 value)"]);
 const transfer=(from,to,n,address=collateral)=>({address,...abi.encodeEventLog("Transfer",[from,to,n])});
 const r=receipt(hash("1"),[transfer(wallet,keeper,10n),transfer(keeper,wallet,4n),transfer(keeper,wallet,100n,market)]);
 assert.deepEqual(tokenFlow(r,collateral,wallet),{incoming:4n,outgoing:10n,net:-6n});
});

test("agent performance requires exact reserved entry, complete position history and unambiguous transfers",async()=>{
 const {verifyAgentPerformance,proveUninterrupted,settledCollateral}=await import("../src/app/agentPerformance.ts");
 const {matchesReservedEntry,verifySavedAttribution}=await import("../src/app/agentLedger.ts");
 const va="0x1b8ac606de71686fd2a1aedecb6e0efba28909a2",at=Date.UTC(2027,0,1);
 const intent={action:"OPEN_PERP",pair:"BTC-USD",side:"LONG",collateral_usdc:5,leverage:2,stop_loss:1400,margin_mode:"ISOLATED",route:"GMX_V2"};
 const row={intent,market,collateral,collateral_decimals:6,index_decimals:30,reported_hashes:[a.transactionHash],reserved_at:at};
 const abi=new Interface(["event Transfer(address indexed from,address indexed to,uint256 value)"]);
 const tr=(from,to,n)=>({address:collateral,...abi.encodeEventLog("Transfer",[from,to,n])});
 const stop=event("OrderCreated",{account:wallet,receiver:wallet,market,initialCollateralToken:collateral},{orderType:6n,sizeDeltaUsd:size,initialCollateralDeltaAmount:0n,triggerPrice:1400n,acceptablePrice:1390n},{isLong:true},{key:stopKey});
 const aa={...a,logs:[created(),stop,tr(wallet,va,5000000n)]};
 const dd={...d,logs:[...d.logs,tr(market,wallet,6000000n)]};
 const history=[b,dd].map((r,index)=>({...r.logs[1],blockNumber:r.blockNumber,blockHash:r.blockHash,transactionHash:r.transactionHash,logIndex:"0x"+index}));
 const trade=(r,orderKey,type)=>({id:orderKey,account:wallet,marketAddress:market,initialCollateralTokenAddress:collateral,isLong:true,orderType:type,eventName:"OrderExecuted",sizeDeltaUsd:size,timestamp:1000,transactionHash:r.transactionHash,orderKey});
 const chain={receipt:async h=>[aa,b,c,dd].find(r=>r.transactionHash===h)??null,finalized:async()=>4n,block:async()=>({hash:hash("a"),timestamp:"0x"+(at/1000).toString(16)}),logs:async()=>history};
 const trades=[trade(b,key,2),trade(dd,exitKey,4)];
 const result=await verifyAgentPerformance(wallet,row,aa.transactionHash,c.transactionHash,trades,chain);
 assert.equal(result.netUnits,"1000000");assert.equal(result.depositUnits,"5000000");assert.equal(result.payoutUnits,"6000000");
 assert.throws(()=>matchesReservedEntry({...row,intent:{...intent,collateral_usdc:6}},ownCreatedOrders(aa,wallet)),/match/);
 assert.throws(()=>proveUninterrupted([...history,{...history[0],logIndex:"0x9"}],wallet,row,b,dd,posKey),/Intervening/);
 assert.throws(()=>settledCollateral(wallet,row,aa,b,c,{...dd,logs:[...dd.logs,tr(keeper,wallet,1n)]},5000000n),/Ambiguous/);
 await assert.rejects(verifyAgentPerformance(wallet,row,aa.transactionHash,c.transactionHash,trades,{...chain,finalized:async()=>3n}),/finalized/);
 await assert.rejects(verifyAgentPerformance(wallet,row,aa.transactionHash,c.transactionHash,trades,{...chain,logs:async()=>history.slice(0,1)}),/history/);
 const strategy={market:"BTC",timeframe:"1h",direction:"LONG",conditions:[{indicator:"RSI",period:14,operator:"ABOVE",threshold:30}]};
 const saved={id:"test",name:"Agent",prompt:"BTC RSI",proposal:{strategy,reason:"test"},settings:{amount:"5",leverage:"2",stopLoss:"1400",slippage:"1",noStop:false},history_limit:250};
 assert.equal(verifySavedAttribution(saved,{strategy,historyLimit:250},intent,1,1).name,"Agent");
 assert.throws(()=>verifySavedAttribution(saved,{strategy,historyLimit:500},intent,1,1),/changed/);
 assert.throws(()=>verifySavedAttribution(saved,{strategy,historyLimit:250},{...intent,stop_loss:1300},1,1),/differs/);
});

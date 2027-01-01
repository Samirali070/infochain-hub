import test from "node:test";
import assert from "node:assert/strict";
import {parseScope,planSavedSignal} from "../src/app/agentPlan.ts";
const now=Date.UTC(2026,11,30,12,5),start=Date.UTC(2026,11,30,11),id="00000000-0000-4000-8000-000000000001";
const scope={strategyId:id,expiresAt:now+3600000,maxActions:2,maxCollateral:5,maxLeverage:2,maxSlippage:1};
const row={id,name:"Example",prompt:"BTC long",proposal:{strategy:{market:"BTC",timeframe:"1h",direction:"LONG",conditions:[{indicator:"CHANGE_PCT",period:1,operator:"ABOVE",threshold:0}]},reason:"Test"},settings:{amount:"5",leverage:"2",stopLoss:"45000",slippage:"0.5",noStop:false},history_limit:250,enabled:true,last_status:"MATCH",last_checked_candle:start};
const event={strategy_id:id,candle_open:start,close_price:48000};
const b={revision:0,limits:{maxTrade:10,dailyCap:15,maxLeverage:3,maxSlippage:1,mandatoryStopLoss:true,stopped:false,gmxEnabled:true},day:"",spent_cents:0,last_attempt:0,signals:[]};
test("read-only plan uses saved rules, exact current candle and budget without reserving",()=>{
 const before=JSON.stringify(b);const result=planSavedSignal(scope,row,event,b,now);
 assert.equal(result.status,"CANDIDATE");assert.equal(result.remaining,10);assert.equal(result.entry.intent.stop_loss,45000);assert.equal(JSON.stringify(b),before);
 assert.equal(planSavedSignal(scope,row,null,b,now).status,"WAIT");
 assert.equal(planSavedSignal(scope,{...row,last_checked_candle:start-3600000},event,b,now).status,"WAIT");
});
test("scope expiry, cap, paused strategy, disabled stop, and reservations fail closed",()=>{
 assert.throws(()=>parseScope({...scope,expiresAt:now},now),/expiry/);
 assert.throws(()=>parseScope({...scope,maxActions:1},now),/expiry/);
 assert.throws(()=>planSavedSignal({...scope,maxCollateral:4},row,event,b,now),/scope blocks/);
 assert.throws(()=>planSavedSignal(scope,{...row,enabled:false},event,b,now),/paused/);
 assert.throws(()=>planSavedSignal(scope,{...row,settings:{...row.settings,noStop:true}},event,b,now),/stop loss/);
 assert.throws(()=>planSavedSignal(scope,row,event,{...b,limits:{...b.limits,stopped:true}},now),/limits/);
 assert.throws(()=>planSavedSignal(scope,row,event,{...b,signals:[{key:"BTC:LONG:1h:"+start,at:now-180000}]},now),/already attempted/);
});

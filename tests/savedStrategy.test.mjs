import test from "node:test";
import assert from "node:assert/strict";
import {parseSavedDraft,monitorDecision} from "../src/app/savedStrategy.ts";
import {parseStrategyProposal} from "../src/app/strategyEngine.ts";
const draft={name:"RSI test",prompt:"BTC RSI",proposal:{strategy:{market:"BTC",timeframe:"15m",direction:"LONG",conditions:[{indicator:"RSI",period:14,operator:"BELOW",threshold:30}]},reason:"Valid"},settings:{amount:"5",leverage:"2",stopLoss:"",slippage:"0.5",noStop:false},history_limit:250};
test("saved draft preserves validated rules and user input only",()=>{
  assert.deepEqual(parseSavedDraft(draft,parseStrategyProposal),draft);
  assert.throws(()=>parseSavedDraft({...draft,wallet:"not allowed"},parseStrategyProposal));
  assert.throws(()=>parseSavedDraft({...draft,history_limit:2000},parseStrategyProposal));
  assert.throws(()=>parseSavedDraft({...draft,settings:{...draft.settings,amount:"NaN"}},parseStrategyProposal));
  assert.throws(()=>parseSavedDraft({...draft,proposal:{strategy:null,reason:"Unsupported"}},parseStrategyProposal));
});
test("monitor only evaluates latest closed interval and deduplicates checkpoint",()=>{
  const duration=900000,now=duration*100+1000,bar={timestamp:duration*99,close:100,matched:true};
  assert.equal(monitorDecision(bar,duration,now,null).status,"MATCH");
  assert.equal(monitorDecision({...bar,matched:false},duration,now,null).status,"WAIT");
  assert.equal(monitorDecision(bar,duration,now,bar.timestamp).status,"ALREADY_CHECKED");
  assert.throws(()=>monitorDecision({...bar,timestamp:duration*98},duration,now,null));
  assert.throws(()=>monitorDecision({...bar,close:0},duration,now,null));
});

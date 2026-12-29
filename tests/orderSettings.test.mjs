import { test } from "node:test";
import assert from "node:assert/strict";
import { parseOrderSettings, allowedSlippage, checkOrderSettings, hasIndicatorRules } from "../src/app/orderSettings.ts";

test("structured values are validated without accepting injected or cross-mode fields", () => {
  assert.deepEqual(parseOrderSettings({amount:5, leverage:2, stopLoss:1400, slippage:0.3}, "perp"), {amount:5, leverage:2, stopLoss:1400, slippage:0.3});
  for (const raw of [null, [], {amount:"5"}, {amount:0}, {amount:0.001}, {leverage:11}, {stopLoss:-1}, {slippage:NaN}, {slippage:5.01}, {execute:true}]) assert.throws(() => parseOrderSettings(raw,"perp"));
  assert.throws(() => parseOrderSettings({leverage:2},"spot"));
});
test("selected slippage fails closed if above current guardrail", () => {
  assert.equal(allowedSlippage(0.3,1),true);
  assert.equal(allowedSlippage(0.3,0.2),false);
  assert.equal(allowedSlippage(0.3,NaN),false);
  assert.equal(allowedSlippage(0.333,1),false);
});
test("returned proposal cannot substitute user-entered settings", () => {
  const perp={intent:{action:"OPEN_PERP",collateral_usdc:5,leverage:2,stop_loss:1400},reason:"OK"};
  const spot={intent:{action:"SWAP",params:{amount_usd:5,max_slippage_pct:0.3}},reason:"OK"};
  assert.equal(checkOrderSettings(perp,{amount:5,leverage:2,stopLoss:1400}),perp);
  for (const settings of [{amount:7},{leverage:3},{stopLoss:1500}]) assert.equal(checkOrderSettings(perp,settings).intent,null);
  assert.equal(checkOrderSettings(spot,{slippage:0.5}).intent,null);
  assert.equal(checkOrderSettings(spot,{slippage:0.3}),spot);
});
test("indicator handoff is advisory and preserves immediate order flow", () => {
  assert.equal(hasIndicatorRules("BTC long when RSI(14) crosses above 30"),true);
  assert.equal(hasIndicatorRules("Buy BTC at market"),false);
});

test("strategy order maps compiled market and direction with explicit sizing and capped slippage",async()=>{
  const {strategyEntry}=await import("../src/app/orderSettings.ts");
  const strategy={market:"ETH",direction:"SHORT",timeframe:"4h",conditions:[]};
  const fields={amount:5,leverage:2,stopLoss:1500,slippage:0.3};
  const {intent,slippage}=strategyEntry(strategy,fields,1,false);
  assert.deepEqual(intent,{action:"OPEN_PERP",pair:"ETH-USD",side:"SHORT",collateral_usdc:5,leverage:2,stop_loss:1500,margin_mode:"ISOLATED",route:"GMX_V2"});
  assert.equal(slippage,0.3);
  assert.throws(()=>strategyEntry(strategy,fields,0.2,false));
  assert.throws(()=>strategyEntry(strategy,{amount:5,leverage:2},1,false));
  assert.throws(()=>strategyEntry(strategy,{amount:5},1,true));
  assert.throws(()=>strategyEntry(strategy,{...fields,amount:0.01,leverage:1.5},1,false));
  assert.throws(()=>strategyEntry({...strategy,market:"ARB"},fields,1,false));
  assert.equal(strategyEntry(strategy,{amount:5,leverage:2},1,true).intent.stop_loss,null);
  assert.equal(strategyEntry(strategy,{amount:5,leverage:2},1,true).slippage,1);
});

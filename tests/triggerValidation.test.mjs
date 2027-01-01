import { test } from "node:test";
import assert from "node:assert/strict";
import { validateTriggers, estimateEntryLiquidation } from "../src/app/triggerValidation.ts";

test("long SL must fall between estimated liquidation and mark; TP above mark", () => {
  assert.doesNotThrow(() => validateTriggers(true, 49000, 45000, 46000, 55000));
  assert.throws(() => validateTriggers(true, 49000, 45000, 30000, 55000), /liquidation/);
  assert.throws(() => validateTriggers(true, 49000, 45000, 45000, 0), /liquidation/);
  assert.throws(() => validateTriggers(true, 49000, 45000, 49000, 0), /mark price/);
});
test("short SL must fall between mark and estimated liquidation; TP below mark", () => {
  assert.doesNotThrow(() => validateTriggers(false, 100, 120, 110, 90));
  assert.throws(() => validateTriggers(false, 100, 120, 120, 90), /liquidation/);
  assert.throws(() => validateTriggers(false, 100, 120, 90, 0), /mark price/);
  assert.throws(() => validateTriggers(false, 100, 120, 0, 100), /mark price/);
});
test("missing liquidation blocks SL but permits TP-only", () => {
  assert.throws(() => validateTriggers(true, 100, undefined, 90, 0), /unavailable/);
  assert.doesNotThrow(() => validateTriggers(true, 100, undefined, 0, 110));
});
test("bad inputs and rounding onto a boundary are rejected", () => {
  for (const bad of [NaN, Infinity, -1]) assert.throws(() => validateTriggers(true, 100, 80, bad, 110));
  assert.throws(() => validateTriggers(true, 100, 80, 99.999, 0), /mark price/);
  assert.throws(() => validateTriggers(true, 100, 80, 0, 0));
  assert.throws(() => validateTriggers(true, 0, 80, 90, 110), /Mark price/);
});
test("entry estimate is explicitly approximate and checks inputs", () => {
  assert.equal(estimateEntryLiquidation(100, 2, 0.01, true), 51);
  assert.equal(estimateEntryLiquidation(100, 2, 0.01, false), 149);
  assert.equal(estimateEntryLiquidation(0, 2, 0.01, true), undefined);
});

test("position trigger status is observational and detects missing, frozen, partial or mismatched orders",async()=>{
 const {triggerObservation}=await import("../src/app/triggerValidation.ts");
 const p={sizeInUsd:"100",isLong:true,markPrice:100n*10n**30n,liquidationPrice:50n*10n**30n};
 const sl={orderType:6,isFrozen:false,sizeRaw:"100",trigger:90};
 assert.equal(triggerObservation(p,null,6),"UNKNOWN");
 assert.equal(triggerObservation(p,[],6),"NOT LISTED");
 assert.equal(triggerObservation(p,[sl],6),"FULL-SIZE REQUEST LISTED");
 assert.equal(triggerObservation(p,[{...sl,sizeRaw:"50"}],6),"PARTIAL-SIZE REQUEST");
 assert.equal(triggerObservation(p,[{...sl,isFrozen:true}],6),"FROZEN");
 assert.equal(triggerObservation(p,[{...sl,trigger:40}],6),"TRIGGER NEEDS REVIEW");
 assert.equal(triggerObservation(p,[sl,sl],6),"MULTIPLE · REVIEW");
});

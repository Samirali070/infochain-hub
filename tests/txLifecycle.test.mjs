import test from "node:test";
import assert from "node:assert/strict";
import {receiptOutcome} from "../src/app/txLifecycle.ts";
const hash="0x"+"1".repeat(64),replacement="0x"+"2".repeat(64);
test("receipt confirmation is separate from pending or reverted receipt",()=>{
  assert.deepEqual(receiptOutcome(hash,{status:1}),{hash,receiptConfirmed:true});
  assert.deepEqual(receiptOutcome(hash,undefined,new Error("RPC timeout")),{hash,receiptConfirmed:false});
  assert.throws(()=>receiptOutcome(hash,{status:0}),new RegExp(hash));
});
test("repriced orders use confirmed replacement hash while cancel/changed transactions are uncertain",()=>{
  const e={code:"TRANSACTION_REPLACED",reason:"repriced",cancelled:false,receipt:{status:1},replacement:{hash:replacement}};
  assert.deepEqual(receiptOutcome(hash,undefined,e),{hash:replacement,receiptConfirmed:true});
  assert.throws(()=>receiptOutcome(hash,undefined,{...e,reason:"cancelled",cancelled:true}),/cancelled or replaced/);
  assert.throws(()=>receiptOutcome(hash,undefined,{...e,reason:"replaced"}),/cancelled or replaced/);
});

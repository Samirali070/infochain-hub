import {test} from "node:test";
import assert from "node:assert/strict";
import {assertWalletContext,ensureWalletLogin} from "../src/app/walletAccess.ts";
const address="0x"+"a".repeat(40);
test("connected Sepolia wallet uses passive account and chain checks only",async()=>{
 const methods=[];const eth={request:async({method})=>{methods.push(method);return method==="eth_accounts"?[address]:"0x66eee";}};
 await assertWalletContext(eth,address);
 assert.deepEqual(methods,["eth_accounts","eth_chainId"]);
 await assert.rejects(assertWalletContext(eth,"0x"+"b".repeat(40)));
});
test("shared session prevents redundant login prompt, concurrent login coalesces",async()=>{
 const oldFetch=globalThis.fetch;let signed=0,authorized=true;
 globalThis.window={ethereum:{request:async({method})=>{if(method==="eth_accounts")return [address];if(method==="eth_chainId")return "0x66eee";if(method==="personal_sign"){signed++;return "0x"+"a".repeat(130);}assert.fail(method);}}};
 globalThis.location={host:"example.invalid"};
 globalThis.fetch=async(url,init)=>init?.method==="POST"?(authorized=true,Response.json({ok:true})):Response.json({authorized});
 try{
  await ensureWalletLogin(address);assert.equal(signed,0);
  authorized=false;await Promise.all([ensureWalletLogin(address),ensureWalletLogin(address)]);assert.equal(signed,1);
  await ensureWalletLogin(address);assert.equal(signed,1);
 }finally{delete globalThis.window;delete globalThis.location;globalThis.fetch=oldFetch;}
});

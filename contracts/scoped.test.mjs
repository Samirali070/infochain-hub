import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import solc from "solc";
import ganache from "ganache";
import {BrowserProvider,ContractFactory,Contract,parseEther,parseUnits} from "ethers";
const source=fs.readFileSync(new URL("./ScopedGmxAccount.sol",import.meta.url),"utf8");
const mock=`pragma solidity 0.8.30;
import "./ScopedGmxAccount.sol";
contract MockToken {mapping(address=>uint256) public allowanceAmount;function approve(address spender,uint256 amount) external returns(bool){require(spender==address(bytes20(hex"72f13a44c8ba16a678cad549f17bc9e06d2b8bd2")));allowanceAmount[msg.sender]=amount;return true;}}
contract MockRouter {
 uint public callsSeen; uint public feeSeen; address public receiver;
 function multicall(bytes[] calldata calls) external payable returns(bytes[] memory r){
  require(calls.length==5&&msg.value==2e15);
  require(bytes4(calls[0][:4])==IScopedRouter.sendWnt.selector&&bytes4(calls[1][:4])==IScopedRouter.sendTokens.selector&&bytes4(calls[2][:4])==IScopedRouter.createOrder.selector&&bytes4(calls[3][:4])==IScopedRouter.sendWnt.selector&&bytes4(calls[4][:4])==IScopedRouter.createOrder.selector);
  (address token,address vault,uint amount)=abi.decode(calls[1][4:],(address,address,uint));
  require(token==address(bytes20(hex"3253a335e7bffb4790aa4c25c4250d206e9b9773"))&&vault==address(bytes20(hex"1b8ac606de71686fd2a1aedecb6e0efba28909a2"))&&amount==5e6);
  IScopedRouter.Order memory a=abi.decode(calls[2][4:],(IScopedRouter.Order));IScopedRouter.Order memory b=abi.decode(calls[4][4:],(IScopedRouter.Order));
  require(a.addresses.receiver==msg.sender&&b.addresses.receiver==msg.sender&&a.addresses.cancellationReceiver==msg.sender&&b.addresses.cancellationReceiver==msg.sender&&a.orderType==2&&b.orderType==6&&a.numbers.sizeDeltaUsd==10e30&&b.numbers.sizeDeltaUsd==10e30&&a.numbers.acceptablePrice==2000&&b.numbers.triggerPrice==1500&&b.numbers.acceptablePrice==1490&&a.isLong&&b.isLong&&b.autoCancel);
  callsSeen=calls.length;feeSeen=msg.value;receiver=msg.sender;r=new bytes[](5);r[2]=abi.encode(bytes32(uint256(1)));r[4]=abi.encode(bytes32(uint256(2)));
 }
}`;
const out=JSON.parse(solc.compile(JSON.stringify({language:"Solidity",sources:{"ScopedGmxAccount.sol":{content:source},"Mock.sol":{content:mock}},settings:{optimizer:{enabled:true,runs:200},evmVersion:"shanghai",outputSelection:{"*":{"*":["abi","evm.bytecode.object","evm.deployedBytecode.object"]}}}})));
assert.deepEqual((out.errors??[]).filter(e=>e.severity==="error").map(e=>e.formattedMessage),[]);
const account=out.contracts["ScopedGmxAccount.sol"].ScopedGmxAccount, token=out.contracts["Mock.sol"].MockToken, router=out.contracts["Mock.sol"].MockRouter;
const collateral="0x3253a335e7bffb4790aa4c25c4250d206e9b9773",routerAddress="0x3fb6d5429612588510341ea60aacc282db264295",market="0xb6fc4c9eb02c35a134044526c62bb15014ac0bcc";
test("isolated on-chain scope denies outsiders, enforces one-shot, exact batch, fee and allowance, revokes and expires",async()=>{
 const raw=ganache.provider({chain:{chainId:421614,hardfork:"shanghai"},logging:{quiet:true},wallet:{totalAccounts:3}});
 try{
  const provider=new BrowserProvider(raw),owner=await provider.getSigner(0),delegate=await provider.getSigner(1),outsider=await provider.getSigner(2);
  await raw.request({method:"evm_setAccountCode",params:[collateral,"0x"+token.evm.deployedBytecode.object]});
  await raw.request({method:"evm_setAccountCode",params:[routerAddress,"0x"+router.evm.deployedBytecode.object]});
  const factory=new ContractFactory(account.abi,account.evm.bytecode.object,owner);
  const now=(await provider.getBlock("latest")).timestamp;
  const args=[await delegate.getAddress(),market,true,5000000n,parseUnits("10",30),2000n,1500n,1490n,parseEther("0.001"),now+3600];
  const deploy=async(a=args)=>{const c=await factory.deploy(...a);await c.waitForDeployment();return c;};
  await assert.rejects(deploy([...args.slice(0,4),parseUnits("51",30),...args.slice(5)]));
  const c=await deploy();
  await (await owner.sendTransaction({to:await c.getAddress(),value:parseEther("0.01")})).wait();
  await assert.rejects(c.connect(outsider).requestEntry.staticCall());
  await assert.rejects(c.connect(delegate).revoke.staticCall());
  await assert.rejects(c.connect(delegate).ownerRecover.staticCall(await delegate.getAddress(),1n,"0x"));
  await (await c.connect(delegate).requestEntry()).wait();
  assert.equal(await c.consumed(),true);
  const m=new Contract(routerAddress,router.abi,provider),t=new Contract(collateral,token.abi,provider);
  assert.equal(await m.callsSeen(),5n);assert.equal(await m.feeSeen(),parseEther("0.002"));assert.equal((await m.receiver()).toLowerCase(),(await c.getAddress()).toLowerCase());assert.equal(await t.allowanceAmount(await c.getAddress()),0n);
  await assert.rejects(c.connect(delegate).requestEntry.staticCall());
  const revoked=await deploy();await (await revoked.revoke()).wait();assert.equal(await revoked.revoked(),true);await assert.rejects(revoked.connect(delegate).requestEntry.staticCall());
  const expired=await deploy();await raw.request({method:"evm_increaseTime",params:[3700]});await raw.request({method:"evm_mine",params:[]});await assert.rejects(expired.connect(delegate).requestEntry.staticCall());
  await (await c.ownerRecover(await owner.getAddress(),parseEther("0.001"),"0x")).wait();assert.equal(await c.revoked(),true);
 }finally{await raw.disconnect();}
});

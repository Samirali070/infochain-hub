import {Interface,id} from "ethers";
import EventEmitter from "@gmx-io/sdk/abis/EventEmitter";
import type {Trade} from "./tradeEvidence.ts";

export const SEPOLIA_ROUTER="0x3fb6d5429612588510341ea60aacc282db264295";
export const SEPOLIA_EMITTER="0xa973c2692c1556e1a3d478e745e9a75624aedc73";
export const hashPattern=/^0x[0-9a-f]{64}$/i;
const addressPattern=/^0x[0-9a-f]{40}$/i;
export const emitterInterface=new Interface(EventEmitter);
const transfers=new Interface(["event Transfer(address indexed from,address indexed to,uint256 value)"]);
type Log={address:string;topics:string[];data:string;removed?:boolean};
export type RpcReceipt={transactionHash:string;from:string;to:string|null;status:string;blockNumber:string;blockHash:string;gasUsed:string;effectiveGasPrice:string;logs:Log[]};
type Field=string|bigint|boolean;
type Event={name:string;address:Map<string,Field>;uint:Map<string,Field>;int:Map<string,Field>;bool:Map<string,Field>;bytes32:Map<string,Field>};
const same=(a:unknown,b:unknown)=>typeof a==="string"&&typeof b==="string"&&a.toLowerCase()===b.toLowerCase();
function fields(group:unknown):Map<string,Field>{
  if(!Array.isArray(group))throw Error("Invalid GMX event.");
  const map=new Map<string,Field>();
  for(const entry of group){if(!Array.isArray(entry)||typeof entry[0]!=="string"||map.has(entry[0])||!["string","bigint","boolean"].includes(typeof entry[1]))throw Error("Ambiguous GMX field.");map.set(entry[0],entry[1]);}
  return map;
}
export function eventLogs(receipt:RpcReceipt):Event[]{
  const result:Event[]=[];
  for(const log of receipt.logs){
    if(!same(log.address,SEPOLIA_EMITTER))continue;
    if(log.removed)throw Error("Removed GMX log.");
    const event=emitterInterface.parseLog({topics:log.topics,data:log.data});
    if(!event||!["EventLog","EventLog1","EventLog2"].includes(event.name))continue;
    const name=event.args[1] as string,data=event.args[event.args.length-1];
    if(typeof name!=="string"||!same(log.topics[1],id(name)))throw Error("Invalid GMX event name.");
    result.push({name,address:fields(data[0][0]),uint:fields(data[1][0]),int:fields(data[2][0]),bool:fields(data[3][0]),bytes32:fields(data[4][0])});
  }
  return result;
}
const hex=(x:unknown)=>typeof x==="string"&&/^0x[0-9a-f]+$/i.test(x);
export function checkedReceipt(raw:unknown,hash:string):RpcReceipt|null{
  if(raw===null)return null;
  if(!raw||typeof raw!=="object")throw Error("Invalid RPC receipt.");
  const r=raw as RpcReceipt;
  if(!same(r.transactionHash,hash)||!addressPattern.test(r.from)||!(r.to===null||addressPattern.test(r.to))||!["0x0","0x1"].includes(r.status)||!hex(r.blockNumber)||!hashPattern.test(r.blockHash)||!hex(r.gasUsed)||!hex(r.effectiveGasPrice)||!Array.isArray(r.logs)||r.logs.length>1500)throw Error("Invalid RPC receipt.");
  if(r.logs.some(l=>!l||!addressPattern.test(l.address)||!Array.isArray(l.topics)||l.topics.some(t=>!hashPattern.test(t))||typeof l.data!=="string"||!/^0x(?:[0-9a-f]{2})*$/i.test(l.data)))throw Error("Invalid receipt logs.");
  return r;
}
export type CreatedOrder={key:string;market:string;collateral:string;isLong:boolean;type:number;size:bigint;margin:bigint;trigger:bigint;bound:bigint};
export function ownCreatedOrders(receipt:RpcReceipt,wallet:string):CreatedOrder[]{
  if(receipt.status!=="0x1"||!same(receipt.from,wallet)||!same(receipt.to,SEPOLIA_ROUTER))throw Error("Not a successful direct wallet GMX router request.");
  const rows=eventLogs(receipt).filter(e=>e.name==="OrderCreated");
  if(!rows.length||rows.length>3||rows.some(e=>!same(e.address.get("account"),wallet)||!same(e.address.get("receiver"),wallet)))throw Error("No unambiguous owner-created orders.");
  const orders=rows.map(e=>{
    const key=e.bytes32.get("key"),market=e.address.get("market"),collateral=e.address.get("initialCollateralToken"),isLong=e.bool.get("isLong"),type=e.uint.get("orderType"),size=e.uint.get("sizeDeltaUsd"),margin=e.uint.get("initialCollateralDeltaAmount"),trigger=e.uint.get("triggerPrice"),bound=e.uint.get("acceptablePrice");
    if(typeof key!=="string"||!hashPattern.test(key)||typeof market!=="string"||!addressPattern.test(market)||typeof collateral!=="string"||!addressPattern.test(collateral)||typeof isLong!=="boolean"||typeof type!=="bigint"||![BigInt(2),BigInt(3),BigInt(4),BigInt(5),BigInt(6)].includes(type)||typeof size!=="bigint"||size<=BigInt(0)||typeof margin!=="bigint"||margin<BigInt(0)||typeof trigger!=="bigint"||trigger<BigInt(0)||typeof bound!=="bigint"||bound<=BigInt(0))throw Error("Unsupported or incomplete order event.");
    return {key:key.toLowerCase(),market:market.toLowerCase(),collateral:collateral.toLowerCase(),isLong,type:Number(type),size,margin,trigger,bound};
  });
  if(new Set(orders.map(o=>o.key)).size!==orders.length)throw Error("Duplicate order key.");
  return orders;
}
export type PositionEvidence={key:string;sizeDelta:bigint;sizeAfter:bigint;price:bigint;basePnl:bigint|null;feeLow:bigint|null;feeHigh:bigint|null};
export function executedPosition(receipt:RpcReceipt,wallet:string,order:CreatedOrder):PositionEvidence|null{
  if(receipt.status!=="0x1")return null;
  const events=eventLogs(receipt),matchKey=(e:Event)=>same(e.bytes32.get("key"),order.key),matchOrder=(e:Event)=>same(e.bytes32.get("orderKey"),order.key);
  const terminal=events.filter(e=>["OrderExecuted","OrderCancelled","OrderFrozen"].includes(e.name)&&matchKey(e));
  if(terminal.length!==1||terminal[0].name!=="OrderExecuted"||(terminal[0].address.has("account")&&!same(terminal[0].address.get("account"),wallet)))return null;
  const increase=order.type===2||order.type===3;
  const positions=events.filter(e=>e.name===(increase?"PositionIncrease":"PositionDecrease")&&matchOrder(e)&&same(e.address.get("account"),wallet)&&same(e.address.get("market"),order.market)&&same(e.address.get("collateralToken"),order.collateral)&&e.bool.get("isLong")===order.isLong);
  if(positions.length!==1)return null;
  const p=positions[0],key=p.bytes32.get("positionKey"),sizeDelta=p.uint.get("sizeDeltaUsd"),sizeAfter=p.uint.get("sizeInUsd"),price=p.uint.get("executionPrice");
  if(typeof key!=="string"||!hashPattern.test(key)||typeof sizeDelta!=="bigint"||sizeDelta<=BigInt(0)||sizeDelta>order.size||typeof sizeAfter!=="bigint"||sizeAfter<BigInt(0)||typeof price!=="bigint"||price<=BigInt(0))return null;
  let feeLow:bigint|null=null,feeHigh:bigint|null=null;
  const fee=events.filter(e=>e.name==="PositionFeesCollected"&&matchOrder(e)&&same(e.bytes32.get("positionKey"),key)&&same(e.address.get("market"),order.market)&&same(e.address.get("collateralToken"),order.collateral)&&e.bool.get("isIncrease")===increase&&e.uint.get("tradeSizeUsd")===sizeDelta);
  if(fee.length===1){
    const c=fee[0].uint.get("totalCostAmount"),lo=fee[0].uint.get("collateralTokenPrice.min"),hi=fee[0].uint.get("collateralTokenPrice.max");
    if(typeof c==="bigint"&&c>=BigInt(0)&&typeof lo==="bigint"&&lo>BigInt(0)&&typeof hi==="bigint"&&hi>=lo){feeLow=c*lo;feeHigh=c*hi;}
  }
  const base=p.int.get("basePnlUsd");
  const insolvent=events.some(e=>e.name==="InsolventClose"&&matchOrder(e));
  return {key:key.toLowerCase(),sizeDelta,sizeAfter,price,basePnl:!increase&&!insolvent&&typeof base==="bigint"?base:null,feeLow:insolvent?null:feeLow,feeHigh:insolvent?null:feeHigh};
}
export function verifyTerminal(receipt:RpcReceipt,wallet:string,order:CreatedOrder,name:"OrderCancelled"|"OrderFrozen"){
  if(receipt.status!=="0x1")return false;
  const events=eventLogs(receipt).filter(e=>["OrderExecuted","OrderCancelled","OrderFrozen"].includes(e.name)&&same(e.bytes32.get("key"),order.key));
  return events.length===1&&events[0].name===name&&(!events[0].address.has("account")||same(events[0].address.get("account"),wallet));
}
export function providerTerminal(rows:Trade[],wallet:string,order:CreatedOrder){
  const events=rows.filter(t=>same(t.account,wallet)&&same(t.orderKey,order.key)&&same(t.marketAddress,order.market)&&same(t.initialCollateralTokenAddress,order.collateral)&&t.isLong===order.isLong&&t.orderType===order.type);
  const terminals=events.filter(t=>["OrderExecuted","OrderCancelled"].includes(t.eventName));
  if(terminals.length>1)return {conflict:true,event:null};
  return {conflict:false,event:terminals[0]??(events[0]?.eventName==="OrderFrozen"?events[0]:null)};
}
/** Token flows are observed transfers, never a proof of all lifecycle costs. */
export function tokenFlow(receipt:RpcReceipt,token:string,wallet:string){
  let incoming=BigInt(0),outgoing=BigInt(0);
  for(const log of receipt.logs){
    if(!same(log.address,token)||!same(log.topics[0],transfers.getEvent("Transfer")!.topicHash))continue;
    const p=transfers.parseLog(log);
    if(!p||log.removed)throw Error("Ambiguous token transfer.");
    if(same(p.args[0],wallet))outgoing+=p.args[2];
    if(same(p.args[1],wallet))incoming+=p.args[2];
  }
  return {incoming,outgoing,net:incoming-outgoing};
}
export function completeSingleTrade(entry:PositionEvidence,exit:PositionEvidence){
  // Exact observed endpoints only; caller must also reject intervening or conflicting actions.
  return entry.key===exit.key&&entry.sizeAfter===entry.sizeDelta&&entry.sizeDelta===exit.sizeDelta&&exit.sizeAfter===BigInt(0);
}

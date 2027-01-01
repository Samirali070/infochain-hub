import {Interface,id} from "ethers";
import {checkedReceipt,eventLogs,executedPosition,completeSingleTrade,ownCreatedOrders,providerTerminal,SEPOLIA_EMITTER,emitterInterface,hashPattern,type RpcReceipt,type CreatedOrder} from "./receiptEvidence.ts";
import {matchesReservedEntry,type LedgerRow,type Performance} from "./agentLedger.ts";
import type {Trade} from "./tradeEvidence.ts";
const VAULT="0x1b8ac606de71686fd2a1aedecb6e0efba28909a2";
const transfer=new Interface(["event Transfer(address indexed from,address indexed to,uint256 value)"]);
const same=(a:unknown,b:unknown)=>typeof a==="string"&&typeof b==="string"&&a.toLowerCase()===b.toLowerCase();
type ChainLog=RpcReceipt["logs"][number]&{transactionHash:string;blockNumber:string;blockHash:string;logIndex:string};
type Reader={receipt:(h:string)=>Promise<RpcReceipt|null>;block:(n:string)=>Promise<{hash:string;timestamp:string}|null>;finalized:()=>Promise<bigint>;logs:(from:bigint,to:bigint)=>Promise<unknown>};
export const POSITION_TOPICS=[[...["EventLog","EventLog1","EventLog2"].map(n=>emitterInterface.getEvent(n)!.topicHash)],[id("PositionIncrease"),id("PositionDecrease")]];
function requireThat(value:unknown,message:string):asserts value{if(!value)throw Error(message);}
function matchesPosition(e:ReturnType<typeof eventLogs>[number],wallet:string,row:LedgerRow){
 return same(e.address.get("account"),wallet)&&same(e.address.get("market"),row.market)&&same(e.address.get("collateralToken"),row.collateral)&&e.bool.get("isLong")===(row.intent.side==="LONG");
}
/** Require every relevant position event from the pinned emitter, not just indexer-selected endpoints. */
export function proveUninterrupted(raw:unknown,wallet:string,row:LedgerRow,entry:RpcReceipt,exit:RpcReceipt,positionKey:string){
 requireThat(Array.isArray(raw)&&raw.length<=5000,"Position history unavailable.");
 const seen=new Set<string>(),matches:ChainLog[]=[];
 for(const value of raw){
  const l=value as ChainLog;
  requireThat(l&&same(l.address,SEPOLIA_EMITTER)&&!l.removed&&hashPattern.test(l.transactionHash)&&hashPattern.test(l.blockHash)&&/^0x[0-9a-f]+$/i.test(l.blockNumber)&&/^0x[0-9a-f]+$/i.test(l.logIndex)&&Array.isArray(l.topics)&&l.topics.length>=2&&POSITION_TOPICS[0].includes(l.topics[0])&&POSITION_TOPICS[1].includes(l.topics[1])&&BigInt(l.blockNumber)>=BigInt(entry.blockNumber)&&BigInt(l.blockNumber)<=BigInt(exit.blockNumber),"Malformed position history.");
  const k=l.transactionHash+":"+l.logIndex;requireThat(!seen.has(k),"Duplicate position history.");seen.add(k);
  const event=eventLogs({...entry,logs:[l]})[0];
  requireThat(event&&["PositionIncrease","PositionDecrease"].includes(event.name)&&typeof event.address.get("account")==="string"&&typeof event.address.get("market")==="string"&&typeof event.address.get("collateralToken")==="string"&&typeof event.bool.get("isLong")==="boolean","Unknown position event layout.");
  if(matchesPosition(event,wallet,row)){
   requireThat(same(event.bytes32.get("positionKey"),positionKey),"Conflicting position identity.");
   matches.push(l);
  }else if(same(event.bytes32.get("positionKey"),positionKey))throw Error("Conflicting position identity.");
 }
 requireThat(matches.length===2,"Intervening position changes or incomplete history.");
 for(const r of [entry,exit]){
  const corresponding=matches.filter(l=>same(l.transactionHash,r.transactionHash)&&same(l.blockHash,r.blockHash)&&BigInt(l.blockNumber)===BigInt(r.blockNumber));
  requireThat(corresponding.length===1&&r.logs.some(l=>same(l.address,corresponding[0].address)&&l.data===corresponding[0].data&&JSON.stringify(l.topics)===JSON.stringify(corresponding[0].topics)),"Receipt and history conflict.");
 }
}
/** Strict cashflow subset: one direct USDC.SG deposit and one direct payout.
 * External/native transfers, rebates claimed later and ambiguous swaps are not net USD PnL. */
export function settledCollateral(wallet:string,row:LedgerRow,entryRequest:RpcReceipt,entryFill:RpcReceipt,exitRequest:RpcReceipt,exitFill:RpcReceipt,margin:bigint){
 let deposit=BigInt(0),payout=BigInt(0),gas=BigInt(0),depositCount=0,payoutCount=0;
 const receipts=[...new Map([entryRequest,entryFill,exitRequest,exitFill].map(r=>[r.transactionHash,r])).values()];
 for(const r of receipts){
  if(same(r.from,wallet))gas+=BigInt(r.gasUsed)*BigInt(r.effectiveGasPrice);
  for(const l of r.logs){
   if(!same(l.topics[0],transfer.getEvent("Transfer")!.topicHash))continue;
   if(l.topics.length!==3)continue;
   const parsed=transfer.parseLog(l);if(!parsed)throw Error("Invalid transfer.");
   const [from,to,amount]=parsed.args;
   if(!same(from,wallet)&&!same(to,wallet))continue;
   requireThat(!l.removed&&same(l.address,row.collateral)&&typeof amount==="bigint"&&amount>BigInt(0),"Unexpected wallet token transfer.");
   if(same(from,wallet)&&same(to,VAULT)&&same(r.transactionHash,entryRequest.transactionHash)){deposit+=amount;depositCount++;}
   else if(same(to,wallet)&&(same(from,row.market)||same(from,VAULT))&&same(r.transactionHash,exitFill.transactionHash)){payout+=amount;payoutCount++;}
   else throw Error("Ambiguous collateral transfer.");
  }
 }
 requireThat(depositCount===1&&deposit===margin&&payoutCount===1,"Exact deposit and payout not proven.");
 return {netUnits:(payout-deposit).toString(),depositUnits:deposit.toString(),payoutUnits:payout.toString(),decimals:row.collateral_decimals,gasWei:gas.toString()};
}
export async function verifyAgentPerformance(wallet:string,row:LedgerRow,entryHash:string,exitHash:string|null,trades:Trade[],chain:Reader):Promise<Performance>{
 requireThat(row.reported_hashes.includes(entryHash),"Entry hash not recorded for this reservation.");
 const read=async(h:string)=>{const r=checkedReceipt(await chain.receipt(h),h);requireThat(r&&r.status==="0x1","Successful receipt unavailable.");return r;};
 const entryRequest=await read(entryHash),entryOrders=ownCreatedOrders(entryRequest,wallet);
 const {entry,stop,margin}=matchesReservedEntry(row,entryOrders);
 const exitRequest=exitHash&&exitHash!==entryHash?await read(exitHash):entryRequest;
 const exitOrders=exitRequest===entryRequest?[stop]:ownCreatedOrders(exitRequest,wallet);
 const exits=exitOrders.filter(o=>[4,5,6].includes(o.type)&&o.market===entry.market&&o.collateral===entry.collateral&&o.isLong===entry.isLong&&o.size===entry.size);
 requireThat(exits.length===1&&(exitRequest===entryRequest||exitOrders.length===1),"One full matching close request required.");
 const exit=exits[0];
 const fill=async(order:CreatedOrder)=>{
  const t=providerTerminal(trades,wallet,order);
  requireThat(!t.conflict&&t.event?.eventName==="OrderExecuted","Keeper fill not yet indexed.");
  const receipt=await read(t.event.transactionHash),position=executedPosition(receipt,wallet,order);
  requireThat(position&&position.sizeDelta===t.event.sizeDeltaUsd&&position.sizeDelta===order.size,"Exact keeper fill not proven.");
  return {receipt,position};
 };
 const [a,b]=await Promise.all([fill(entry),fill(exit)]);
 const first=BigInt(a.receipt.blockNumber),last=BigInt(b.receipt.blockNumber);
 requireThat(BigInt(entryRequest.blockNumber)<=first&&BigInt(exitRequest.blockNumber)<=last&&first<last&&completeSingleTrade(a.position,b.position),"Not one complete, flat-to-flat position.");
 // Bounded RPC cost: fail closed on longer histories instead of silently truncating.
 requireThat(last-first<=BigInt(100000),"Position span exceeds this beta's verification limit.");
 requireThat(await chain.finalized()>=last,"Awaiting finalized Sepolia blocks.");
 const unique=[...new Map([entryRequest,a.receipt,exitRequest,b.receipt].map(r=>[r.blockNumber,r])).values()];
 const blocks=await Promise.all(unique.map(r=>chain.block(r.blockNumber)));
 for(let j=0;j<unique.length;j++)requireThat(blocks[j]&&same(blocks[j]!.hash,unique[j].blockHash)&&/^0x[0-9a-f]+$/i.test(blocks[j]!.timestamp),"Canonical block unavailable.");
 const stamp=(r:RpcReceipt)=>Number(BigInt(blocks[unique.findIndex(x=>x.blockNumber===r.blockNumber)]!.timestamp))*1000;
 requireThat(stamp(entryRequest)>=row.reserved_at-5000&&stamp(entryRequest)<=row.reserved_at+900000,"Entry outside reservation window.");
 const history:unknown[]=[];
 for(let start=first;start<=last;start+=BigInt(20000)){
  const end=start+BigInt(19999)>last?last:start+BigInt(19999);
  const chunk=await chain.logs(start,end);requireThat(Array.isArray(chunk)&&history.length+chunk.length<=5000,"Position history unavailable or too large.");history.push(...chunk);
 }
 proveUninterrupted(history,wallet,row,a.receipt,b.receipt,a.position.key);
 return {...settledCollateral(wallet,row,entryRequest,a.receipt,exitRequest,b.receipt,margin),closedAt:stamp(b.receipt),entryFill:a.receipt.transactionHash,exitFill:b.receipt.transactionHash};
}

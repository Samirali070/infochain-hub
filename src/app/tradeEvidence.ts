import type {Attempt} from "./aiBudget.ts";
const address=/^0x[0-9a-f]{40}$/i,hash=/^0x[0-9a-f]{64}$/i;
const eventNames=["OrderCreated","OrderExecuted","OrderCancelled","OrderUpdated","OrderFrozen"] as const;
type EventName=typeof eventNames[number];
export type Trade={id:string;account:string;marketAddress?:string;isLong?:boolean;orderType:number;eventName:EventName;sizeDeltaUsd?:bigint;pnlUsd?:bigint;basePnlUsd?:bigint;collateralTotalCostAmount?:bigint;timestamp:number;transactionHash:string;orderKey:string;initialCollateralTokenAddress:string};
function int(raw:unknown):bigint|undefined{
  if(typeof raw==="bigint")return raw;
  if(typeof raw==="string"&&/^-?[0-9]{1,100}$/.test(raw))return BigInt(raw);
  return undefined;
}
export function parseTradeHistory(raw:unknown,wallet:string):Trade[]{
  if(!address.test(wallet))throw Error("Invalid history wallet.");
  const list=Array.isArray(raw)?raw:raw&&typeof raw==="object"?(raw as {trades?:unknown}).trades:null;
  if(!Array.isArray(list)||list.length>100)throw Error("Unexpected GMX history format.");
  const byId=new Map<string,Trade>();
  for(const item of list){
    if(!item||typeof item!=="object"||typeof item.account!=="string"||!address.test(item.account))throw Error("Unexpected GMX history format.");
    if(item.account.toLowerCase()!==wallet.toLowerCase())continue;
    if(typeof item.id!=="string"||!item.id||item.id.length>200||!eventNames.includes(item.eventName)||
       !Number.isInteger(item.orderType)||item.orderType<0||item.orderType>8||
       !Number.isSafeInteger(item.timestamp)||item.timestamp<=0||item.timestamp>8.64e12||
       typeof item.transactionHash!=="string"||!hash.test(item.transactionHash)||typeof item.orderKey!=="string"||!hash.test(item.orderKey)||
       typeof item.initialCollateralTokenAddress!=="string"||!address.test(item.initialCollateralTokenAddress)||
       (item.marketAddress!==undefined&&(typeof item.marketAddress!=="string"||!address.test(item.marketAddress)))||
       (item.isLong!==undefined&&typeof item.isLong!=="boolean"))throw Error("Unexpected GMX history format.");
    const row:Trade={id:item.id,account:item.account.toLowerCase(),marketAddress:item.marketAddress?.toLowerCase(),isLong:item.isLong,
      orderType:item.orderType,eventName:item.eventName,transactionHash:item.transactionHash.toLowerCase(),orderKey:item.orderKey.toLowerCase(),
      initialCollateralTokenAddress:item.initialCollateralTokenAddress.toLowerCase(),timestamp:item.timestamp<1e12?item.timestamp*1000:item.timestamp,
      sizeDeltaUsd:int(item.sizeDeltaUsd),pnlUsd:int(item.pnlUsd),basePnlUsd:int(item.basePnlUsd),collateralTotalCostAmount:int(item.collateralTotalCostAmount)};
    const prev=byId.get(row.id);
    if(prev&&Object.keys(row).some(k=>row[k as keyof Trade]!==prev[k as keyof Trade]))throw Error("Conflicting GMX event data.");
    byId.set(row.id,row);
  }
  return [...byId.values()].sort((a,b)=>b.timestamp-a.timestamp);
}
export const isExecutedExit=(t:Trade)=>t.eventName==="OrderExecuted"&&[4,5,6,7].includes(t.orderType);
export const exitPnl=(t:Trade)=>isExecutedExit(t)?t.pnlUsd:undefined;
export function recentExitPnl(rows:Trade[]):bigint|null{
  const exits=rows.filter(isExecutedExit);
  if(exits.some(t=>t.pnlUsd===undefined)||new Set(exits.map(t=>t.orderKey)).size!==exits.length)return null;
  return exits.reduce((sum,t)=>sum+t.pnlUsd!,BigInt(0));
}
/** Only matching provider events; a user-reported hash is not an on-chain proof of exact approval. */
export function reconcileAttempt(attempt:Attempt,rows:Trade[],market:string,collateral:string){
  const intent=attempt.intent;
  if(!intent||!attempt.hashes?.length)return {status:"RESERVED · NO HASH REPORTED",orderKey:null};
  if(!address.test(market)||!address.test(collateral))return {status:"MARKET UNAVAILABLE",orderKey:null};
  const match=(t:Trade)=>t.orderType===2&&t.marketAddress===market.toLowerCase()&&t.initialCollateralTokenAddress===collateral.toLowerCase()&&t.isLong===(intent.side==="LONG");
  const expectedSize=BigInt(Math.round(intent.collateral_usdc*intent.leverage*100))*BigInt(10)**BigInt(28);
  const keys=[...new Set(rows.filter(t=>match(t)&&t.eventName==="OrderCreated"&&attempt.hashes!.includes(t.transactionHash)&&t.sizeDeltaUsd===expectedSize&&t.timestamp>=attempt.at-60000).map(t=>t.orderKey))];
  if(keys.length!==1)return {status:keys.length?"AMBIGUOUS ENTRY EVENTS":"HASH REPORTED · ENTRY UNVERIFIED",orderKey:null};
  const orderKey=keys[0];
  const events=rows.filter(t=>t.orderKey===orderKey&&match(t));
  const createdTime=Math.min(...events.filter(t=>t.eventName==="OrderCreated").map(t=>t.timestamp));
  const executed=events.filter(t=>t.eventName==="OrderExecuted"),cancelled=events.filter(t=>t.eventName==="OrderCancelled");
  if(executed.some(t=>t.timestamp<createdTime||t.sizeDeltaUsd!==expectedSize)||cancelled.some(t=>t.timestamp<createdTime)||executed.length>1||cancelled.length>1||(executed.length&&cancelled.length))return {status:"CONFLICTING GMX EVENTS",orderKey};
  return {status:executed.length?"GMX ENTRY EXECUTED":cancelled.length?"GMX ENTRY CANCELLED":events[0]?.eventName==="OrderFrozen"?"GMX ENTRY FROZEN":"GMX ENTRY CREATED · FILL UNVERIFIED",orderKey};
}

/** Recent executed actions only. Native collateral cost is not necessarily a fee-adjusted USD PnL. */
export function recentPerformance(rows:Trade[],collateral:string){
  const fills=rows.filter(t=>t.eventName==="OrderExecuted"&&[2,3,4,5,6,7,8].includes(t.orderType));
  const exits=fills.filter(isExecutedExit);
  const unique=new Set(fills.map(t=>t.orderKey)).size===fills.length;
  const sum=(rs:Trade[],get:(t:Trade)=>bigint|undefined)=>rs.some(t=>get(t)===undefined)?null:rs.reduce((total,t)=>total+get(t)!,BigInt(0));
  const costs=unique&&fills.every(t=>t.initialCollateralTokenAddress.toLowerCase()===collateral.toLowerCase()&&t.collateralTotalCostAmount!==undefined&&t.collateralTotalCostAmount>=BigInt(0))?sum(fills,t=>t.collateralTotalCostAmount):null;
  const pnl=unique?recentExitPnl(rows):null;
  return {fills:fills.length,exits:exits.length,pnl,base:unique?sum(exits,t=>t.basePnlUsd):null,costs,positive:pnl===null?null:exits.filter(t=>t.pnlUsd!>BigInt(0)).length};
}

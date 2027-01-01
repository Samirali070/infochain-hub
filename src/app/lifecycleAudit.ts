import {checkedReceipt,completeSingleTrade,executedPosition,hashPattern,ownCreatedOrders,providerTerminal,tokenFlow,verifyTerminal,type CreatedOrder,type PositionEvidence,type RpcReceipt} from "./receiptEvidence.ts";
import type {Trade} from "./tradeEvidence.ts";

type OpenOrder={account:string;key:string;marketAddress:string;initialCollateralTokenAddress:string;isLong:boolean;orderType:number;sizeDeltaUsd:bigint;triggerPrice:bigint;isFrozen:boolean};
type Position={account:string;marketAddress:string;collateralTokenAddress:string;isLong:boolean;sizeInUsd:bigint};
type Inputs={wallet:string;hashes:string[];trades:Trade[]|null;positions:Position[]|null;orders:OpenOrder[]|null;receipt:(hash:string)=>Promise<RpcReceipt|null>;collateral:{address:string;decimals:number}|null};
const same=(a:string,b:string)=>a.toLowerCase()===b.toLowerCase();
export type AuditOrder={key:string;type:number;side:string;sizeUsd:string;triggerRaw:string;status:string;fillHash?:string;position?:{positionKey:string;sizeUsd:string;remainingUsd:string};feeRange?:[string,string]};
const display=(n:bigint,decimals=30)=>{
  const sign=n<BigInt(0)?"-":"",abs=n<BigInt(0)?-n:n,scale=BigInt(10)**BigInt(decimals),s=abs/scale,frac=(abs%scale).toString().padStart(decimals,"0").slice(0,decimals===18?12:6).replace(/0+$/,"");
  return sign+s.toString()+(frac?"."+frac:"");
};
function orderMatches(a:CreatedOrder,b:CreatedOrder){return same(a.market,b.market)&&same(a.collateral,b.collateral)&&a.isLong===b.isLong;}
export async function auditLifecycle(i:Inputs){
  if(i.hashes.length<1||i.hashes.length>2||i.hashes.some(h=>!hashPattern.test(h))||new Set(i.hashes.map(h=>h.toLowerCase())).size!==i.hashes.length)throw Error("Enter one entry and optional close transaction hash.");
  const cache=new Map<string,Promise<RpcReceipt|null>>();
  const read=(hash:string)=>{
    const h=hash.toLowerCase();
    if(!cache.has(h)){if(cache.size>=8)throw Error("Receipt check limit reached.");cache.set(h,i.receipt(h).then(r=>checkedReceipt(r,h)));}
    return cache.get(h)!;
  };
  const creation=await Promise.all(i.hashes.map(async hash=>{
    const receipt=await read(hash);if(!receipt)return {hash,receipt:null,orders:[] as CreatedOrder[],status:"RECEIPT NOT FOUND"};
    if(!same(receipt.from,i.wallet))throw Error("Transaction is not from this wallet.");
    if(receipt.status==="0x0")return {hash,receipt,orders:[] as CreatedOrder[],status:"TRANSACTION REVERTED"};
    try{return {hash,receipt,orders:ownCreatedOrders(receipt,i.wallet),status:"OWNER GMX REQUEST CONFIRMED"};}
    catch{return {hash,receipt,orders:[] as CreatedOrder[],status:"RECEIPT CONFIRMED · ORDER UNVERIFIED"};}
  }));
  const inspected=await Promise.all(creation.flatMap(c=>c.orders.map(async order=>{
    const result:AuditOrder={key:order.key,type:order.type,side:order.isLong?"LONG":"SHORT",sizeUsd:display(order.size),triggerRaw:order.trigger.toString(),status:"CREATED ON-CHAIN · EXECUTION UNVERIFIED"};
    let fill:PositionEvidence|null=null,fillReceipt:RpcReceipt|null=null;
    const terminal=i.trades?providerTerminal(i.trades,i.wallet,order):null;
    if(terminal?.conflict)result.status="CONFLICTING PROVIDER EVENTS";
    else if(terminal?.event){
      const event=terminal.event;
      try{
        const r=await read(event.transactionHash);
        if(r&&c.receipt&&BigInt(r.blockNumber)>=BigInt(c.receipt.blockNumber)){
          if(event.eventName==="OrderExecuted"){
            fill=executedPosition(r,i.wallet,order);
            if(fill&&event.sizeDeltaUsd===fill.sizeDelta){
              fillReceipt=r;
              result.status=order.type===2||order.type===3?"ENTRY EXECUTED ON-CHAIN":"REDUCTION EXECUTED ON-CHAIN";
              result.position={positionKey:fill.key,sizeUsd:display(fill.sizeDelta),remainingUsd:display(fill.sizeAfter)};
              if(fill.feeLow!==null&&fill.feeHigh!==null)result.feeRange=[display(fill.feeLow),display(fill.feeHigh)];
              result.fillHash=r.transactionHash;
            }else{fill=null;result.status="PROVIDER FILL · RECEIPT NOT VERIFIED";}
          }else if((event.eventName==="OrderCancelled"||event.eventName==="OrderFrozen")&&verifyTerminal(r,i.wallet,order,event.eventName)){
            result.status=event.eventName==="OrderCancelled"?"CANCELLED ON-CHAIN":"FROZEN ON-CHAIN";result.fillHash=r.transactionHash;
          }
        }
      }catch{result.status="TERMINAL RECEIPT UNAVAILABLE";}
    }
    return {order,result,fill,fillReceipt,created:c.receipt!};
  })));
  const entries=inspected.filter(o=>[2,3].includes(o.order.type)&&o.fill);
  const exits=inspected.filter(o=>[4,5,6].includes(o.order.type)&&o.fill);
  let stopStatus="NO VERIFIED ENTRY";
  if(entries.length===1){
    const e=entries[0],stops=inspected.filter(o=>o.order.type===6&&orderMatches(o.order,e.order));
    if(stops.some(s=>s.fill))stopStatus="STOP REDUCTION EXECUTED";
    else if(!stops.length)stopStatus="NO ATTACHED STOP FOUND";
    else if(!i.orders||!i.positions)stopStatus="STOP CREATED · CURRENT REQUEST UNAVAILABLE";
    else{
      const positions=i.positions.filter(p=>same(p.account,i.wallet)&&same(p.marketAddress,e.order.market)&&same(p.collateralTokenAddress,e.order.collateral)&&p.isLong===e.order.isLong&&p.sizeInUsd>BigInt(0));
      const matching=i.orders.filter(o=>same(o.account,i.wallet)&&stops.some(s=>same(o.key,s.order.key)&&same(o.marketAddress,s.order.market)&&same(o.initialCollateralTokenAddress,s.order.collateral)&&o.isLong===s.order.isLong&&o.orderType===6&&o.triggerPrice===s.order.trigger));
      stopStatus=positions.length!==1?"NO UNIQUE CURRENT POSITION · REVIEW":matching.length!==1?"STOP NOT UNIQUELY LISTED":matching[0].isFrozen?"STOP FROZEN":matching[0].sizeDeltaUsd===positions[0].sizeInUsd?"FULL-SIZE STOP REQUEST LISTED (NOT GUARANTEED)":"STOP SIZE DOES NOT MATCH";
    }
  }
  let lifecycle="WAITING FOR VERIFIED ENTRY AND EXIT",fees:[string,string]|null=null,basePnl:string|null=null,baseLessCosts:[string,string]|null=null,flows:null|{token:string;out:string;incoming:string;net:string;gasEth:string}=null;
  if(entries.length===1&&exits.length===1){
    const a=entries[0],b=exits[0];
    const ordered=BigInt(a.fillReceipt!.blockNumber)<BigInt(b.fillReceipt!.blockNumber);
    if(ordered&&orderMatches(a.order,b.order)&&completeSingleTrade(a.fill!,b.fill!)){
      lifecycle="MATCHING FULL ENTRY AND EXIT OBSERVED";
      const af=a.fill!,bf=b.fill!;
      if(bf.basePnl!==null)basePnl=display(bf.basePnl);
      if(af.feeLow!==null&&af.feeHigh!==null&&bf.feeLow!==null&&bf.feeHigh!==null){
        const lo=af.feeLow+bf.feeLow,hi=af.feeHigh+bf.feeHigh;
        fees=[display(lo),display(hi)];
        if(bf.basePnl!==null)baseLessCosts=[display(bf.basePnl-hi),display(bf.basePnl-lo)];
      }
      if(i.collateral&&same(i.collateral.address,a.order.collateral)&&Number.isInteger(i.collateral.decimals)&&i.collateral.decimals>=0&&i.collateral.decimals<=30){
        // Count each receipt once, never count keeper-paid gas as wallet gas.
        const receipts=[...new Map([a.created,a.fillReceipt!,b.created,b.fillReceipt!].map(r=>[r.transactionHash.toLowerCase(),r])).values()];
        let incoming=BigInt(0),outgoing=BigInt(0),gas=BigInt(0);
        for(const r of receipts){const f=tokenFlow(r,i.collateral.address,i.wallet);incoming+=f.incoming;outgoing+=f.outgoing;if(same(r.from,i.wallet))gas+=BigInt(r.gasUsed)*BigInt(r.effectiveGasPrice);}
        flows={token:"USDC.SG",out:display(outgoing,i.collateral.decimals),incoming:display(incoming,i.collateral.decimals),net:display(incoming-outgoing,i.collateral.decimals),gasEth:display(gas,18)};
      }
    }else lifecycle="ENTRY/EXIT DO NOT FORM ONE FULL OBSERVED POSITION";
  }else if(entries.length>1||exits.length>1)lifecycle="MULTIPLE FILLS · MANUAL REVIEW";
  return {chain:"Arbitrum Sepolia",transactions:creation.map(c=>({hash:c.hash,status:c.status})),orders:inspected.map(x=>x.result),stopStatus,lifecycle,fees,basePnl,baseLessCosts,flows};
}

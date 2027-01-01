import {NextRequest} from "next/server";
import {GmxApiSdk} from "@gmx-io/sdk/v2";
import {authorized,db,json,previewScheduleConfigured,sameOrigin,boundedBody,StoreError} from "../../strategies/store";
import {hashPattern,checkedReceipt,SEPOLIA_EMITTER} from "../../../receiptEvidence";
import {verifyAgentPerformance,POSITION_TOPICS} from "../../../agentPerformance";
import {parseTradeHistory} from "../../../tradeEvidence";
import type {LedgerRow} from "../../../agentLedger";
export const runtime="nodejs";
export const maxDuration=60;
const sdk=new GmxApiSdk({chainId:421614});
const RPC="https://sepolia-rollup.arbitrum.io/rpc";
async function rpc(method:string,params:unknown[]){
 const r=await fetch(RPC,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(6000)});
 const b=await r.json();if(!r.ok||b.error||b.id!==1||!Object.hasOwn(b,"result"))throw Error("Sepolia RPC unavailable.");return b.result;
}
const walletFor=(req:NextRequest)=>{const w=authorized(req);return w&&req.headers.get("x-infochain-wallet")?.toLowerCase()===w?w:null;};
export async function GET(req:NextRequest){
 if(!previewScheduleConfigured())return json({error:"Preview ledger unavailable."},503);
 const wallet=walletFor(req);if(!wallet)return json({error:"Owner session required."},403);
 try{
  const before=req.nextUrl.searchParams.get("before");
  if(before!==null&&(!/^[0-9]{13}$/.test(before)||!Number.isSafeInteger(Number(before))))return json({error:"Invalid ledger cursor."},400);
  const rows=await db<LedgerRow[]>("infochain_agent_ledger",{wallet:"eq."+wallet,order:"reserved_at.desc",limit:"101",...(before?{reserved_at:"lt."+before}:{})});
  return json({rows:rows.slice(0,100),truncated:rows.length>100});
 }catch{return json({error:"Preview ledger unavailable."},503);}
}
export async function POST(req:NextRequest){
 if(!previewScheduleConfigured())return json({error:"Preview ledger unavailable."},503);
 const wallet=walletFor(req);if(!wallet||!sameOrigin(req))return json({error:"Owner session required."},403);
 let body;try{body=await boundedBody(req);if(!body||Object.keys(body).length!==3||typeof body.signalKey!=="string"||! /^(BTC|ETH|LINK):(LONG|SHORT):(15m|1h|4h|1d):[0-9]{13}$/.test(body.signalKey)||typeof body.entryHash!=="string"||!hashPattern.test(body.entryHash)||!(body.exitHash===null||typeof body.exitHash==="string"&&hashPattern.test(body.exitHash)))throw Error();}catch{return json({error:"Invalid entry or close request."},400);}
 try{
  const row=(await db<LedgerRow[]>("infochain_agent_ledger",{wallet:"eq."+wallet,signal_key:"eq."+body.signalKey,limit:"1"}))[0];
  if(!row)return json({error:"Saved agent reservation unavailable."},404);
  if(row.performance)return json({row});
  if(await rpc("eth_chainId",[])!=="0x66eee")throw Error("Wrong RPC network.");
  const trades=await sdk.fetchTrades({address:wallet,limit:100}).then(r=>parseTradeHistory(r,wallet)).catch(()=>null);
  if(!trades)throw Error("GMX trade history unavailable.");
  const entryHash=body.entryHash.toLowerCase(),exitHash=body.exitHash?.toLowerCase()??null;
  const performance=await verifyAgentPerformance(wallet,row,entryHash,exitHash,trades,{
   receipt:async h=>checkedReceipt(await rpc("eth_getTransactionReceipt",[h]),h),
   block:async n=>rpc("eth_getBlockByNumber",[n,false]),
   finalized:async()=>BigInt((await rpc("eth_getBlockByNumber",["finalized",false])).number),
   logs:async(from,to)=>rpc("eth_getLogs",[{address:SEPOLIA_EMITTER,fromBlock:"0x"+from.toString(16),toBlock:"0x"+to.toString(16),topics:POSITION_TOPICS}])
  });
  const result=await db<LedgerRow[]>("infochain_agent_ledger",{wallet:"eq."+wallet,signal_key:"eq."+row.signal_key,revision:"eq."+row.revision,performance:"is.null"},{method:"PATCH",body:JSON.stringify({performance,verified_entry:entryHash,verified_exit:performance.exitFill,revision:row.revision+1})});
  if(result.length!==1)throw Error("Ledger changed; refresh.");
  return json({row:result[0]});
 }catch(e){return json({error:e instanceof StoreError?"Ledger conflict or unavailable. No PnL recorded.":e instanceof Error?e.message:"Evidence unavailable. No PnL recorded."},409);}
}

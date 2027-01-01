import {NextRequest} from "next/server";
import {GmxApiSdk} from "@gmx-io/sdk/v2";
import {authorized,boundedBody,json,previewScheduleConfigured,sameOrigin} from "../../strategies/store";
import {auditLifecycle} from "../../../lifecycleAudit";
import {checkedReceipt,hashPattern} from "../../../receiptEvidence";
import {parseTradeHistory} from "../../../tradeEvidence";
export const runtime="nodejs";
export const maxDuration=45;
const sdk=new GmxApiSdk({chainId:421614});
const RPC="https://sepolia-rollup.arbitrum.io/rpc";
async function rpc(method:string,params:unknown[]){
  const r=await fetch(RPC,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(6000)});
  const b=await r.json();if(!r.ok||b.error||b.id!==1||!Object.hasOwn(b,"result"))throw Error("Sepolia RPC unavailable.");return b.result as unknown;
}
export async function POST(req:NextRequest){
  if(!previewScheduleConfigured())return json({error:"Preview verification unavailable."},503);
  const wallet=authorized(req);if(!wallet||req.headers.get("x-infochain-wallet")?.toLowerCase()!==wallet||!sameOrigin(req))return json({error:"Owner session required."},403);
  let hashes:string[];
  try{const b=await boundedBody(req);if(!b||Object.keys(b).length!==1||!Array.isArray(b.hashes)||b.hashes.length<1||b.hashes.length>2||b.hashes.some((h:unknown)=>typeof h!=="string"||!hashPattern.test(h)))throw Error();hashes=b.hashes.map((h:string)=>h.toLowerCase());}catch{return json({error:"Enter one or two valid transaction hashes."},400);}
  try{
    if(await rpc("eth_chainId",[])!=="0x66eee")throw Error("Wrong RPC network.");
    const [trades,orders,positions,tokens]=await Promise.all([
      sdk.fetchTrades({address:wallet,limit:100}).then(r=>parseTradeHistory(r,wallet)).catch(()=>null),
      sdk.fetchOrders({address:wallet}).then(r=>Array.isArray(r)&&r.every(o=>o.account.toLowerCase()===wallet)?r:null).catch(()=>null),
      sdk.fetchPositionsInfo({address:wallet}).then(r=>Array.isArray(r)&&r.every(p=>p.account.toLowerCase()===wallet)?r:null).catch(()=>null),
      sdk.fetchTokens().catch(()=>[])
    ]);
    const collateral=tokens.find(t=>t.symbol==="USDC.SG")??null;
    const result=await auditLifecycle({wallet,hashes,trades,positions,orders,collateral,receipt:async h=>checkedReceipt(await rpc("eth_getTransactionReceipt",[h]),h)});
    return json(result);
  }catch{return json({error:"Receipt, ownership or GMX evidence unavailable. No order status inferred."},409);}
}

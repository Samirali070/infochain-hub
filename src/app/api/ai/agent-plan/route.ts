import {NextRequest} from "next/server";
import {GmxApiSdk} from "@gmx-io/sdk/v2";
import {authorized,boundedBody,db,json,previewScheduleConfigured,sameOrigin,StoreError} from "../../strategies/store";
import {parseScope,planSavedSignal} from "../../../agentPlan";
import {verifyReservationSignal,type Budget} from "../../../aiBudget";
import {verifyChainPolicy} from "../../../chainPolicyRead";
import type {SavedStrategy,SignalEvent} from "../../../savedStrategy";
export const runtime="nodejs";
export const maxDuration=45;
const sdk=new GmxApiSdk({chainId:421614});
const same=(a:string,b:string)=>a.toLowerCase()===b.toLowerCase();
export async function POST(req:NextRequest){
 if(!previewScheduleConfigured()||process.env.INFOCHAIN_AI_ENABLED!=="true")return json({error:"Preview planning unavailable."},503);
 const wallet=authorized(req);if(!wallet||req.headers.get("x-infochain-wallet")?.toLowerCase()!==wallet||!sameOrigin(req))return json({error:"Owner session required."},403);
 let raw,scope;
 try{raw=await boundedBody(req);scope=parseScope(raw,Date.now());}catch{return json({error:"Invalid draft scope."},400);}
 try{
  const [rows,budgets,events]=await Promise.all([
   db<SavedStrategy[]>("infochain_strategies",{wallet:"eq."+wallet,id:"eq."+scope.strategyId,select:"id,name,prompt,proposal,settings,history_limit,enabled,created_at,last_status,checked_at,last_checked_candle,next_check_at",limit:"1"}),
   db<Budget[]>("infochain_ai_budget",{wallet:"eq."+wallet,select:"revision,limits,day,spent_cents,last_attempt,signals",limit:"1"}),
   db<SignalEvent[]>("infochain_signal_events",{wallet:"eq."+wallet,strategy_id:"eq."+scope.strategyId,select:"id,strategy_id,candle_open,close_price,created_at",order:"candle_open.desc",limit:"1"})
  ]);
  if(!rows[0]||!budgets[0])throw Error("Save a strategy and AI limits first.");
  const plan=planSavedSignal(raw,rows[0],events[0]??null,budgets[0],Date.now());
  if(plan.status==="WAIT")return json({status:"WAIT",message:"No current monitor match. No action taken."});
  await verifyReservationSignal(plan.signal,plan.signalKey,async ({symbol,timeframe,limit})=>{
   const r=await fetch("https://arbitrum-sepolia-test.gmxapi.ai/v1/prices/ohlcv?"+new URLSearchParams({symbol,timeframe,limit:String(limit)}),{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(6000)});
   if(!r.ok)throw Error("Server candles unavailable.");return r.json();
  });
  const i=plan.entry.intent;
  await verifyChainPolicy(wallet,i.collateral_usdc,i.leverage);
  const [markets,positions,orders]=await Promise.all([sdk.fetchMarkets(),sdk.fetchPositionsInfo({address:wallet}),sdk.fetchOrders({address:wallet})]);
  const matching=markets.filter(m=>m.symbol.startsWith(i.pair.split("-")[0]+"/USD")&&m.symbol.includes("USDC.SG"));
  if(matching.length!==1||!Array.isArray(positions)||!Array.isArray(orders)||positions.some(p=>!same(p.account,wallet))||orders.some(o=>!same(o.account,wallet)))throw Error("Market or wallet state unavailable.");
  const m=matching[0],isLong=i.side==="LONG";
  if(positions.some(p=>same(p.marketAddress,m.marketTokenAddress)&&p.isLong===isLong&&p.sizeInUsd>BigInt(0))||orders.some(o=>same(o.marketAddress,m.marketTokenAddress)&&o.isLong===isLong))throw Error("Matching position or pending order exists.");
  const [freshRows,freshBudgets]=await Promise.all([
   db<SavedStrategy[]>("infochain_strategies",{wallet:"eq."+wallet,id:"eq."+scope.strategyId,select:"id,name,prompt,proposal,settings,history_limit,enabled,created_at,last_status,checked_at,last_checked_candle,next_check_at",limit:"1"}),
   db<Budget[]>("infochain_ai_budget",{wallet:"eq."+wallet,select:"revision,limits,day,spent_cents,last_attempt,signals",limit:"1"})
  ]);
  if(!freshRows[0]||!freshBudgets[0]||freshBudgets[0].revision!==budgets[0].revision||JSON.stringify(freshRows[0])!==JSON.stringify(rows[0]))throw Error("Strategy or limits changed. Recheck.");
  const final=planSavedSignal(raw,freshRows[0],events[0],freshBudgets[0],Date.now());
  if(final.status!=="CANDIDATE"||final.signalKey!==plan.signalKey)throw Error("Signal expired. Recheck.");
  return json({status:"CANDIDATE",message:"Scope, current signal, saved budget, policy and duplicate checks passed. Live quote and wallet review still required.",intent:i,slippage:plan.entry.slippage,remaining:plan.remaining,checkedAt:Date.now(),expiresAt:scope.expiresAt});
 }catch(e){return e instanceof StoreError?json({error:"Preview storage unavailable."},503):json({error:e instanceof Error?e.message:"Plan blocked."},409);}
}

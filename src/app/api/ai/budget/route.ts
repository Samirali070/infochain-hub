import {NextRequest} from "next/server";
import {authorized,db,json,previewScheduleConfigured,sameOrigin,boundedBody,StoreError} from "../../strategies/store";
import {parseLimits,parseBudgetAction,checkBudgetAction,reportAttemptHash,type Budget} from "../../../aiBudget";
import {GmxApiSdk} from "@gmx-io/sdk/v2";
import {verifySavedAttribution,type LedgerRow} from "../../../agentLedger";
import type {SavedStrategy} from "../../../savedStrategy";
import {verifyChainPolicy} from "../../../chainPolicyRead";
export const runtime="nodejs";
const walletFor=(req:NextRequest)=>{const w=authorized(req);return w&&req.headers.get("x-infochain-wallet")?.toLowerCase()===w?w:null;};
const load=async(wallet:string)=>(await db<Budget[]>("infochain_ai_budget",{wallet:"eq."+wallet,limit:"1",select:"revision,limits,day,spent_cents,last_attempt,signals"}))[0]??null;
const unavailable=()=>json({error:"Preview AI budget unavailable."},503);
export async function GET(req:NextRequest){
  if(!previewScheduleConfigured())return unavailable();
  const wallet=walletFor(req);if(!wallet)return json({error:"Owner login required."},401);
  try{return json({budget:await load(wallet)});}catch{return unavailable();}
}
export async function PUT(req:NextRequest){
  if(!previewScheduleConfigured())return unavailable();
  const wallet=walletFor(req);if(!wallet||!sameOrigin(req))return json({error:"Unauthorized."},403);
  let limits,revision;
  try{const b=await boundedBody(req);if(!b||Object.keys(b).length!==2||!(b.revision===null||Number.isSafeInteger(b.revision)&&b.revision>=0))throw Error();limits=parseLimits(b.limits);revision=b.revision;}catch{return json({error:"Invalid saved limits."},400);}
  try{
    const existing=await load(wallet);
    if((existing?.revision??null)!==revision)return json({error:"Limits or reservations changed. Refresh first."},409);
    if(!existing)await db("infochain_ai_budget",{},{method:"POST",body:JSON.stringify({wallet,limits})});
    else if(!(await db<Budget[]>("infochain_ai_budget",{wallet:"eq."+wallet,revision:"eq."+revision},{method:"PATCH",body:JSON.stringify({limits,revision:revision+1})})).length)return json({error:"Limits changed. Refresh first."},409);
    return json({budget:await load(wallet)});
  }catch(e){return e instanceof StoreError&&e.status===409?json({error:"Limits changed. Refresh first."},409):unavailable();}
}
export async function POST(req:NextRequest){
  if(!previewScheduleConfigured()||process.env.INFOCHAIN_AI_ENABLED!=="true")return unavailable();
  const wallet=walletFor(req);if(!wallet||!sameOrigin(req))return json({error:"Unauthorized."},403);
  let action;try{action=parseBudgetAction(await boundedBody(req));}catch{return json({error:"Invalid reservation."},400);}
  const executionEnabled=process.env.INFOCHAIN_AI_EXECUTION_ENABLED==="true";
  if(action.mode==="reserve"&&!executionEnabled)return unavailable();
  try{
    const b=await load(wallet);if(!b)return json({error:"Save AI limits first."},409);
    try{
      let attribution:ReturnType<typeof verifySavedAttribution>|null=null;
      let target:Pick<LedgerRow,"market"|"collateral"|"collateral_decimals"|"index_decimals">|null=null;
      if(action.strategyId){
        const row=(await db<SavedStrategy[]>("infochain_strategies",{wallet:"eq."+wallet,id:"eq."+action.strategyId,limit:"1",select:"*"}))[0];
        if(!row)throw Error("Saved strategy not found.");
        attribution=verifySavedAttribution(row,action.signal,action.intent,action.slippage,b.limits.maxSlippage);
        if(action.mode==="reserve"){
          const sdk=new GmxApiSdk({chainId:421614});
          const [markets,tokens]=await Promise.all([sdk.fetchMarkets(),sdk.fetchTokens()]);
          const matching=markets.filter(m=>m.symbol.startsWith(attribution!.intent.pair.split("-")[0]+"/USD")&&m.symbol.includes("USDC.SG"));
          const usdc=tokens.filter(t=>t.symbol==="USDC.SG");
          const index=tokens.find(t=>matching.length===1&&t.address.toLowerCase()===matching[0].indexTokenAddress.toLowerCase());
          if(matching.length!==1||usdc.length!==1||usdc[0].address.toLowerCase()!=="0x3253a335e7bffb4790aa4c25c4250d206e9b9773"||usdc[0].decimals!==6||!index)throw Error("Unique Sepolia market and collateral unavailable.");
          target={market:matching[0].marketTokenAddress.toLowerCase(),collateral:usdc[0].address.toLowerCase(),collateral_decimals:usdc[0].decimals,index_decimals:index.decimals};
        }
      }
      const result=await checkBudgetAction(b,action,executionEnabled,async ({symbol,timeframe,limit})=>{
        try{
          const r=await fetch("https://arbitrum-sepolia-test.gmxapi.ai/v1/prices/ohlcv?"+new URLSearchParams({symbol,timeframe,limit:String(limit)}),{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(6000)});
          if(!r.ok)throw Error();
          return await r.json();
        }catch{throw Error("Server candle data unavailable. No reservation made.");}
      },async patch=>{
        const rows=await db<Budget[]>("infochain_ai_budget",{wallet:"eq."+wallet,revision:"eq."+b.revision},{method:"PATCH",body:JSON.stringify(patch)});
        if(!rows.length)return false;
        // A failed ledger insert leaves the conservative reservation charged, but prevents submission.
        if(attribution&&target){
          const a=patch.signals.at(-1)!;
          await db("infochain_agent_ledger",{},{method:"POST",body:JSON.stringify({wallet,signal_key:a.key,strategy_id:attribution.id,strategy_name:attribution.name,reserved_at:a.at,intent:attribution.intent,...target})});
        }
        return true;
      },Date.now,intent=>verifyChainPolicy(wallet,intent.collateral_usdc,intent.leverage));
      return json(result);
    }catch(e){if(e instanceof StoreError)return unavailable();return json({error:e instanceof Error?e.message:"Reservation blocked."},409);}
  }catch{return unavailable();}
}


export async function PATCH(req:NextRequest){
  if(!previewScheduleConfigured())return unavailable();
  const wallet=walletFor(req);if(!wallet||!sameOrigin(req))return json({error:"Unauthorized."},403);
  let body:unknown;try{body=await boundedBody(req);}catch{return json({error:"Invalid transaction report."},400);}
  try{
    const b=await load(wallet);if(!b)return json({error:"Reservation unavailable."},409);
    let patch;try{patch=reportAttemptHash(b,body);}catch{return json({error:"Invalid or conflicting reserved transaction report."},409);}
    if(patch&&!(await db<Budget[]>("infochain_ai_budget",{wallet:"eq."+wallet,revision:"eq."+b.revision},{method:"PATCH",body:JSON.stringify(patch)})).length)return json({error:"Reservation changed. Refresh history."},409);
    const report=body as {signalKey:string;hash:string};
    const ledger=(await db<LedgerRow[]>("infochain_agent_ledger",{wallet:"eq."+wallet,signal_key:"eq."+report.signalKey,limit:"1"}))[0];
    if(ledger&&!ledger.reported_hashes.includes(report.hash.toLowerCase())){
      const hashes=(patch?.signals??b.signals).find(a=>a.key===report.signalKey)?.hashes??[];
      if(ledger.performance||!hashes.includes(report.hash.toLowerCase())||!(await db<LedgerRow[]>("infochain_agent_ledger",{wallet:"eq."+wallet,signal_key:"eq."+report.signalKey,revision:"eq."+ledger.revision,performance:"is.null"},{method:"PATCH",body:JSON.stringify({reported_hashes:hashes,revision:ledger.revision+1})})).length)return json({error:"Ledger changed; refresh transaction history."},409);
    }
    return json({ok:true});
  }catch{return unavailable();}
}

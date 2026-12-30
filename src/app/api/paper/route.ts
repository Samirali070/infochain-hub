import {NextRequest} from "next/server";
import {authorized,db,json,previewScheduleConfigured,sameOrigin,boundedBody,StoreError} from "../strategies/store";
import {initialPaperState,MAX_PAPER_RUNS,stopPaper,type PaperRun} from "../../paperEngine";
import {validateBacktestSettings,type BacktestSettings} from "../../backtest";
import {parseStrategyProposal} from "../../strategyEngine";
import type {SavedStrategy} from "../../savedStrategy";
export const runtime="nodejs";
const available=()=>previewScheduleConfigured();
const error=()=>json({error:"Paper storage unavailable. Preview schema/worker may not be activated."},503);
const walletFor=(req:NextRequest)=>{const wallet=authorized(req);return wallet&&req.headers.get("x-infochain-wallet")?.toLowerCase()===wallet?wallet:null;};
const validId=(id:unknown):id is string=>typeof id==="string"&&/^[a-f0-9-]{36}$/i.test(id);
export async function GET(req:NextRequest){
  if(!available())return json({configured:false});
  const wallet=walletFor(req);if(!wallet)return json({error:"Owner wallet login required in AI Studio."},401);
  try{
    const [runs,strategies]=await Promise.all([
      db<PaperRun[]>("infochain_paper_runs",{wallet:"eq."+wallet,order:"created_at.desc",limit:String(MAX_PAPER_RUNS)}),
      db<SavedStrategy[]>("infochain_strategies",{wallet:"eq."+wallet,select:"id,name,proposal,history_limit",order:"created_at.desc",limit:"8"})
    ]);
    return json({configured:true,runs,strategies});
  }catch{return error();}
}
export async function POST(req:NextRequest){
  if(!available())return error();
  const wallet=walletFor(req);if(!wallet||!sameOrigin(req))return json({error:"Unauthorized."},403);
  let body:Record<string,unknown>;
  try{body=await boundedBody(req);if(!body||Object.keys(body).length!==2||!validId(body.strategyId)||!body.settings||typeof body.settings!=="object")throw new Error();}catch{return json({error:"Invalid paper run."},400);}
  try{
    const sources=await db<SavedStrategy[]>("infochain_strategies",{wallet:"eq."+wallet,id:"eq."+body.strategyId,limit:"1"});
    const source=sources[0];if(!source)return json({error:"Saved strategy not found."},404);
    let strategy,settings;
    try{
      strategy=parseStrategyProposal(source.proposal).strategy;
      if(!strategy||![250,500,1000].includes(source.history_limit))throw new Error();
      const raw=body.settings as BacktestSettings;
      settings=validateBacktestSettings({balance:raw.balance,collateral:raw.collateral,leverage:raw.leverage,stopPct:raw.stopPct,targetPct:raw.targetPct,maxBars:raw.maxBars,feeBps:raw.feeBps,slippageBps:raw.slippageBps,breakEvenAfterPct:raw.breakEvenAfterPct,trailPct:raw.trailPct,entryMode:raw.entryMode,entryCount:raw.entryCount,entryIntervalBars:raw.entryIntervalBars,gridStepPct:raw.gridStepPct,partialTargetPct:raw.partialTargetPct,partialClosePct:raw.partialClosePct},strategy.direction);
    }catch{return json({error:"Invalid saved rules or simulation settings."},400);}
    const existing=await db<{slot:number}[]>("infochain_paper_runs",{wallet:"eq."+wallet,select:"slot",limit:String(MAX_PAPER_RUNS)});
    const slot=[1,2,3,4].find(n=>!existing.some(r=>r.slot===n));if(!slot)return json({error:"Four-run limit. Delete a stopped run first."},409);
    await db("infochain_paper_runs",{},{method:"POST",body:JSON.stringify({wallet,slot,name:source.name,strategy,settings,history_limit:source.history_limit,state:initialPaperState(settings)})});
    return json({ok:true},201);
  }catch(e){if(e instanceof StoreError&&e.status===409)return json({error:"Run changed concurrently. Refresh and retry."},409);return error();}
}
export async function PATCH(req:NextRequest){
  if(!available())return error();
  const wallet=walletFor(req);if(!wallet||!sameOrigin(req))return json({error:"Unauthorized."},403);
  let id:unknown;try{const b=await boundedBody(req);if(!b||Object.keys(b).length!==1||!validId(b.id))throw new Error();id=b.id;}catch{return json({error:"Invalid run."},400);}
  try{
    const [row]=await db<PaperRun[]>("infochain_paper_runs",{wallet:"eq."+wallet,id:"eq."+id,limit:"1"});
    if(!row||row.status!=="RUNNING")return json({error:"Run not running."},409);
    const updated=await db<PaperRun[]>("infochain_paper_runs",{wallet:"eq."+wallet,id:"eq."+id,revision:"eq."+row.revision,status:"eq.RUNNING"},{method:"PATCH",body:JSON.stringify({...stopPaper(row),revision:row.revision+1})});
    return updated.length?json({ok:true}):json({error:"Run changed concurrently. Refresh and retry."},409);
  }catch{return error();}
}
export async function DELETE(req:NextRequest){
  if(!available())return error();
  const wallet=walletFor(req);if(!wallet||!sameOrigin(req))return json({error:"Unauthorized."},403);
  let id:unknown;try{const b=await boundedBody(req);if(!b||Object.keys(b).length!==1||!validId(b.id))throw new Error();id=b.id;}catch{return json({error:"Invalid run."},400);}
  try{
    const rows=await db<PaperRun[]>("infochain_paper_runs",{wallet:"eq."+wallet,id:"eq."+id,status:"eq.STOPPED"},{method:"DELETE"});
    return rows.length?json({ok:true}):json({error:"Stop the run before deleting."},409);
  }catch{return error();}
}

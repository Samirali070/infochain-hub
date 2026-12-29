import { NextRequest } from "next/server";
import { parseSavedDraft, type SavedStrategy, type SignalEvent } from "../../savedStrategy";
import { parseStrategyProposal } from "../../strategyEngine";
import { authorized,boundedBody,configured,db,json,monitorEnabled,previewScheduleConfigured,sameOrigin,StoreError } from "./store";
export const runtime="nodejs";
const unavailable=()=>json({error:"Preview strategy storage is not configured."},503);
const unauthorized=()=>json({error:"Owner wallet login required."},401);
const failure=()=>json({error:"Strategy database unavailable. Verify preview schema and access."},502);
export async function GET(req:NextRequest){
  if(!configured())return json({configured:false,monitorEnabled:false});
  const wallet=authorized(req);if(!wallet)return unauthorized();
  try{
    const [strategies,events]=await Promise.all([
      db<SavedStrategy[]>("infochain_strategies",{wallet:"eq."+wallet,select:"id,name,prompt,proposal,settings,history_limit,enabled,created_at,last_status,checked_at,last_checked_candle,next_check_at",order:"created_at.desc",limit:"8"}),
      db<SignalEvent[]>("infochain_signal_events",{wallet:"eq."+wallet,select:"id,strategy_id,candle_open,close_price,created_at",order:"created_at.desc",limit:"50"})
    ]);
    return json({configured:true,monitorEnabled:monitorEnabled(),backgroundScheduled:previewScheduleConfigured(),strategies,events});
  }catch{return failure();}
}
export async function POST(req:NextRequest){
  if(!configured())return unavailable();
  const wallet=authorized(req);if(!wallet)return unauthorized();
  if(!sameOrigin(req))return json({error:"Invalid origin."},403);
  let draft;
  try{draft=parseSavedDraft(await boundedBody(req),parseStrategyProposal);}catch{return json({error:"Invalid compiled strategy or draft settings."},400);}
  try{
    const rows=await db<{slot:number}[]>("infochain_strategies",{wallet:"eq."+wallet,select:"slot",limit:"8"});
    const slot=[1,2,3,4,5,6,7,8].find(n=>!rows.some(r=>r.slot===n));
    if(!slot)return json({error:"Eight-strategy preview limit reached."},409);
    await db("infochain_strategies",{}, {method:"POST",body:JSON.stringify({...draft,wallet,slot})});
    return json({ok:true},201);
  }catch(e){if(e instanceof StoreError&&e.status===409)return json({error:"Concurrent save. Refresh before retrying."},409);return failure();}
}
export async function PATCH(req:NextRequest){
  if(!configured())return unavailable();
  const wallet=authorized(req);if(!wallet)return unauthorized();
  if(!sameOrigin(req))return json({error:"Invalid origin."},403);
  let body;
  try{body=await boundedBody(req);}catch{return json({error:"Invalid request."},400);}
  if(!body||Object.keys(body).length!==2||typeof body.id!=="string"||!/^[a-f0-9-]{36}$/.test(body.id)||typeof body.enabled!=="boolean")return json({error:"Invalid strategy action."},400);
  if(body.enabled&&!monitorEnabled())return json({error:"Monitor endpoint is not enabled."},503);
  try{
    const rows=await db<unknown[]>("infochain_strategies",{wallet:"eq."+wallet,id:"eq."+body.id,enabled:"eq."+!body.enabled},{method:"PATCH",body:JSON.stringify({enabled:body.enabled,next_check_at:new Date().toISOString()})});
    return rows.length?json({ok:true}):json({error:"Strategy status changed. Refresh."},409);
  }catch{return failure();}
}
export async function DELETE(req:NextRequest){
  if(!configured())return unavailable();
  const wallet=authorized(req);if(!wallet)return unauthorized();
  if(!sameOrigin(req))return json({error:"Invalid origin."},403);
  let body;
  try{body=await boundedBody(req);}catch{return json({error:"Invalid request."},400);}
  if(!body||Object.keys(body).length!==1||typeof body.id!=="string"||!/^[a-f0-9-]{36}$/.test(body.id))return json({error:"Invalid strategy action."},400);
  try{
    const rows=await db<unknown[]>("infochain_strategies",{wallet:"eq."+wallet,id:"eq."+body.id,enabled:"eq.false"},{method:"DELETE"});
    return rows.length?json({ok:true}):json({error:"Pause the strategy before deleting."},409);
  }catch{return failure();}
}

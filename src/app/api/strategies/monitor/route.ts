import { NextRequest } from "next/server";
import { GmxApiSdk } from "@gmx-io/sdk/v2";
import { assessStrategy,closedCandles,frameMs,parseStrategyProposal } from "../../../strategyEngine";
import { monitorDecision,parseSavedDraft,type SavedStrategy } from "../../../savedStrategy";
import { authorized,db,json,monitorEnabled,owner,sameOrigin,schedulerAuthorized } from "../store";
export const runtime="nodejs";
export const maxDuration=60;
type Due=SavedStrategy & {next_check_at:string};
const sdk=new GmxApiSdk({chainId:421614});
const iso=(n:number)=>new Date(n).toISOString();
export async function POST(req:NextRequest){
  if(!monitorEnabled())return json({error:"Preview monitor not configured."},503);
  if(!schedulerAuthorized(req)&&!(authorized(req)&&sameOrigin(req)))return json({error:"Unauthorized."},401);
  const wallet=owner()!;
  try{
    const due=await db<Due[]>("infochain_strategies",{wallet:"eq."+wallet,enabled:"eq.true",next_check_at:"lte."+iso(Date.now()),order:"next_check_at.asc",limit:"8"});
    const outcomes=await Promise.all(due.map(async row=>{
      try{
        const now=Date.now(),claim=iso(now+5*60000);
        const claimed=await db<Due[]>("infochain_strategies",{wallet:"eq."+wallet,id:"eq."+row.id,enabled:"eq.true",next_check_at:"lte."+iso(now)},{method:"PATCH",body:JSON.stringify({next_check_at:claim})});
        if(!claimed.length)return "SKIP";
        const r=claimed[0];
        let status:"MATCH"|"WAIT"|"UNAVAILABLE"="UNAVAILABLE",candle:number|null=null,close:number|null=null,next=Date.now()+5*60000;
        try{
          const draft=parseSavedDraft({name:r.name,prompt:r.prompt,proposal:r.proposal,settings:r.settings,history_limit:r.history_limit},parseStrategyProposal);
          const s=draft.proposal.strategy!;
          const raw=await sdk.fetchOhlcv({symbol:s.market,timeframe:s.timeframe,limit:draft.history_limit});
          const latest=assessStrategy(s,closedCandles(raw,s.timeframe)).latest;
          const d=monitorDecision(latest,frameMs[s.timeframe],Date.now(),r.last_checked_candle);
          next=d.next;
          if(d.status==="ALREADY_CHECKED"){
            status=r.last_status==="MATCH"||r.last_status==="WAIT"?r.last_status:"WAIT";
            // Do not reinsert a previously checked signal.
            candle=null;close=null;
          }else{status=d.status;candle=d.candle;close=d.close;}
        }catch{/* Retry later; no event for unavailable data. */}
        const saved=await db<boolean>("rpc/infochain_finish_scan",{}, {method:"POST",body:JSON.stringify({p_wallet:wallet,p_id:r.id,p_claim:claim,p_next:iso(next),p_candle:candle,p_status:status,p_close:close})});
        return saved?status:"SKIP";
      }catch{return "ERROR";}
    }));
    return json({checked:outcomes.filter(x=>x==="WAIT"||x==="MATCH").length,unavailable:outcomes.filter(x=>x==="UNAVAILABLE").length,errors:outcomes.filter(x=>x==="ERROR").length,skipped:outcomes.filter(x=>x==="SKIP").length});
  }catch{return json({error:"Monitor database unavailable."},502);}
}

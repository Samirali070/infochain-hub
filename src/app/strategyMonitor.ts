/** Shared read-only worker; no wallet, model, or execution dependencies. */
import { assessStrategy,closedCandles,fetchStrategyCandles,higherCandles,frameMs,parseStrategyProposal,type Strategy } from "./strategyEngine.ts";
import { monitorDecision,parseSavedDraft,priorMonitorStatus,summarizeMonitor,type SavedStrategy,type ScanOutcome } from "./savedStrategy.ts";
export type MonitorDb=<T>(table:"infochain_strategies"|"rpc/infochain_finish_scan",query:Record<string,string>,init?:RequestInit)=>Promise<T>;
type Due=SavedStrategy;
const iso=(n:number)=>new Date(n).toISOString();
export async function scanDueStrategies(wallet:string,db:MonitorDb,fetchCandles:(p:{symbol:Strategy["market"];timeframe:Strategy["timeframe"];limit:number})=>Promise<unknown>,nowMs=Date.now){
    if(!/^0x[0-9a-f]{40}$/.test(wallet))throw new Error("Invalid monitor owner.");
    const due=await db<Due[]>("infochain_strategies",{wallet:"eq."+wallet,enabled:"eq.true",next_check_at:"lte."+iso(nowMs()),order:"next_check_at.asc",limit:"8"});
    const outcomes=await Promise.all(due.map(async (row):Promise<ScanOutcome>=>{
      try{
        const now=nowMs(),claim=iso(now+5*60000);
        const claimed=await db<Due[]>("infochain_strategies",{wallet:"eq."+wallet,id:"eq."+row.id,enabled:"eq.true",next_check_at:"lte."+iso(now)},{method:"PATCH",body:JSON.stringify({next_check_at:claim})});
        if(!claimed.length)return "SKIP";
        const r=claimed[0];
        let alreadyChecked=false;
        let status:"MATCH"|"WAIT"|"UNAVAILABLE"="UNAVAILABLE",candle:number|null=null,close:number|null=null,next=nowMs()+5*60000;
        try{
          const draft=parseSavedDraft({name:r.name,prompt:r.prompt,proposal:r.proposal,settings:r.settings,history_limit:r.history_limit},parseStrategyProposal);
          const s=draft.proposal.strategy!;
          const raw=await fetchStrategyCandles(s,s.market,draft.history_limit,fetchCandles);
          const now=nowMs();
          const latest=assessStrategy(s,closedCandles(raw[s.timeframe],s.timeframe,now),higherCandles(s,raw,now)).latest;
          const d=monitorDecision(latest,frameMs[s.timeframe],nowMs(),r.last_checked_candle);
          next=d.next;
          if(d.status==="ALREADY_CHECKED"){
            alreadyChecked=true;
            status=priorMonitorStatus(r.last_status);
            // Do not reinsert a previously checked signal.
            candle=null;close=null;
          }else{status=d.status;candle=d.candle;close=d.close;}
        }catch{/* Retry later; no event for unavailable data. */}
        const saved=await db<boolean>("rpc/infochain_finish_scan",{}, {method:"POST",body:JSON.stringify({p_wallet:wallet,p_id:r.id,p_claim:claim,p_next:iso(next),p_candle:candle,p_status:status,p_close:close})});
        return saved?(alreadyChecked?"ALREADY_CHECKED":status):"SKIP";
      }catch{return "ERROR";}
    }));
    return summarizeMonitor(outcomes);
}

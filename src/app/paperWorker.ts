import {advancePaper,type PaperRun} from "./paperEngine.ts";
import {frameMs,fetchStrategyCandles,higherCandles,parseStrategyProposal,type Strategy} from "./strategyEngine.ts";
import type {ScanLimit} from "./marketScanner.ts";
export type PaperDb=<T>(table:"infochain_paper_runs",query:Record<string,string>,init?:RequestInit)=>Promise<T>;
const iso=(n:number)=>new Date(n).toISOString();
/** Conditional revision update commits the entire virtual ledger atomically.
 * A concurrent STOP or worker cannot overwrite another committed state. */
export async function scanPaperRuns(wallet:string,db:PaperDb,fetchCandles:(p:{symbol:Strategy["market"];timeframe:Strategy["timeframe"];limit:ScanLimit})=>Promise<unknown>,clock=Date.now){
  if(!/^0x[0-9a-f]{40}$/.test(wallet))throw new Error("Invalid monitor owner.");
  const rows=await db<PaperRun[]>("infochain_paper_runs",{wallet:"eq."+wallet,status:"in.(RUNNING,DRAINING)",next_check_at:"lte."+iso(clock()),limit:"4"});
  const results=await Promise.all(rows.map(async row=>{
    try{
      let patch:Partial<PaperRun>;
      try{
        const strategy=parseStrategyProposal({strategy:row.strategy,reason:"Paper worker"}).strategy!;
        const raw=await fetchStrategyCandles(strategy,strategy.market,row.history_limit,fetchCandles);
        const now=clock(),next=advancePaper(row,raw[strategy.timeframe],now,higherCandles(strategy,raw,now)),step=frameMs[strategy.timeframe];
        patch={...next,data_status:"OK",checked_at:iso(now),next_check_at:iso((Math.floor(now/step)+1)*step+60000)};
      }catch{patch={data_status:"UNAVAILABLE",checked_at:iso(clock()),next_check_at:iso(clock()+300000)};}
      const updated=await db<PaperRun[]>("infochain_paper_runs",{wallet:"eq."+wallet,id:"eq."+row.id,revision:"eq."+row.revision,status:"eq."+row.status},{method:"PATCH",body:JSON.stringify({...patch,revision:row.revision+1})});
      return updated.length?(patch.data_status==="OK"?"checked":"unavailable"):"skipped";
    }catch{return "errors";}
  }));
  return {due:rows.length,checked:results.filter(x=>x==="checked").length,unavailable:results.filter(x=>x==="unavailable").length,skipped:results.filter(x=>x==="skipped").length,errors:results.filter(x=>x==="errors").length};
}

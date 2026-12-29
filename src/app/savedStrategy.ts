import type { StrategyProposal } from "./strategyEngine.ts";
import type { ScanLimit } from "./marketScanner.ts";

export type DraftSettings={amount:string;leverage:string;stopLoss:string;slippage:string;noStop:boolean};
export type SavedStrategy={id:string;name:string;prompt:string;proposal:StrategyProposal;settings:DraftSettings;history_limit:ScanLimit;enabled:boolean;created_at:string;last_status:"NOT_CHECKED"|"MATCH"|"WAIT"|"UNAVAILABLE";checked_at:string|null;last_checked_candle:number|null;next_check_at:string};
export type SignalEvent={id:string;strategy_id:string;candle_open:number;close_price:number;created_at:string};
export type StrategyDraft=Pick<SavedStrategy,"name"|"prompt"|"proposal"|"settings"|"history_limit">;
export function parseSavedDraft(raw:unknown,parseProposal:(x:unknown)=>StrategyProposal):StrategyDraft{
  if(!raw||typeof raw!=="object"||Array.isArray(raw))throw new Error("Invalid strategy.");
  const r=raw as Record<string,unknown>;
  if(Object.keys(r).length!==5||typeof r.name!=="string"||!r.name.trim()||r.name.length>80||typeof r.prompt!=="string"||!r.prompt.trim()||r.prompt.length>2000||![250,500,1000].includes(r.history_limit as number))throw new Error("Invalid strategy name, prompt or history depth.");
  const proposal=parseProposal(r.proposal);
  if(!proposal.strategy)throw new Error("Compile valid rules before saving.");
  const s=r.settings as Record<string,unknown>|null;
  if(!s||typeof s!=="object"||Object.keys(s).length!==5||typeof s.noStop!=="boolean")throw new Error("Invalid draft settings.");
  const settings={noStop:s.noStop,amount:"",leverage:"",stopLoss:"",slippage:""};
  for(const key of ["amount","leverage","stopLoss","slippage"] as const){
    const value=s[key];
    if(typeof value!=="string"||value.length>32||(value!==""&&(!/^\d+(\.\d+)?$/.test(value)||!Number.isFinite(Number(value))||Number(value)<0)))throw new Error("Invalid draft input.");
    settings[key]=value;
  }
  return {name:r.name.trim(),prompt:r.prompt,proposal,settings,history_limit:r.history_limit as ScanLimit};
}
export function monitorDecision(latest:{timestamp:number;close:number;matched:boolean},interval:number,now:number,last:number|null){
  const current=Math.floor(now/interval)*interval-interval;
  if(!Number.isFinite(interval)||interval<=0||latest.timestamp!==current||!Number.isFinite(latest.close)||latest.close<=0)throw new Error("Current completed candle unavailable.");
  if(last!==null&&latest.timestamp<=last)return {status:"ALREADY_CHECKED",candle:null,close:null,next:current+2*interval+60000} as const;
  return {status:latest.matched?"MATCH":"WAIT",candle:latest.timestamp,close:latest.close,next:current+2*interval+60000} as const;
}

// An already checkpointed candle must not be reported as a new decision.
export function priorMonitorStatus(status:SavedStrategy["last_status"]):"MATCH"|"WAIT"|"UNAVAILABLE"{
  return status==="MATCH"||status==="WAIT"?status:"UNAVAILABLE";
}
export type ScanOutcome="MATCH"|"WAIT"|"UNAVAILABLE"|"ALREADY_CHECKED"|"SKIP"|"ERROR";
export function summarizeMonitor(outcomes:ScanOutcome[]){
  return {due:outcomes.length,checked:outcomes.filter(x=>x==="WAIT"||x==="MATCH").length,alreadyChecked:outcomes.filter(x=>x==="ALREADY_CHECKED").length,unavailable:outcomes.filter(x=>x==="UNAVAILABLE").length,errors:outcomes.filter(x=>x==="ERROR").length,skipped:outcomes.filter(x=>x==="SKIP").length};
}

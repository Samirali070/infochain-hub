"use client";
import AgentPlanPanel from "./AgentPlanPanel";
import {useCallback,useEffect,useRef,useState} from "react";
import type {SavedStrategy,SignalEvent,StrategyDraft} from "./savedStrategy";
const btn="border border-zinc-700 px-3 py-2 text-[10px] font-bold tracking-wider hover:border-cyan-500 disabled:opacity-40 disabled:cursor-not-allowed";
type Snapshot={configured:boolean;monitorEnabled:boolean;backgroundScheduled?:boolean;strategies?:SavedStrategy[];events?:SignalEvent[]};
export default function SavedStrategies({address,enabled,busy,draft,onLoad,onReview}:{address:string;enabled:boolean;busy:boolean;draft:Omit<StrategyDraft,"name">|null;onLoad:(row:SavedStrategy)=>void;onReview:(row:SavedStrategy)=>void}){
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
  const [name,setName]=useState("");
  const [error,setError]=useState("");
  const [working,setWorking]=useState(false);
  const [message,setMessage]=useState("");
  const lock=useRef(false);
  const requestId=useRef(0);
  const refresh=useCallback(async()=>{
    const id=++requestId.current;
    try{
      const r=await fetch("/api/strategies",{cache:"no-store",signal:AbortSignal.timeout(12000)});
      const b=await r.json();
      if(id!==requestId.current)return;
      if(!r.ok)throw new Error(b.error||"Storage unavailable.");
      setSnapshot(b);setError("");
    }catch(e){if(id===requestId.current){setSnapshot(null);setError(e instanceof Error?e.message:"Storage unavailable.");}}
  },[]);
  useEffect(()=>{
    if(!enabled){requestId.current++;setSnapshot(null);return;}
    void refresh();
    const timer=setInterval(()=>{if(!lock.current)void refresh();},60000);
    return ()=>{clearInterval(timer);requestId.current++;};
  },[enabled,refresh]);
  async function act(path:string,method:string,body?:unknown){
    if(lock.current||!enabled||busy)return;
    lock.current=true;setWorking(true);setError("");setMessage("");
    try{
      const r=await fetch(path,{method,headers:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(65000)});
      const b=await r.json();
      if(!r.ok)throw new Error(b.error||"Strategy action failed.");
      setMessage(path.endsWith("/monitor")?(b.due===0?"No strategies due yet. Check the next eligible time below.":`Checked ${b.checked} · already checked ${b.alreadyChecked} · unavailable ${b.unavailable} · errors ${b.errors} · skipped ${b.skipped}`):"Saved changes.");
      await refresh();
    }catch(e){setError(e instanceof Error?e.message:"Strategy action failed.");}
    finally{lock.current=false;setWorking(false);}
  }
  if(!enabled)return null;
  const rows=snapshot?.strategies??[],events=snapshot?.events??[];
  const disabled=busy||working;
  return <section className="border-t border-zinc-800 pt-3 space-y-3">
    <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-bold text-white">Saved strategies</h2><button className={btn} disabled={disabled} onClick={refresh}>REFRESH</button></div>
    {!snapshot?.configured?<p className="text-[11px] text-amber-300">{snapshot?"Preview storage not configured. Saved strategies and monitoring are disabled.":"Storage status pending or unavailable."}</p>:<>
      <div className="flex gap-2">
        <input aria-label="Strategy name" className="min-w-0 flex-1 border border-zinc-700 bg-[#07090c] px-2 py-2 text-xs" placeholder="Strategy name" maxLength={80} value={name} onChange={e=>setName(e.target.value)} disabled={disabled}/>
        <button className={btn+" border-cyan-700 text-cyan-200"} disabled={disabled||!draft||!name.trim()||rows.length>=8} onClick={()=>draft&&act("/api/strategies","POST",{...draft,name})}>SAVE NEW</button>
      </div>
      <p className="text-[10px] text-zinc-400">{rows.length}/8 saved · New strategies are paused. Loading a strategy restores draft settings, never approval.</p>
      {rows.map(row=><div key={row.id} className="border border-zinc-800 p-2 space-y-2">
        <div className="flex justify-between gap-2"><span className="text-xs font-bold break-all">{row.name}</span><span className={row.enabled?"text-[10px] text-emerald-300":"text-[10px] text-zinc-400"}>{row.enabled?"MONITOR ENABLED":"PAUSED"}</span></div>
        <p className="text-[10px] text-zinc-400">{row.proposal.strategy?.market} · {row.proposal.strategy?.timeframe} · {row.proposal.strategy?.direction} · {row.last_status.replaceAll("_"," ")}</p>
        <p className="text-[10px] text-zinc-500">{row.checked_at?"Last checked "+new Date(row.checked_at).toLocaleString():"Not checked yet"}</p>
        {row.enabled&&<p className="text-[10px] text-zinc-500">Next eligible check {new Date(row.next_check_at).toLocaleString()}</p>}
        <div className="flex flex-wrap gap-1"><button className={btn} disabled={disabled} onClick={()=>onLoad(row)}>LOAD</button><button className={btn} disabled={disabled||(!row.enabled&&!snapshot.monitorEnabled)} onClick={()=>act("/api/strategies","PATCH",{id:row.id,enabled:!row.enabled})}>{row.enabled?"PAUSE":"ENABLE"}</button><button className={btn+" text-red-300"} disabled={disabled||row.enabled} onClick={()=>{if(window.confirm("Delete this paused strategy and its signal history?"))void act("/api/strategies","DELETE",{id:row.id});}}>DELETE</button></div>
      </div>)}
      <AgentPlanPanel address={address} rows={rows} onReview={onReview}/>
      <div className="flex justify-between items-center gap-2"><h3 className="text-xs font-bold">Signal inbox</h3><button className={btn} disabled={disabled||!snapshot.monitorEnabled||!rows.some(r=>r.enabled)} onClick={()=>act("/api/strategies/monitor","POST")}>CHECK NOW</button></div>
      <p className="text-[10px] text-zinc-400">{snapshot.backgroundScheduled?"Preview checks scheduled every 5 min, even when this page is closed. Last checked shows actual evaluations. CHECK NOW is a manual fallback.":snapshot.monitorEnabled?"Monitor endpoint enabled. Automatic scheduling is not verified.":"Monitor endpoint disabled."} Signal monitor never sends orders.</p>
      {!events.length?<p className="text-[11px] text-zinc-500">No recorded signals yet.</p>:<div className="max-h-64 overflow-auto space-y-1">
        {events.map(event=><div key={event.id} className="border border-emerald-900/70 p-2 text-[10px] space-y-1"><div className="flex justify-between gap-2"><span className="text-emerald-300 font-bold">MATCH · {rows.find(r=>r.id===event.strategy_id)?.name??"Saved strategy"}</span><span>{event.close_price.toLocaleString("en-US")} USD</span></div><div className="text-zinc-400">Candle open {new Date(event.candle_open).toLocaleString()}</div>{rows.some(r=>r.id===event.strategy_id)&&<button className={btn} disabled={disabled} onClick={()=>{const row=rows.find(r=>r.id===event.strategy_id);if(row)onReview(row);}}>RECHECK FOR REVIEW</button>}</div>)}
      </div>}
    </>}
    {message&&<p role="status" className="text-[11px] text-cyan-200">{message}</p>}
    {error&&<p role="alert" className="text-[11px] text-red-300">{error}</p>}
  </section>;
}

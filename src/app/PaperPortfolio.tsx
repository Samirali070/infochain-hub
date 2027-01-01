"use client";
import PnlCard from "./PnlCard";
import {useRef,useState} from "react";
import type {PaperRun} from "./paperEngine";
const usd=(n:number)=>n.toLocaleString("en-US",{style:"currency",currency:"USD",maximumFractionDigits:2});
export default function PaperPortfolio({address}:{address:string}){
 const [rows,setRows]=useState<PaperRun[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const lock=useRef(false);
 async function load(){
  if(lock.current)return;lock.current=true;setBusy(true);setError("");setRows(null);
  try{
   const r=await fetch("/api/paper",{headers:{"x-infochain-wallet":address},cache:"no-store",signal:AbortSignal.timeout(12000)}),b=await r.json();
   if(!r.ok||!b.configured||!Array.isArray(b.runs))throw Error("Paper ledger unavailable. Log in via AI Studio.");setRows(b.runs);
  }catch{setError("Paper ledger unavailable. Log in via AI Studio.");}
  finally{lock.current=false;setBusy(false);}
 }
 return <details className="border-t border-zinc-800 pt-2 space-y-2" onToggle={e=>{if(e.currentTarget.open&&!rows&&!error)void load();}}>
  <summary className="cursor-pointer text-cyan-200">Paper agent performance</summary>
  <div className="flex justify-between text-zinc-400"><span>Virtual only · modeled fees</span><button disabled={busy} className="text-cyan-200 disabled:opacity-40" onClick={load}>{busy?"Loading…":"Refresh"}</button></div>
  {error&&<p className="text-amber-300">{error}</p>}
  {rows&&!rows.length&&<p className="text-zinc-400">No retained paper agents.</p>}
  {rows?.map(r=><div key={r.id} className="border-t border-zinc-800 pt-2 space-y-1"><div className="flex justify-between gap-2"><span className="font-bold break-all">{r.name}</span><span className={r.state.realized>=0?"text-emerald-300":"text-red-300"}>{usd(r.state.realized)} realized</span></div><div className="flex justify-between gap-2 text-zinc-400"><span>{r.state.count} closed · {r.state.count?(r.state.wins/r.state.count*100).toFixed(0)+"% wins":"—"}</span><span>{usd(r.state.equity)} equity</span></div>{r.data_status==="UNAVAILABLE"&&<p className="text-amber-300">Last known equity · data unavailable</p>}<PnlCard mode="paper" name={r.name} market={r.strategy.market+" · "+r.strategy.direction+" · "+r.strategy.timeframe} net={r.state.realized} basis={r.settings.balance} closed={r.state.count} asOf={Date.parse(r.checked_at??r.created_at)} note="Virtual funds · modeled fees · no actual returns"/></div>)}
 </details>;
}

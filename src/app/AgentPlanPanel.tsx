"use client";
import {useRef,useState} from "react";
import type {SavedStrategy} from "./savedStrategy";
const input="w-full border border-zinc-700 bg-[#07090c] p-2 text-xs text-white";
export default function AgentPlanPanel({address,rows,onReview}:{address:string;rows:SavedStrategy[];onReview:(r:SavedStrategy)=>void}){
 const [id,setId]=useState(""),[caps,setCaps]=useState({maxCollateral:"",maxLeverage:"",maxSlippage:"",hours:"",maxActions:""}),[result,setResult]=useState<{status:string;message:string;remaining?:number;checkedAt?:number}|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const lock=useRef(false),row=rows.find(r=>r.id===id);
 async function check(){
  if(lock.current||!row||Object.values(caps).some(v=>!v.trim()))return;
  lock.current=true;setBusy(true);setResult(null);setError("");
  const {hours,...rest}=caps;
  try{
   const r=await fetch("/api/ai/agent-plan",{method:"POST",headers:{"Content-Type":"application/json","x-infochain-wallet":address},body:JSON.stringify({strategyId:row.id,expiresAt:Date.now()+Number(hours)*3600000,...Object.fromEntries(Object.entries(rest).map(([k,v])=>[k,Number(v)]))}),signal:AbortSignal.timeout(50000)});
   const b=await r.json();if(!r.ok)throw Error(b.error||"Plan unavailable.");setResult(b);
  }catch(e){setError(e instanceof Error?e.message:"Plan unavailable.");}finally{lock.current=false;setBusy(false);}
 }
 if(!rows.length)return null;
 const fields={maxCollateral:"Max collateral (USDC)",maxLeverage:"Max leverage (x)",maxSlippage:"Max slippage (%)",hours:"Scope duration (hours)",maxActions:"Order actions (2–20)"};
 return <details className="border-t border-zinc-800 pt-3 space-y-2 text-xs">
  <summary className="cursor-pointer text-cyan-200 font-bold">Agent scope · dry run</summary>
  <label className="block text-zinc-400">Saved strategy<select className={input} disabled={busy} value={id} onChange={e=>{setId(e.target.value);setResult(null);}}><option value="">Select strategy</option>{rows.map(s=><option key={s.id} value={s.id}>{s.name}{s.enabled?"":" (paused)"}</option>)}</select></label>
  <div className="grid grid-cols-2 gap-2">{(Object.keys(fields) as (keyof typeof fields)[]).map(k=><label key={k} className="text-[10px] text-zinc-400">{fields[k]}<input className={input} type="number" step={k==="maxActions"?"1":"any"} disabled={busy} value={caps[k]} onChange={e=>{setCaps(p=>({...p,[k]:e.target.value}));setResult(null);}}/></label>)}</div>
  <button className="w-full border border-cyan-800 p-2 text-cyan-200 disabled:opacity-40" disabled={busy||!row||!row.enabled||Object.values(caps).some(v=>!v.trim())} onClick={check}>{busy?"CHECKING…":"CHECK SCOPE"}</button>
  {result&&<div className="space-y-2"><p className={result.status==="CANDIDATE"?"text-emerald-300":"text-amber-300"}>{result.message}</p>{result.remaining!==undefined&&<p className="text-zinc-400">Hypothetical remaining daily budget: ${result.remaining.toFixed(2)}</p>}{result.status==="CANDIDATE"&&row&&<button className="border border-zinc-700 p-2 text-cyan-200" onClick={()=>onReview(row)}>OPEN MANUAL REVIEW</button>}</div>}
  {error&&<p role="alert" className="text-red-300">{error}</p>}
  <p className="text-[10px] text-zinc-500">No delegation, reservation or automatic orders. Scope is a temporary draft; no permissions granted.</p>
 </details>;
}

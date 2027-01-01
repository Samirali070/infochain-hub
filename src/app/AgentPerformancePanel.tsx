"use client";
import {useState,useRef} from "react";
import PnlCard from "./PnlCard";
import type {LedgerRow} from "./agentLedger";
import {formatUnits} from "ethers";
const btn="border border-zinc-700 rounded px-2 py-1.5 text-[10px] text-cyan-200 disabled:opacity-40";
const hash=/^0x[0-9a-f]{64}$/i;
export default function AgentPerformancePanel({address}:{address:string}){
 const [rows,setRows]=useState<LedgerRow[]|null>(null),[truncated,setTruncated]=useState(false),[error,setError]=useState(""),[busy,setBusy]=useState(false),[selected,setSelected]=useState(""),[entry,setEntry]=useState(""),[exit,setExit]=useState("");
 const lock=useRef(false);
 const row=rows?.find(r=>r.signal_key===selected);
 const groups=new Map<string,{name:string;net:bigint;basis:bigint;decimals:number;closed:number;asOf:number}>();
 for(const r of rows??[]){
  const p=r.performance;if(!p)continue;
  const groupKey=r.strategy_id+":"+r.collateral+":"+p.decimals;
  const g=groups.get(groupKey)??{name:r.strategy_name,net:BigInt(0),basis:BigInt(0),decimals:p.decimals,closed:0,asOf:0};
  g.net+=BigInt(p.netUnits);g.basis+=BigInt(p.depositUnits);g.closed++;g.asOf=Math.max(g.asOf,p.closedAt);groups.set(groupKey,g);
 }
 async function refresh(more=false){
  if(lock.current)return;lock.current=true;setBusy(true);setError("");
  try{const r=await fetch("/api/ai/performance"+(more&&rows?.length?"?before="+rows.at(-1)!.reserved_at:""),{headers:{"x-infochain-wallet":address},cache:"no-store",signal:AbortSignal.timeout(12000)}),b=await r.json();if(!r.ok||!Array.isArray(b.rows))throw Error(b.error||"Ledger unavailable.");setRows(prev=>more&&prev?[...prev,...b.rows.filter((r:LedgerRow)=>!prev.some(x=>x.signal_key===r.signal_key))]:b.rows);setTruncated(b.truncated===true);}
  catch(e){setError(e instanceof Error?e.message:"Ledger unavailable.");}finally{lock.current=false;setBusy(false);}
 }
 async function verify(){
  if(lock.current||!row||!row.reported_hashes.includes(entry)||exit&&!hash.test(exit.trim()))return;
  lock.current=true;setBusy(true);setError("");
  try{
   const r=await fetch("/api/ai/performance",{method:"POST",headers:{"Content-Type":"application/json","x-infochain-wallet":address},body:JSON.stringify({signalKey:selected,entryHash:entry,exitHash:exit.trim()||null}),signal:AbortSignal.timeout(65000)}),b=await r.json();
   if(!r.ok||!b.row?.performance)throw Error(b.error||"Verification incomplete.");
   setRows(prev=>prev?.map(x=>x.signal_key===selected?b.row:x)??null);setSelected("");setEntry("");setExit("");
  }catch(e){setError(e instanceof Error?e.message:"Verification unavailable.");}finally{lock.current=false;setBusy(false);}
 }
 const money=(n:bigint,d:number)=>Number(formatUnits(n,d));
 return <details className="border-t border-zinc-800 pt-2 space-y-2 text-xs" onToggle={e=>{if(e.currentTarget.open&&!rows&&!error)void refresh();}}>
  <summary className="cursor-pointer text-cyan-200 font-bold">Testnet agent PnL</summary>
  <div className="flex justify-between gap-2 text-[10px] text-zinc-400"><span>Verified collateral · not real money</span><button className={btn} disabled={busy} onClick={()=>void refresh()}>{busy?"WORKING…":"REFRESH"}</button></div>
  {error&&<p role="alert" className="text-amber-300 text-[10px]">{error}</p>}
  {rows&&<><p className="text-[10px] text-zinc-400">{rows.filter(r=>r.performance).length} verified · {rows.filter(r=>!r.performance).length} unverified reservations{truncated?" · more history available":""}</p>
   {[...groups.entries()].map(([key,g])=><div key={key} className="border-t border-zinc-800 pt-2 space-y-2"><div className="flex justify-between gap-2"><span className="text-white font-bold break-all">{g.name}</span><span className={g.net>=BigInt(0)?"text-emerald-300":"text-red-300"}>{formatUnits(g.net,g.decimals)} USDC.SG</span></div><PnlCard mode="testnet" name={g.name} market={truncated?"LOADED VERIFIED POSITIONS":"VERIFIED POSITIONS"} net={money(g.net,g.decimals)} basis={money(g.basis,g.decimals)} closed={g.closed} asOf={g.asOf}/></div>)}
   {truncated&&<button className={btn+" w-full"} disabled={busy} onClick={()=>void refresh(true)}>LOAD OLDER RESERVATIONS</button>}
   {!groups.size&&<p className="text-zinc-500 text-[10px]">No verified closed agent positions yet.</p>}
   {rows.some(r=>!r.performance&&r.reported_hashes.length>0)&&<div className="space-y-2">
    <select aria-label="Agent reservation" className="w-full border border-zinc-700 bg-[#090c10] p-2 text-xs" value={selected} disabled={busy} onChange={e=>{setSelected(e.target.value);setEntry(rows.find(r=>r.signal_key===e.target.value)?.reported_hashes[0]??"");setExit("");}}><option value="">Select unverified reservation</option>{rows.filter(r=>!r.performance&&r.reported_hashes.length).map(r=><option key={r.signal_key} value={r.signal_key}>{r.strategy_name} · {r.signal_key.split(":").slice(0,3).join(" ")} · {new Date(r.reserved_at).toLocaleString()}</option>)}</select>
    {row&&<><select aria-label="Reported entry transaction" className="w-full border border-zinc-700 bg-[#090c10] p-2 text-xs" value={entry} onChange={e=>setEntry(e.target.value)} disabled={busy}>{row.reported_hashes.map(h=><option key={h} value={h}>{h.slice(0,12)}…{h.slice(-6)}</option>)}</select>
     <input aria-label="Close transaction hash" value={exit} onChange={e=>setExit(e.target.value)} disabled={busy} placeholder="Close request hash (blank = attached stop)" className="w-full border border-zinc-700 bg-[#090c10] p-2 text-xs"/>
     <button className={btn+" w-full"} disabled={busy||!entry||!!exit&&!hash.test(exit.trim())} onClick={verify}>VERIFY & RECORD PNL</button></>}
   </div>}
  </>}
  <p className="text-[10px] text-zinc-500">Saved reservation + owner-reported hash + finalized flat-to-flat receipts. USDC.SG deposit versus payout; excludes native gas/fees and external rebates. Single entry/exit only.</p>
 </details>;
}

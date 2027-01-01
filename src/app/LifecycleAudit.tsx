"use client";
import {useRef,useState} from "react";
import type {auditLifecycle} from "./lifecycleAudit";
import {ensureWalletLogin} from "./walletAccess";
type Result=Awaited<ReturnType<typeof auditLifecycle>>;
const input="w-full border border-zinc-700 bg-[#07090c] px-2 py-2 text-xs";
const hash=/^0x[0-9a-f]{64}$/i;
const explorer=(h:string)=>"https://sepolia.arbiscan.io/tx/"+h;
export default function LifecycleAudit({address}:{address:string}){
 const [entry,setEntry]=useState(""),[exit,setExit]=useState(""),[result,setResult]=useState<Result|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const lock=useRef(false);
 async function verify(){
  if(lock.current||!hash.test(entry.trim())||(exit.trim()&&!hash.test(exit.trim())))return;
  lock.current=true;setBusy(true);setError("");setResult(null);
  try{
   await ensureWalletLogin(address);
   const r=await fetch("/api/ai/lifecycle",{method:"POST",headers:{"Content-Type":"application/json","x-infochain-wallet":address},body:JSON.stringify({hashes:[entry.trim(),exit.trim()].filter(Boolean)}),signal:AbortSignal.timeout(55000)});
   const b=await r.json();if(!r.ok)throw Error(b.error||"Receipt check unavailable.");setResult(b);
  }catch(e){setError(e instanceof Error?e.message:"Receipt check unavailable.");}
  finally{lock.current=false;setBusy(false);}
 }
 if(!address)return null;
 return <details className="border border-zinc-800 bg-[#0c0f13] p-3 text-xs space-y-3">
  <summary className="cursor-pointer font-bold text-cyan-200">Testnet lifecycle check</summary>
  <div className="grid gap-2 sm:grid-cols-2"><label className="text-zinc-400">Entry transaction<input className={input} value={entry} placeholder="0x…" disabled={busy} onChange={e=>{setEntry(e.target.value);setResult(null);}}/></label><label className="text-zinc-400">Close transaction (optional)<input className={input} value={exit} placeholder="0x…" disabled={busy} onChange={e=>{setExit(e.target.value);setResult(null);}}/></label></div>
  <button className="border border-cyan-800 text-cyan-200 px-3 py-2 disabled:opacity-40" disabled={busy||!hash.test(entry.trim())||!!exit.trim()&&!hash.test(exit.trim())} onClick={verify}>{busy?"VERIFYING…":"VERIFY RECEIPTS"}</button>
  {error&&<p role="alert" className="text-red-300">{error}</p>}
  {result&&<div className="space-y-2"><p className="font-bold text-white">{result.lifecycle}</p><p className="text-zinc-300">{result.stopStatus}</p>
   {result.transactions.map(t=><div key={t.hash} className="flex flex-wrap justify-between gap-2 border-t border-zinc-800 pt-2"><span>{t.status}</span><a className="text-cyan-200" href={explorer(t.hash)} target="_blank" rel="noreferrer">Request ↗</a></div>)}
   {result.orders.map(o=><div key={o.key} className="border-t border-zinc-800 pt-2 space-y-1"><div className="flex flex-wrap justify-between gap-2"><span>{o.side} ${o.sizeUsd} · {o.status}</span>{o.fillHash&&<a className="text-cyan-200" href={explorer(o.fillHash)} target="_blank" rel="noreferrer">Receipt ↗</a>}</div>{o.position&&<p className="text-zinc-400">Filled ${o.position.sizeUsd} · remaining ${o.position.remainingUsd}</p>}{o.feeRange&&<p className="text-zinc-400">Emitted position costs: ${o.feeRange.join("–$")}</p>}</div>)}
   {result.fees&&<p>Observed entry + exit position costs: ${result.fees.join("–$")}</p>}
   {result.basePnl!==null&&<p>Emitted base exit PnL: ${result.basePnl}</p>}
   {result.baseLessCosts&&<p>Base PnL less observed position costs: ${result.baseLessCosts.join("–$")} (excludes other costs/impact)</p>}
   {result.flows&&<p>{result.flows.token} flows in selected receipts: {result.flows.net} net · wallet gas {result.flows.gasEth} ETH</p>}
  </div>}
  <p className="text-[10px] text-zinc-500">Latest 100 GMX events; indexer may lag. Receipt evidence and selected token flows are not complete net PnL. No orders are sent.</p>
 </details>;
}

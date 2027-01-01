"use client";
import {useEffect,useState} from "react";
import type {Attempt} from "./aiBudget";
import {sdk} from "./gmx";
import {parseTradeHistory,reconcileAttempt} from "./tradeEvidence";
const link=(hash:string)=>"https://sepolia.arbiscan.io/tx/"+hash;
export default function AttemptHistory({address,attempts}:{address:string;attempts:Attempt[]}){
  const [results,setResults]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{setResults({});setError("");},[address,attempts]);
  const rows=attempts.slice(-12).reverse();
  async function check(){
    if(busy)return;
    setBusy(true);setError("");setResults({});
    try{
      const [raw,markets,tokens]=await Promise.all([sdk.fetchTrades({address,limit:100}),sdk.fetchMarkets(),sdk.fetchTokens()]);
      const trades=parseTradeHistory(raw,address),usdc=tokens.find(t=>t.symbol==="USDC.SG");
      if(!usdc)throw Error();
      const values=Object.fromEntries(rows.map(a=>{
        const symbol=a.intent?.pair.split("-")[0];
        const candidates=markets.filter(m=>m.symbol.startsWith(symbol+"/USD")&&m.symbol.includes("USDC.SG"));
        return [a.key,reconcileAttempt(a,trades,candidates.length===1?candidates[0].marketTokenAddress:"",usdc.address).status];
      }));
      setResults(values);
    }catch{setError("GMX activity unavailable. No order status inferred.");}
    finally{setBusy(false);}
  }
  return <details className="border border-zinc-800 bg-[#0d1015] p-3 text-[11px]">
    <summary className="cursor-pointer text-zinc-200 font-semibold">AI attempt history · {rows.length} recent</summary>
    <div className="space-y-2 mt-3">
      <p className="text-zinc-400">48h reservation window. Reported hashes are not approvals or receipts. GMX entry events do not prove stop-loss protection.</p>
      <button disabled={busy||!rows.some(a=>a.hashes?.length)} onClick={check} className="border border-cyan-800 text-cyan-200 px-2 py-1 disabled:opacity-40">{busy?"CHECKING…":"CHECK GMX EVENTS"}</button>
      {error&&<p role="status" className="text-amber-300">{error}</p>}
      {!rows.length&&<p className="text-zinc-500">No reserved AI attempts.</p>}
      {rows.map(a=><div key={a.key} className="border-t border-zinc-800 pt-2 flex flex-wrap justify-between gap-2">
        <div><p className="text-white">{a.key.split(":").slice(0,3).join(" · ")} {a.intent&&" · $"+a.intent.collateral_usdc+" · "+a.intent.leverage+"x"}</p><p className="text-zinc-500">{new Date(a.at).toLocaleString()}</p></div>
        <div><p className="text-cyan-200">{results[a.key]??(a.hashes?.length?"HASH REPORTED · UNVERIFIED":"RESERVED · NO HASH REPORTED")}</p>{a.hashes?.map(h=>/^0x[0-9a-f]{64}$/i.test(h)&&<a key={h} className="underline text-zinc-400 mr-2" href={link(h)} target="_blank" rel="noreferrer">{h.slice(0,10)}…</a>)}</div>
      </div>)}
      <p className="text-zinc-500">Checks latest 100 provider events, not a complete on-chain audit. No automatic retries.</p>
    </div>
  </details>;
}

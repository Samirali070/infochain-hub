"use client";
import PnlCard from "./PnlCard";
import {useCallback,useEffect,useRef,useState} from "react";
import SimulationManagement,{simulationFields,parseSimulationFields} from "./SimulationManagement";
import {paperStats} from "./paperStats";
import type {PaperRun} from "./paperEngine";
import type {SavedStrategy} from "./savedStrategy";
const btn="border border-zinc-700 px-3 py-2 text-[10px] font-bold tracking-wider hover:border-cyan-500 disabled:opacity-40 disabled:cursor-not-allowed";
const primary=btn+" border-cyan-700 text-cyan-200 bg-cyan-950/30";
const input="mt-1 w-full border border-zinc-700 bg-[#07090c] px-2 py-2 text-xs text-white";
const money=(n:number)=>n.toLocaleString("en-US",{style:"currency",currency:"USD",maximumFractionDigits:2});
type Snapshot={configured:boolean;runs?:PaperRun[];strategies?:Pick<SavedStrategy,"id"|"name"|"proposal">[]};

export default function PaperTrading({address,chainId,onStudio}:{address:string;chainId:string;onStudio:()=>void}){
  const valid=chainId.toLowerCase()==="0x66eee"&&/^0x[0-9a-f]{40}$/i.test(address);
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),[selected,setSelected]=useState(""),[fields,setFields]=useState(simulationFields),[message,setMessage]=useState("");
  const lock=useRef(false),request=useRef(0);
  const refresh=useCallback(async()=>{
    if(!valid)return;
    const id=++request.current;
    try{
      const r=await fetch("/api/paper",{headers:{"x-infochain-wallet":address},cache:"no-store",signal:AbortSignal.timeout(12000)}),data=await r.json();
      if(id!==request.current)return;
      if(!r.ok)throw new Error(data.error||"Paper trading unavailable.");
      setSnapshot(data);setError("");
    }catch(e){if(id===request.current){setSnapshot(null);setError(e instanceof Error?e.message:"Paper trading unavailable.");}}
  },[address,valid]);
  useEffect(()=>{
    if(!valid){setSnapshot(null);return;}
    void refresh();const timer=setInterval(()=>{if(!lock.current)void refresh();},60000);
    return()=>{clearInterval(timer);request.current++;};
  },[valid,refresh]);
  async function action(method:string,body?:unknown,path="/api/paper"){
    if(lock.current||!valid||!snapshot?.configured)return;
    lock.current=true;setBusy(true);setError("");setMessage("");
    try{
      const r=await fetch(path,{method,headers:{"x-infochain-wallet":address,"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(65000)}),data=await r.json();
      if(!r.ok)throw new Error(data.error||"Paper action failed.");
      setMessage(path.endsWith("check")?data.due===0?"No runs due yet.":`Checked ${data.checked} · unavailable ${data.unavailable} · errors ${data.errors}`:"Saved changes.");await refresh();
    }catch(e){await refresh();setError((e instanceof Error?e.message:"Paper action failed.")+" Check refreshed run status before retrying.");}
    finally{lock.current=false;setBusy(false);}
  }
  const runs=snapshot?.runs??[],strategies=snapshot?.strategies??[];
  const totals=paperStats(runs);
  const strategyId=strategies.some(s=>s.id===selected)?selected:strategies[0]?.id??"";
  const labels={balance:"START BALANCE ($)",collateral:"TOTAL COLLATERAL ($)",leverage:"LEVERAGE (x)",stopPct:"STOP LOSS (%)",targetPct:"TAKE PROFIT (%)",maxBars:"MAX HOLD (BARS)",feeBps:"FEE / SIDE (BPS)",slippageBps:"SLIPPAGE / SIDE (BPS)",breakEvenAfterPct:"BREAK-EVEN AFTER (%)",trailPct:"TRAILING DISTANCE (%)"};
  return <section className="space-y-4">
    <header className="flex flex-wrap justify-between items-center gap-2"><div><h1 className="text-xl font-bold text-white">Paper Trading</h1><p className="text-[11px] text-zinc-400 mt-1">Virtual funds · Sepolia market data · no wallet transactions</p></div><div className="flex gap-2"><button className={btn} disabled={busy||!valid} onClick={refresh}>REFRESH</button><button className={btn} disabled={busy||!snapshot?.configured||!runs.some(r=>r.status!=="STOPPED")} onClick={()=>action("POST",undefined,"/api/paper/check")}>CHECK NOW</button></div></header>
    {!valid?<p className="text-xs text-amber-300">Connect your Arbitrum Sepolia wallet.</p>:!snapshot?.configured?<div className="border border-zinc-800 p-4 text-xs text-amber-300 space-y-3"><p>{snapshot?"Preview Paper Trading is not configured.":error||"Checking paper storage…"}</p><button className={btn} onClick={onStudio}>OPEN AI STUDIO / LOGIN</button></div>:<div className="grid gap-3 lg:grid-cols-[minmax(260px,1fr)_2fr] items-start">
      <div className="border border-zinc-800 bg-[#0d1015] p-3 space-y-3"><h2 className="text-sm font-bold">Start simulation</h2>
      <label className="block text-[10px] text-zinc-400">SAVED STRATEGY<select className={input} value={strategyId} disabled={busy||!strategies.length} onChange={e=>setSelected(e.target.value)}>{!strategies.length?<option value="">No saved strategies</option>:strategies.map(s=><option key={s.id} value={s.id}>{s.name} · {s.proposal.strategy?.market} {s.proposal.strategy?.timeframe}</option>)}</select></label>
      {!strategies.length&&<button className={btn+" w-full"} onClick={onStudio}>CREATE STRATEGY</button>}
      <div className="grid grid-cols-2 gap-2">{Object.entries(labels).slice(0,8).map(([k,label])=><label key={k} className="text-[10px] text-zinc-400">{label}<input className={input} type="number" step="any" value={fields[k]} disabled={busy} onChange={e=>setFields({...fields,[k]:e.target.value})}/></label>)}</div>
      <SimulationManagement values={fields} edit={(k,v)=>setFields(p=>({...p,[k]:v}))} disabled={busy}/>
      <button className={primary+" w-full"} disabled={busy||!strategyId||runs.length>=4||Object.values(fields).some(v=>!v.trim())} onClick={()=>action("POST",{strategyId,settings:parseSimulationFields(fields)})}>START PAPER AGENT</button>
      <p className="text-[10px] text-zinc-400">{runs.length}/4 runs · independent virtual balance per run. Settings and rules are copied at start.</p></div>
      <div className="space-y-3">{runs.length>0&&<div className="border border-zinc-800 bg-[#0d1015] p-3"><div className="flex flex-wrap justify-between gap-2 text-[10px] text-zinc-400"><span>VIRTUAL PORTFOLIO · {totals.open} open · {totals.queued} queued</span>{totals.unavailable>0&&<span className="text-amber-300">{totals.unavailable} unavailable · last known marks</span>}</div><div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3">{[["EQUITY",money(totals.equity)],["NET PNL",money(totals.net)],["REALIZED",money(totals.realized)],["OPEN NET*",money(totals.openNet)],["CLOSED TRADES",String(totals.closed)],["WIN RATE",totals.winRate===null?"—":totals.winRate.toFixed(1)+"%"]].map(([label,v])=><div key={label}><p className="text-[10px] text-zinc-400">{label}</p><p className="font-bold text-sm">{v}</p></div>)}</div><p className="mt-2 text-[10px] text-zinc-500">* Modeled open PnL after estimated fees. Totals exclude deleted runs.</p></div>}{!runs.length?<div className="border border-zinc-800 p-5 text-xs text-zinc-500">No paper agents yet.</div>:runs.map(r=><article key={r.id} className="border border-zinc-800 bg-[#0d1015] p-3 space-y-3">
        <div className="flex flex-wrap justify-between gap-2"><div><h2 className="text-sm font-bold break-all">{r.name}</h2><p className="text-[10px] text-zinc-400">{r.strategy.market} · {r.strategy.timeframe} · {r.strategy.direction} · {r.settings.leverage}x · {r.settings.entryMode??"SINGLE"}</p></div><div className="text-right"><span className={r.status==="RUNNING"?"text-emerald-300 text-[10px]":"text-amber-300 text-[10px]"}>{r.status}</span><p className="text-[10px] text-zinc-500">{r.data_status==="UNAVAILABLE"?"DATA UNAVAILABLE":r.checked_at?"Checked "+new Date(r.checked_at).toLocaleString():"Waiting for first check"}</p></div></div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{[["EQUITY",money(r.state.equity)],["NET PNL",money(r.state.equity-r.settings.balance)],["TRADES",String(r.state.count)],["WIN RATE",r.state.count?(r.state.wins/r.state.count*100).toFixed(1)+"%":"—"]].map(([label,v])=><div key={label} className="border-t border-zinc-800 pt-2"><p className="text-[10px] text-zinc-400">{label}</p><p className="font-bold text-sm">{v}</p></div>)}</div>
        {r.state.position?<div className="text-xs border border-zinc-800 p-2">OPEN POSITION · Entry {money(r.state.position.entryPrice)} · SL {money(r.state.position.stop)} · TP {money(r.state.position.target)}<p className="text-[10px] text-zinc-400 mt-1">Notional {money(r.state.position.notional)} · {r.state.position.entries??1} / {r.settings.entryMode&&r.settings.entryMode!=="SINGLE"?r.settings.entryCount??3:1} entries{r.state.queuedEntry!==null?" · Add queued":""}{r.state.position.partial?" · Partial realized "+money(r.state.position.partial.netPnl):""} · Last candle mark {r.state.mark===null?"—":money(r.state.mark)}</p></div>:<p className="text-xs text-zinc-400">{r.state.queuedEntry!==null?"ENTRY QUEUED · "+new Date(r.state.queuedEntry).toLocaleString():"No open position"}</p>}
        <p className="text-[10px] text-zinc-400">Realized {money(r.state.realized)} · max close drawdown {r.state.drawdown.toFixed(2)}%</p>
        <PnlCard mode="paper" name={r.name} market={r.strategy.market+" · "+r.strategy.direction+" · "+r.strategy.timeframe} net={r.state.realized} basis={r.settings.balance} closed={r.state.count} asOf={Date.parse(r.checked_at??r.created_at)} note="Virtual funds · modeled fees · no actual returns"/>
        {!!(r.settings.breakEvenAfterPct||r.settings.trailPct)&&<p className="text-[10px] text-zinc-400">Break-even: {r.settings.breakEvenAfterPct?r.settings.breakEvenAfterPct+"%":"off"} · Trail: {r.settings.trailPct?r.settings.trailPct+"%":"off"}</p>}
        <details className="text-xs"><summary className="cursor-pointer text-cyan-200">Trade history ({r.state.trades.length} recent)</summary><div className="overflow-auto max-h-48 mt-2"><table className="w-full text-[10px] whitespace-nowrap"><thead className="text-zinc-500"><tr><th className="text-left">EXIT</th><th>ENTRY</th><th>EXIT PRICE</th><th>REASON</th><th>FEES*</th><th className="text-right">NET PNL</th></tr></thead><tbody>{r.state.trades.map(t=><tr key={t.entryAt} className="border-t border-zinc-800"><td className="py-2">{new Date(t.exitBar).toLocaleString()}</td><td className="text-center">{money(t.entryPrice)}</td><td className="text-center">{money(t.exitPrice)}</td><td className="text-center">{t.reason}{t.partial?" · partial":""}{t.entries&&t.entries>1?" · "+t.entries+" entries":""}</td><td className="text-center">{money(t.fees)}</td><td className={t.netPnl>=0?"text-right text-emerald-300":"text-right text-red-300"}>{money(t.netPnl)}</td></tr>)}</tbody></table></div><p className="text-[10px] text-zinc-500 mt-1">* Nominal modeled fees.</p></details>
        {r.status==="RUNNING"?<button className={btn} disabled={busy} onClick={()=>action("PATCH",{id:r.id})}>STOP NEW ENTRIES</button>:r.status==="DRAINING"?<p className="text-[10px] text-amber-300">No more entries. Existing virtual trade continues until an exit.</p>:<button className={btn+" text-red-300"} disabled={busy} onClick={()=>{if(window.confirm("Delete this stopped simulation and its history?"))void action("DELETE",{id:r.id});}}>DELETE</button>}
      </article>)}</div>
    </div>}
    {message&&<p role="status" className="text-xs text-cyan-200">{message}</p>}{error&&snapshot&&<p role="alert" className="text-xs text-red-300">{error}</p>}
    <p className="text-[10px] text-zinc-500">Preview scheduler checks every 5 min when activated. Signals use completed candles; fills are modeled on a future candle, confirmed only after it closes. No funding, gas, market depth or actual GMX liquidation modeled. No live orders.</p>
  </section>;
}

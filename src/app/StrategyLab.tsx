"use client";
import { useRef, useState } from "react";
import { sdk } from "./gmx";
import { GEMINI_MODEL } from "./aiIntent";
import { assessStrategy, closedCandles, frameMs, parseStrategyProposal, type StrategyProposal, type Strategy } from "./strategyEngine";

const examples=[
  {name:"RSI recovery",prompt:"BTC long signal on 4h candles when RSI(14) crosses above 30 AND close is above EMA(50)."},
  {name:"RSI rejection",prompt:"ETH short signal on 1h candles when RSI(14) crosses below 70 AND close is below EMA(20)."},
  {name:"Momentum filter",prompt:"BTC long signal on 1d candles when close change over 1 candle is above 2% AND RSI(14) is below 70."}
];
const panel="border border-zinc-800 bg-[#0d1015]";
const button="border border-zinc-700 px-3 py-2 text-[10px] font-bold tracking-wider hover:border-cyan-500 disabled:opacity-40 disabled:cursor-not-allowed";
const primary=button+" border-cyan-700 text-cyan-200 bg-cyan-950/30";
const fmt=(n:number|null)=>n===null?"—":n.toLocaleString("en-US",{maximumFractionDigits:2});
const describe=(c:Strategy["conditions"][number])=>`${c.indicator==="PRICE_VS_EMA"?"CLOSE − EMA":c.indicator==="CHANGE_PCT"?"CHANGE %":"RSI"}(${c.period}) ${c.operator.replaceAll("_"," ")} ${c.threshold}`;

type Assessment=ReturnType<typeof assessStrategy>;
function SignalChart({result}:{result:Assessment}){
  const rows=result.history.slice(-100);
  const lo=Math.min(...rows.map(b=>b.close)),hi=Math.max(...rows.map(b=>b.close));
  const coords=rows.map((b,i)=>({x:20+i/Math.max(1,rows.length-1)*680,y:150-(b.close-lo)/(hi-lo||1)*125,...b}));
  return <div className="space-y-2">
    <div className="flex justify-between text-[10px] text-zinc-400"><span>COMPLETED CANDLE CLOSES · LAST {rows.length}</span><span className="text-emerald-300">● MATCH</span></div>
    <svg viewBox="0 0 720 180" className="w-full bg-[#080b10] border border-zinc-800" role="img" aria-label="Historical closing prices with markers where all strategy rules matched">
      {[25,67,109,150].map(y=><line key={y} x1={20} y1={y} x2={700} y2={y} stroke="#242b35" strokeDasharray="4 5"/>)}
      <polyline points={coords.map(c=>`${c.x},${c.y}`).join(" ")} fill="none" stroke="#67e8f9" strokeWidth="1.8"/>
      {coords.filter(c=>c.matched).map(c=><circle key={c.timestamp} cx={c.x} cy={c.y} r="4" fill="#34d399"><title>{new Date(c.timestamp).toISOString()} close {c.close}</title></circle>)}
    </svg>
    <div className="flex justify-between text-[10px] text-zinc-500"><span>{fmt(lo)} – {fmt(hi)} USD</span><span>{new Date(rows[0].timestamp).toLocaleDateString()} – {new Date(rows.at(-1)!.timestamp).toLocaleDateString()}</span></div>
  </div>;
}
export default function StrategyLab({initialPrompt,address,enabled,loginRequired,login,refresh,loginBusy}:{initialPrompt?:string;address:string;enabled:boolean;loginRequired:boolean;login:()=>Promise<void>;refresh:()=>Promise<void>;loginBusy:boolean}){
  const [prompt,setPrompt]=useState(initialPrompt?.trim() ? initialPrompt : examples[0].prompt);
  const [proposal,setProposal]=useState<StrategyProposal|null>(null);
  const [result,setResult]=useState<Assessment|null>(null);
  const [busy,setBusy]=useState<"compile"|"data"|null>(null);
  const [error,setError]=useState("");
  const [snapshotAt,setSnapshotAt]=useState<number|null>(null);
  const lock=useRef(false);
  function edit(value:string){setPrompt(value);setProposal(null);setResult(null);setSnapshotAt(null);setError("");}
  async function compile(){
    if(!enabled||lock.current||!prompt.trim())return;
    lock.current=true;setBusy("compile");setError("");setProposal(null);setResult(null);setSnapshotAt(null);
    try{
      const r=await fetch("/api/ai/proposal",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({prompt,mode:"strategy",address}),signal:AbortSignal.timeout(25000)});
      const b=await r.json();
      if(!r.ok)throw new Error(typeof b.error==="string"?b.error:"Strategy compilation failed.");
      if(b.model!==GEMINI_MODEL||!Number.isFinite(b.createdAt))throw new Error("Unrecognized strategy response.");
      setProposal(parseStrategyProposal({strategy:b.strategy,reason:b.reason}));
    }catch(e){setError(e instanceof Error?e.message:"Strategy unavailable.");}
    finally{lock.current=false;setBusy(null);}
  }
  async function evaluate(){
    if(!proposal?.strategy||!enabled||lock.current)return;
    const strategy=proposal.strategy;
    lock.current=true;setBusy("data");setResult(null);setSnapshotAt(null);setError("");
    try{
      const raw=await sdk.fetchOhlcv({symbol:strategy.market,timeframe:strategy.timeframe,limit:250});
      const now=Date.now();
      const completed=closedCandles(raw,strategy.timeframe,now);
      setResult(assessStrategy(strategy,completed));setSnapshotAt(now);
    }catch(e){setError(e instanceof Error?e.message:"Candle data unavailable.");}
    finally{lock.current=false;setBusy(null);}
  }
  const strategy=proposal?.strategy;
  return <div className="grid gap-3 lg:grid-cols-5 items-start">
    <div className={panel+" lg:col-span-2 rounded-md p-4 space-y-3"}>
      <h2 className="text-sm font-bold text-white">Strategy instructions</h2>
      <div className="flex flex-wrap gap-1">{examples.map(x=><button key={x.name} disabled={!!busy} onClick={()=>edit(x.prompt)} className={button}>{x.name}</button>)}</div>
      <label className="block text-[10px] text-zinc-400">SIGNAL RULES<textarea rows={6} maxLength={2000} disabled={!!busy} value={prompt} onChange={e=>edit(e.target.value)} className="mt-1 w-full resize-y border border-zinc-700 bg-[#07090c] p-3 text-[12px] leading-relaxed text-white outline-none focus:border-cyan-500"/></label>
      <p className="text-[11px] text-zinc-400">BTC, ETH, LINK · 15m / 1h / 4h / 1d · up to 3 AND rules: RSI, close vs EMA, or percentage change. Specify periods and thresholds. No order size, SL/TP or execution in this lab.</p>
      {loginRequired&&<button className={button+" w-full"} disabled={loginBusy||!!busy} onClick={login}>LOG IN WITH WALLET</button>}
      <button className={primary+" w-full"} disabled={!!busy||!enabled||!prompt.trim()} onClick={compile}>{busy==="compile"?"COMPILING…":"COMPILE STRATEGY WITH GEMINI"}</button>
      {!enabled&&<><p className="text-[11px] text-amber-300">Connect the authorized Sepolia owner wallet and enable the preview provider.</p><button className={button+" w-full"} disabled={loginBusy||!!busy} onClick={refresh}>CHECK PROVIDER STATUS</button></>}
      {error&&<p role="alert" className="text-[11px] text-red-300 break-words">{error}</p>}
    </div>
    <div className="lg:col-span-3 space-y-3">
      <div className={panel+" p-4 space-y-3"}>
        <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-bold text-white">Compiled rules</h2><span className="text-[10px] text-cyan-300">READ ONLY</span></div>
        {!proposal?<p className="text-[11px] text-zinc-500">Compile instructions to inspect the exact signal rules.</p>:<p className="text-[11px] text-zinc-300">{proposal.reason}</p>}
        {strategy&&<>
          <div className="grid grid-cols-3 gap-2">{[["MARKET",strategy.market+"-USD"],["TIMEFRAME",strategy.timeframe],["SIGNAL SIDE",strategy.direction]].map(([k,v])=><div key={k} className="border border-zinc-800 bg-[#07090c] p-3"><div className="text-[10px] text-zinc-400">{k}</div><div className="text-lg font-bold text-white">{v}</div></div>)}</div>
          {strategy.conditions.map((c,i)=><div key={i} className="border border-zinc-800 p-2 text-[11px] text-zinc-300">{i>0&&<span className="text-cyan-300 mr-2">AND</span>}{describe(c)}</div>)}
          <button className={primary+" w-full"} disabled={!!busy||!enabled} onClick={evaluate}>{busy==="data"?"LOADING CANDLES…":result?"REFRESH SIGNAL SNAPSHOT":"EVALUATE ON GMX CANDLES"}</button>
        </>}
      </div>
      {result&&strategy&&<div className={panel+" p-4 space-y-3"}>
        <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-bold text-white">Signal snapshot</h2><span className={`text-[11px] font-bold ${result.latest.matched?"text-emerald-300":"text-amber-300"}`}>{result.latest.matched?"RULES MATCHED":"WAIT · NO MATCH"}</span></div>
        <div className="grid grid-cols-3 gap-2">{[["CLOSE",fmt(result.latest.close)+" USD"],["MATCHED BARS",String(result.matches)],["EVALUATED BARS",String(result.history.length)]].map(([key,v])=><div key={key} className="border border-zinc-800 p-3"><div className="text-[9px] text-zinc-400">{key}</div><div className="text-base font-bold text-white">{v}</div></div>)}</div>
        {result.latest.checks.map((c,i)=><div key={i} className="flex justify-between gap-2 text-[11px] border-b border-zinc-800 pb-2"><span className="text-zinc-300">{describe(c.condition)}<span className="block text-zinc-500">Previous {fmt(c.previous)} · Current {fmt(c.current)}</span></span><span className={c.passed?"text-emerald-300":"text-amber-300"}>{c.passed?"MATCH":"WAIT"}</span></div>)}
        <SignalChart result={result}/>
        <p className="text-[10px] text-zinc-400">GMX Sepolia-configured SDK candle data · last evaluated interval ended {new Date(result.latest.timestamp+frameMs[strategy.timeframe]).toLocaleString()} · snapshot {snapshotAt?new Date(snapshotAt).toLocaleTimeString():"—"}. Newest returned bar excluded conservatively. This is a historical signal scan, not fills, returns, live guardrails or a backtest. Refresh manually; no background watcher.</p>
      </div>}
      <div className="border border-amber-900/60 bg-amber-950/10 p-3 text-[11px] text-amber-200">Signal research only. No wallet transactions, automatic execution or authorization. A matched rule does not establish a safe or profitable trade.</div>
    </div>
  </div>;
}

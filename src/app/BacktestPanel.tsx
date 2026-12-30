"use client";
import {useRef,useState} from "react";
import {sdk} from "./gmx";
import {defaultBacktestSettings,runBacktest,validateBacktestSettings,type BacktestSettings,type BacktestResult} from "./backtest";
import {fetchStrategyCandles,higherCandles,type Strategy} from "./strategyEngine";
import type {ScanLimit} from "./marketScanner";

const fmt=(n:number)=>n.toLocaleString("en-US",{maximumFractionDigits:2});
const signed=(n:number)=>(n>0?"+":"")+fmt(n);
const tone=(n:number)=>n>0?"text-emerald-300":n<0?"text-red-300":"text-zinc-100";
const input="w-full mt-1 border border-zinc-700 rounded-sm bg-[#07090c] px-2 py-2 text-xs text-white focus:border-cyan-500 outline-none";
const labels:{key:keyof BacktestSettings;label:string;min:number;max:number;step:number}[]=[
  {key:"balance",label:"Starting balance ($)",min:1,max:1e7,step:.01},
  {key:"collateral",label:"Margin / trade ($)",min:.01,max:1e6,step:.01},
  {key:"leverage",label:"Leverage (x)",min:1,max:10,step:.1},
  {key:"stopPct",label:"Stop loss (%)",min:.01,max:90,step:.1},
  {key:"targetPct",label:"Take profit (%)",min:.01,max:500,step:.1},
  {key:"maxBars",label:"Max holding bars",min:1,max:1000,step:1},
  {key:"feeBps",label:"Fee / side (bps)",min:0,max:100,step:1},
  {key:"slippageBps",label:"Slippage / side (bps)",min:0,max:500,step:1},
  {key:"breakEvenAfterPct",label:"Break-even after (%)",min:0,max:90,step:.1},
  {key:"trailPct",label:"Trailing distance (%)",min:0,max:90,step:.1}
];
function EquityChart({result}:{result:BacktestResult}){
  const values=result.equity.map(p=>p.equity),lo=Math.min(...values),hi=Math.max(...values);
  const x=(i:number)=>20+i/Math.max(1,values.length-1)*680;
  const y=(n:number)=>hi===lo?85:150-(n-lo)/(hi-lo)*125;
  return <div>
    <svg viewBox="0 0 720 170" className="w-full h-auto bg-[#080b10] rounded-sm" role="img" aria-label="Simulated equity at each completed candle close">
      {[25,67,109,150].map(v=><line key={v} x1={20} y1={v} x2={700} y2={v} stroke="#242b35" strokeDasharray="4 5"/>)}
      <line x1={20} y1={y(result.settings.balance)} x2={700} y2={y(result.settings.balance)} stroke="#52525b" strokeDasharray="3 5"/>
      <polyline points={values.map((n,i)=>x(i)+","+y(n)).join(" ")} fill="none" stroke="#67e8f9" strokeWidth="2"/>
    </svg>
    <div className="flex justify-between gap-2 text-[10px] text-zinc-400"><span>${fmt(lo)} – ${fmt(hi)}</span><span>{new Date(result.from).toLocaleDateString()} – {new Date(result.to).toLocaleDateString()}</span></div>
  </div>;
}
export default function BacktestPanel({strategy,limit,enabled,busy}:{strategy:Strategy;limit:ScanLimit;enabled:boolean;busy:boolean}){
  const [values,setValues]=useState<Record<keyof BacktestSettings,string>>(()=>Object.fromEntries(Object.entries(defaultBacktestSettings).map(([k,v])=>[k,String(v)])) as Record<keyof BacktestSettings,string>);
  const [result,setResult]=useState<BacktestResult|null>(null);
  const [error,setError]=useState("");
  const [running,setRunning]=useState(false);
  const lock=useRef(false);
  const disabled=!enabled||busy||running;
  function edit(key:keyof BacktestSettings,value:string){
    setValues(p=>({...p,[key]:value}));setResult(null);setError("");
  }
  async function run(){
    if(disabled||lock.current)return;
    lock.current=true;setRunning(true);setError("");setResult(null);
    try{
      if(Object.values(values).some(v=>!v.trim()))throw new Error("Complete all simulation inputs.");
      const cfg=validateBacktestSettings(Object.fromEntries(Object.entries(values).map(([k,v])=>[k,Number(v)])) as BacktestSettings,strategy.direction);
      const raw=await fetchStrategyCandles(strategy,strategy.market,limit,p=>sdk.fetchOhlcv(p));
      const now=Date.now();
      setResult(runBacktest(raw[strategy.timeframe],strategy,cfg,now,higherCandles(strategy,raw,now)));
    }catch(e){setError(e instanceof Error?e.message.slice(0,200):"Backtest unavailable.");}
    finally{lock.current=false;setRunning(false);}
  }
  const metrics=result?[
    {label:"Net PnL",value:signed(result.netPnl)+" USD",color:tone(result.netPnl)},
    {label:"Return",value:signed(result.returnPct)+"%",color:tone(result.returnPct)},
    {label:"Win rate",value:result.winRate===null?"—":fmt(result.winRate)+"%"},
    {label:"Max close drawdown",value:fmt(result.maxDrawdownPct)+"%"},
    {label:"Trades",value:String(result.trades.length)},
    {label:"Profit factor",value:result.profitFactor===null?(result.netPnl>0?"No losses":"—"):fmt(result.profitFactor)}
  ]:[];
  return <details className="border border-zinc-800 bg-[#0d1015] rounded-sm">
    <summary className="cursor-pointer p-4 text-sm font-bold text-white focus-visible:outline-cyan-500">
      Backtest <span className="ml-2 text-[10px] font-normal text-cyan-300">SIMULATION · {strategy.market} {strategy.timeframe}</span>
    </summary>
    <div className="px-4 pb-4 space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {labels.slice(0,8).map(f=><label className="text-[10px] text-zinc-400" key={f.key}>{f.label}<input className={input} type="number" step={f.step} min={f.min} max={f.key==="targetPct"&&strategy.direction==="SHORT"?99:f.max} value={values[f.key]} onChange={e=>edit(f.key,e.target.value)} disabled={disabled}/></label>)}
      </div>
      <details className="text-[10px] text-zinc-400"><summary className="cursor-pointer text-cyan-200">Position management</summary><div className="grid grid-cols-2 gap-2 mt-2">{labels.slice(8).map(f=><label className="text-[10px] text-zinc-400" key={f.key}>{f.label}<input className={input} type="number" step={f.step} min={f.min} max={f.key==="targetPct"&&strategy.direction==="SHORT"?99:f.max} value={values[f.key]} onChange={e=>edit(f.key,e.target.value)} disabled={disabled}/></label>)}</div><p className="mt-2">0 = off. Updates at close for the next bar; break-even excludes costs.</p></details>
      <p className="text-[10px] text-zinc-400">Editable simulation assumptions, not live GMX fees. {limit} candles requested · 100 bps = 1%.</p>
      <button className="w-full border border-cyan-700 bg-cyan-950/30 px-3 py-2 text-[10px] font-bold tracking-wider text-cyan-200 hover:border-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed" disabled={disabled} onClick={run}>{running?"RUNNING…":"RUN BACKTEST"}</button>
      {error&&<p role="alert" className="text-[11px] text-red-300">{error}</p>}
      {result&&<div className="space-y-3" aria-live="polite">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-3 border-y border-zinc-800 py-3">
          {metrics.map(m=><div key={m.label}><div className="text-[10px] text-zinc-400">{m.label}</div><div className={"text-lg font-bold "+(m.color??"text-white")}>{m.value}</div></div>)}
        </div>
        <EquityChart result={result}/>
        <p className="text-[10px] text-zinc-400">{result.received} received · {result.completed} completed · {result.evaluated} evaluated · {result.signals} matches · ${fmt(result.fees)} modeled nominal fees{result.skippedCapital>0?" · "+result.skippedCapital+" insufficient capital skips":""}</p>
        {result.trades.length===0&&<p className="text-[11px] text-amber-300">No completed simulated trades for these rules, settings and history.</p>}
        {!!result.trades.length&&<details className="text-xs">
          <summary className="cursor-pointer text-cyan-300">Trade history ({result.trades.length})</summary>
          <div className="max-h-64 overflow-auto mt-2"><table className="w-full text-[10px] text-left whitespace-nowrap">
            <thead className="sticky top-0 bg-[#0d1015] text-zinc-400"><tr>{["Entry","Exit bar","Entry $","Exit $","Reason","PnL $"].map(k=><th key={k} className="p-2 font-normal">{k}</th>)}</tr></thead>
            <tbody>{result.trades.slice().reverse().map(t=><tr key={t.entryAt} className="border-t border-zinc-800"><td className="p-2">{new Date(t.entryAt).toLocaleString()}</td><td className="p-2">{new Date(t.exitBar).toLocaleString()}</td><td className="p-2">{fmt(t.entryPrice)}</td><td className="p-2">{fmt(t.exitPrice)}</td><td className="p-2">{t.reason}</td><td className={"p-2 "+tone(t.netPnl)}>{signed(t.netPnl)}</td></tr>)}</tbody>
          </table></div>
        </details>}
      </div>}
      <details className="text-[10px] text-zinc-400">
        <summary className="cursor-pointer">Simulation assumptions & limitations</summary>
        <p className="mt-2 leading-relaxed">GMX Sepolia-configured OHLC only. Closed signals enter next candle open; one fixed-margin position at a time. Stop/target distances use entry fill price. Break-even moves stop to gross entry when the configured favorable close move is reached; fees/slippage still apply. Trailing activates after a favorable close move of its distance, then tightens only at completed closes for subsequent bars. Neither loosens the stop. Same-bar ambiguity favors the stop; adverse gaps fill at open, favorable gaps at target. Exit at max holding bars or end of history. Fees and adverse slippage modeled per side; drawdown sampled at candle close. Margin exhaustion is an isolated collateral-loss proxy, not GMX liquidation. No funding, borrowing, keeper/gas fees, liquidity/market impact or actual fills. Historical performance does not predict future returns.</p>
      </details>
      <p className="text-[10px] text-amber-300">Research only · no orders or wallet actions. Funding, gas and actual GMX liquidation not modeled.</p>
    </div>
  </details>;
}

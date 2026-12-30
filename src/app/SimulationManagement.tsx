"use client";
import {defaultBacktestSettings,type BacktestSettings} from "./backtest";
export type SimulationFields=Record<string,string>;
export const simulationFields=():SimulationFields=>Object.fromEntries(Object.entries(defaultBacktestSettings).map(([k,v])=>[k,String(v)]));
export function parseSimulationFields(values:SimulationFields):BacktestSettings{
  if(Object.values(values).some(v=>!v.trim()))throw Error("Complete all simulation inputs.");
  return Object.fromEntries(Object.entries(values).map(([k,v])=>[k,k==="entryMode"?v:Number(v)])) as BacktestSettings;
}
const input="mt-1 w-full border border-zinc-700 bg-[#07090c] px-2 py-2 text-xs text-white focus:border-cyan-500 outline-none";
export default function SimulationManagement({values,edit,disabled}:{values:SimulationFields;edit:(key:string,value:string)=>void;disabled:boolean}){
  const field=(key:string,label:string,min:number,max:number,step:number)=><label key={key} className="text-[10px] text-zinc-400">{label}<input className={input} type="number" step={step} min={min} max={max} value={values[key]} onChange={e=>edit(key,e.target.value)} disabled={disabled}/></label>;
  return <details className="text-[10px] text-zinc-400"><summary className="cursor-pointer text-cyan-200">Position management</summary>
    <div className="grid grid-cols-2 gap-2 mt-2">
      {field("breakEvenAfterPct","Break-even after (%)",0,90,.1)}
      {field("trailPct","Trailing distance (%)",0,90,.1)}
      {field("partialTargetPct","Partial TP move (%)",0,500,.1)}
      {field("partialClosePct","Close size at partial (%)",1,99,1)}
    </div>
    <p className="mt-2">0 = off. Partial TP must precede final TP. Break-even excludes costs; stop changes apply next bar.</p>
    <label className="block mt-3">Entry mode<select className={input} value={values.entryMode} disabled={disabled} onChange={e=>edit("entryMode",e.target.value)}><option value="SINGLE">Single entry</option><option value="DCA">DCA · time ladder</option><option value="GRID">Grid · directional price ladder</option></select></label>
    {values.entryMode!=="SINGLE"&&<><div className="grid grid-cols-2 gap-2 mt-2">{field("entryCount","Total entry tranches",2,5,1)}{values.entryMode==="DCA"?field("entryIntervalBars","Minimum bars between buys/sells",1,100,1):field("gridStepPct","Adverse move per level (%)",.01,30,.1)}</div><p className="mt-2">Total collateral is split equally across the ladder. Adds use a future open; no new adds after partial exit. Grid is directional, not resting limit orders.</p></>}
  </details>;
}

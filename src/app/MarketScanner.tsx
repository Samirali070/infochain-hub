"use client";
import {useEffect,useRef,useState} from "react";
import {sdk} from "./gmx";
import {assessStrategy,closedCandles,fetchStrategyCandles,higherCandles,frameMs,type Strategy} from "./strategyEngine";
import {discoverScanSymbols,scanMarketBatch,scanStatus,MAX_SCAN_MARKETS,SCAN_LIMITS,type ScanLimit,type ScanRow} from "./marketScanner";

const panel="border border-zinc-800 bg-[#0d1015] p-4 space-y-3";
const button="border border-zinc-700 px-3 py-2 text-[10px] font-bold tracking-wider hover:border-cyan-500 disabled:opacity-40 disabled:cursor-not-allowed";
const primary=button+" border-cyan-700 text-cyan-200 bg-cyan-950/30";
const fmt=(n:number|null)=>n===null?"—":n.toLocaleString("en-US",{maximumFractionDigits:2});
type ScanSummary={
  latest:ReturnType<typeof assessStrategy>["latest"];
  matches:number; evaluated:number; received:number; scannedAt:number;
};

export default function MarketScanner({strategy,enabled,busy:parentBusy,limit,onLimitChange}:{strategy:Strategy;enabled:boolean;busy:boolean;limit:ScanLimit;onLimitChange:(v:ScanLimit)=>void}){
  const [universe,setUniverse]=useState<string[]>([]);
  const [selected,setSelected]=useState<string[]>([]);
  const [rows,setRows]=useState<ScanRow<ScanSummary>[]>([]);
  const [expanded,setExpanded]=useState<string|null>(null);
  const [busy,setBusy]=useState<"markets"|"scan"|null>(null);
  const [error,setError]=useState("");
  const [clock,setClock]=useState(Date.now);
  const lock=useRef(false);
  useEffect(()=>{const timer=setInterval(()=>setClock(Date.now()),5000);return()=>clearInterval(timer);},[]);
  const disabled=!enabled||parentBusy||!!busy;
  function resetResults(){setRows([]);setExpanded(null);setError("");}
  async function loadMarkets(){
    if(disabled||lock.current)return;
    lock.current=true;setBusy("markets");resetResults();setUniverse([]);setSelected([]);
    try{
      const names=discoverScanSymbols(await sdk.fetchMarkets());
      if(!names.length)throw new Error("No unambiguous listed USD perpetual markets returned by GMX.");
      setUniverse(names);
      setSelected([strategy.market,"BTC","ETH","LINK"].filter((s,i,a)=>names.includes(s)&&a.indexOf(s)===i));
    }catch(e){setError(e instanceof Error?e.message:"GMX market discovery failed.");}
    finally{lock.current=false;setBusy(null);}
  }
  function toggle(symbol:string){
    resetResults();
    setSelected(prev=>prev.includes(symbol)?prev.filter(s=>s!==symbol):prev.length<MAX_SCAN_MARKETS?[...prev,symbol]:prev);
  }
  async function scan(){
    if(disabled||lock.current||!selected.length||selected.some(s=>!universe.includes(s)))return;
    lock.current=true;setBusy("scan");resetResults();
    try{
      const results=await scanMarketBatch(selected,limit,async(symbol,depth)=>{
        const raw=await fetchStrategyCandles(strategy,symbol,depth,p=>sdk.fetchOhlcv(p));
        const scannedAt=Date.now();
        const result=assessStrategy(strategy,closedCandles(raw[strategy.timeframe],strategy.timeframe,scannedAt),higherCandles(strategy,raw,scannedAt));
        return {latest:result.latest,matches:result.matches,evaluated:result.history.length,received:(raw[strategy.timeframe] as unknown[]).length,scannedAt};
      });
      setRows(results);
    }catch(e){setError(e instanceof Error?e.message:"Market scan failed.");}
    finally{lock.current=false;setBusy(null);}
  }
  const status=(r:ScanRow<ScanSummary>)=>r.ok?scanStatus(r.value.latest,frameMs[strategy.timeframe],Math.max(clock,Date.now())):"UNAVAILABLE";
  const matched=rows.filter(r=>status(r)==="MATCH").length;
  return <section className={panel}>
    <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-bold text-white">GMX market scanner</h2><span className="text-[10px] text-cyan-300">RESEARCH ONLY</span></div>
    <p className="text-[11px] text-zinc-400">Apply the compiled {strategy.direction} rules across listed USD perpetual markets on the Sepolia-configured GMX API. This does not change the order market.</p>
    <div className="flex flex-wrap items-end gap-2">
      <button className={button} disabled={disabled} onClick={loadMarkets}>{busy==="markets"?"LOADING MARKETS…":universe.length?"REFRESH MARKET LIST":"LOAD GMX MARKETS"}</button>
      <label className="text-[10px] text-zinc-400 flex-1 min-w-32">REQUESTED CANDLES<select disabled={disabled} value={limit} onChange={e=>{resetResults();onLimitChange(Number(e.target.value) as ScanLimit);}} className="block w-full mt-1 border border-zinc-700 bg-[#07090c] px-2 py-2 text-white">{SCAN_LIMITS.map(n=><option key={n} value={n}>{n}</option>)}</select></label>
    </div>
    {universe.length>0&&<>
      <div className="flex justify-between gap-2 text-[10px] text-zinc-400"><span>{universe.length} discovered · {selected.length}/{MAX_SCAN_MARKETS} selected</span><span>{strategy.timeframe} candles</span></div>
      <div className="flex flex-wrap gap-1 max-h-36 overflow-y-auto">{universe.map(symbol=><button type="button" key={symbol} aria-pressed={selected.includes(symbol)} disabled={disabled||(!selected.includes(symbol)&&selected.length>=MAX_SCAN_MARKETS)} onClick={()=>toggle(symbol)} className={button+(selected.includes(symbol)?" border-cyan-700 bg-cyan-950/40 text-cyan-200":" text-zinc-400")}>{symbol}</button>)}</div>
      <button className={primary+" w-full"} disabled={disabled||!selected.length} onClick={scan}>{busy==="scan"?"SCANNING SELECTED MARKETS…":`SCAN ${selected.length} MARKET${selected.length===1?"":"S"}`}</button>
    </>}
    {error&&<p role="alert" className="text-[11px] text-red-300 break-words">{error}</p>}
    {rows.length>0&&<>
      <div className="grid grid-cols-3 gap-2 text-[10px]">{[["CURRENT MATCHES",matched],["RESPONDED",rows.filter(r=>r.ok).length],["UNAVAILABLE",rows.filter(r=>!r.ok).length]].map(([k,v])=><div key={k} className="border border-zinc-800 p-2 text-zinc-400">{k}<span className="block mt-1 text-lg text-white font-bold">{v}</span></div>)}</div>
      <div className="overflow-x-auto"><table className="w-full text-[11px] whitespace-nowrap text-left"><thead className="text-[9px] text-zinc-400"><tr className="border-b border-zinc-800"><th className="p-2">MARKET</th><th className="p-2">LATEST</th><th className="p-2">CLOSE</th><th className="p-2">MATCHED / EVALUATED</th><th className="p-2">RECEIVED</th></tr></thead><tbody>
        {rows.map(r=><tr key={r.symbol} className="border-b border-zinc-800"><td className="p-2"><button onClick={()=>setExpanded(expanded===r.symbol?null:r.symbol)} aria-expanded={expanded===r.symbol} className="text-cyan-200 underline decoration-zinc-600 underline-offset-2">{r.symbol}-USD</button></td><td className={"p-2 font-bold "+(status(r)==="MATCH"?"text-emerald-300":status(r)==="UNAVAILABLE"?"text-red-300":"text-amber-300")}>{status(r)}</td><td className="p-2">{r.ok?fmt(r.value.latest.close):"—"}</td><td className="p-2">{r.ok?`${r.value.matches} / ${r.value.evaluated}`:"—"}</td><td className="p-2">{r.ok?r.value.received:"—"}</td></tr>)}
      </tbody></table></div>
      {rows.filter(r=>r.symbol===expanded).map(r=><div key={r.symbol} className="border border-zinc-800 bg-[#07090c] p-3 text-[11px] space-y-2"><div className="font-bold text-white">{r.symbol}-USD · {status(r)}</div>{r.ok?<><p className="text-zinc-400">Last closed interval ended {new Date(r.value.latest.timestamp+frameMs[strategy.timeframe]).toLocaleString()} · scanned {new Date(r.value.scannedAt).toLocaleTimeString()}</p>{r.value.latest.checks.map((c,i)=><div key={i} className="flex justify-between gap-2 text-zinc-300"><span>{c.condition.indicator==="EVERY_BAR"?"Every completed candle":`${c.condition.timeframe?c.condition.timeframe+" · ":""}${c.condition.indicator}(${c.condition.period}) ${c.condition.operator.replaceAll("_"," ")} ${c.condition.threshold} · ${fmt(c.current)}`}</span><span className={c.passed?"text-emerald-300":"text-amber-300"}>{c.passed?"MATCH":"WAIT"}</span></div>)}</>:<p className="text-red-300">{r.error}</p>}</div>)}
      <p className="text-[10px] text-zinc-400">Requested history is not guaranteed by the provider. Evaluated bars exclude indicator warm-up and the newest returned candle. A historical match is not a return or trade. No automatic orders.</p>
    </>}
  </section>;
}

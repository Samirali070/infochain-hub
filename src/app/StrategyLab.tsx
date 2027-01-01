"use client";
import { useEffect, useRef, useState } from "react";
import MarketScanner from "./MarketScanner";
import BacktestPanel from "./BacktestPanel";
import SavedStrategies from "./SavedStrategies";
import type { SavedStrategy } from "./savedStrategy";
import { SCAN_LIMITS, type ScanLimit } from "./marketScanner";
import { sdk, reviewAiPerp, approveAiCollateral, submitAiPerp, type AiPerpReview } from "./gmx";
import { GEMINI_MODEL, localProposalChecks, type ProposalPolicy } from "./aiIntent";
import { strategyEntry, allowedSlippage } from "./orderSettings";
import { isFreshQuote } from "./aiReview";
import { assessStrategy, closedCandles, fetchStrategyCandles, higherCandles, frameMs, requireCurrentSignal, parseStrategyProposal, parseManualStrategy, type StrategyProposal, type Strategy } from "./strategyEngine";

const examples=[
  {name:"RSI recovery",prompt:"BTC long signal on 4h candles when RSI(14) crosses above 30 AND close is above EMA(50)."},
  {name:"RSI rejection",prompt:"ETH short signal on 1h candles when RSI(14) crosses below 70 AND close is below EMA(20)."},
  {name:"Momentum filter",prompt:"BTC long signal on 1d candles when close change over 1 candle is above 2% AND RSI(14) is below 70."},
  {name:"Every candle",prompt:"BTC long signal every 15m candle, paper entry at the next future open when flat."},
  {name:"Multi-timeframe",prompt:"BTC long on 15m candles when 15m RSI(14) crosses above 30 AND 4h close is above 4h EMA(50)."},
  {name:"Breakout",prompt:"BTC long signal on 1h candles when close is above the highest high of the preceding 20 candles."},
  {name:"MACD / SMA",prompt:"ETH long signal on 4h candles when MACD histogram (12/26/9) crosses above zero OR close crosses above SMA(50)."}
];
const panel="border border-zinc-800 bg-[#0d1015]";
const button="border border-zinc-700 px-3 py-2 text-[10px] font-bold tracking-wider hover:border-cyan-500 disabled:opacity-40 disabled:cursor-not-allowed";
const primary=button+" border-cyan-700 text-cyan-200 bg-cyan-950/30";
const fmt=(n:number|null)=>n===null?"—":n.toLocaleString("en-US",{maximumFractionDigits:2});
const describe=(c:Strategy["conditions"][number])=>{
  if(c.indicator==="EVERY_BAR")return "Every completed candle · next eligible future open in paper";
  const labels={PRICE_LEVEL:"CLOSE USD",CLOSE_VS_PRIOR_HIGH:"CLOSE − PRIOR HIGH",CLOSE_VS_PRIOR_LOW:"CLOSE − PRIOR LOW",RSI:"RSI",PRICE_VS_EMA:"CLOSE − EMA",PRICE_VS_SMA:"CLOSE − SMA",CHANGE_PCT:"CHANGE %",BB_PERCENT_B:"BB %B (2σ)",MACD_HIST:"MACD HIST",ATR_PCT:"ATR %"};
  return `${c.timeframe?c.timeframe+" · ":""}${labels[c.indicator]}(${c.indicator==="MACD_HIST"?"12/26/9":c.period}) ${c.operator.replaceAll("_"," ")} ${c.threshold}`;
};

type Assessment=ReturnType<typeof assessStrategy>;
function SignalChart({result}:{result:Assessment}){
  const rows=result.history.slice(-100);
  const lo=Math.min(...rows.map(b=>b.close)),hi=Math.max(...rows.map(b=>b.close));
  const coords=rows.map((b,i)=>({x:20+i/Math.max(1,rows.length-1)*680,y:150-(b.close-lo)/(hi-lo||1)*125,...b}));
  return <div className="space-y-2">
    <div className="flex justify-between text-[10px] text-zinc-400"><span>COMPLETED CANDLE CLOSES · LAST {rows.length}</span><span className="text-emerald-300">● MATCH</span></div>
    <svg viewBox="0 0 720 180" className="w-full bg-[#080b10] border border-zinc-800" role="img" aria-label="Historical closing prices with markers where the strategy matched">
      {[25,67,109,150].map(y=><line key={y} x1={20} y1={y} x2={700} y2={y} stroke="#242b35" strokeDasharray="4 5"/>)}
      <polyline points={coords.map(c=>`${c.x},${c.y}`).join(" ")} fill="none" stroke="#67e8f9" strokeWidth="1.8"/>
      {coords.filter(c=>c.matched).map(c=><circle key={c.timestamp} cx={c.x} cy={c.y} r="4" fill="#34d399"><title>{new Date(c.timestamp).toISOString()} close {c.close}</title></circle>)}
    </svg>
    <div className="flex justify-between text-[10px] text-zinc-500"><span>{fmt(lo)} – {fmt(hi)} USD</span><span>{new Date(rows[0].timestamp).toLocaleDateString()} – {new Date(rows.at(-1)!.timestamp).toLocaleDateString()}</span></div>
  </div>;
}
type Draft=ReturnType<typeof strategyEntry>;
type Reviewed=Draft & {quote:AiPerpReview; signal:{timestamp:number;close:number}; serverVerified:boolean};
const numberInput="mt-1 w-full border border-zinc-700 bg-[#07090c] px-2 py-2 text-[12px] text-white outline-none focus:border-cyan-500";
async function scanStrategy(strategy:Strategy,limit:ScanLimit){
  const raw=await fetchStrategyCandles(strategy,strategy.market,limit,p=>sdk.fetchOhlcv(p));
  const now=Date.now();
  return assessStrategy(strategy,closedCandles(raw[strategy.timeframe],strategy.timeframe,now),higherCandles(strategy,raw,now));
}
export default function StrategyLab({initialPrompt,agentName,address,policy,enabled,executionEnabled,budgetSaved,loginRequired,login,refresh,loginBusy}:{initialPrompt?:string;agentName:string;address:string;policy:ProposalPolicy;enabled:boolean;executionEnabled:boolean;budgetSaved:boolean;loginRequired:boolean;login:()=>Promise<void>;refresh:()=>Promise<void>;loginBusy:boolean}){
  const [prompt,setPrompt]=useState(initialPrompt?.trim() ? initialPrompt : examples[0].prompt);
  const [savedId,setSavedId]=useState<string|undefined>();
  const [manual,setManual]=useState(false);
  const [manualText,setManualText]=useState("");
  const [proposal,setProposal]=useState<StrategyProposal|null>(null);
  const [result,setResult]=useState<Assessment|null>(null);
  const [historyLimit,setHistoryLimit]=useState<ScanLimit>(250);
  const [busy,setBusy]=useState<"compile"|"data"|"review"|"approve"|"submit"|null>(null);
  const [error,setError]=useState("");
  const [snapshotAt,setSnapshotAt]=useState<number|null>(null);
  const lock=useRef(false);
  const [fields,setFields]=useState({amount:"",leverage:"",stopLoss:"",slippage:""});
  const [noStop,setNoStop]=useState(false);
  const omitStop=noStop&&!policy.mandatoryStopLoss;
  const [clock,setClock]=useState(Date.now);
  useEffect(()=>{const timer=setInterval(()=>setClock(Date.now()),5000);return ()=>clearInterval(timer);},[]);
  const [review,setReview]=useState<Reviewed|null>(null);
  const [approved,setApproved]=useState(false);
  const [orderError,setOrderError]=useState("");
  const [submitted,setSubmitted]=useState<{hash:string;receiptConfirmed:boolean;journaled:boolean}|null>(null);
  const [attempted,setAttempted]=useState<string[]>([]);
  const latestPolicy=useRef(policy);
  latestPolicy.current=policy;
  function clearReview(){setReview(null);setApproved(false);setOrderError("");}
  function changeHistoryLimit(value:ScanLimit){if(lock.current||!SCAN_LIMITS.includes(value))return;clearReview();setSavedId(undefined);setHistoryLimit(value);setResult(null);setSnapshotAt(null);}
  function editField(key:keyof typeof fields,value:string){setFields(prev=>({...prev,[key]:value}));setSavedId(undefined);clearReview();}

  async function loadSaved(row:SavedStrategy,scan=false){
    if(lock.current||!enabled)return;
    try{
      const parsed=parseStrategyProposal(row.proposal);
      if(!parsed.strategy||!SCAN_LIMITS.includes(row.history_limit))throw new Error("Invalid saved strategy.");
      clearReview();setSavedId(row.id);setError("");setManual(false);setPrompt(row.prompt);setProposal(parsed);setResult(null);setSnapshotAt(null);
      setHistoryLimit(row.history_limit);
      const {noStop,...draftFields}=row.settings;
      setFields(draftFields);setNoStop(noStop);
      if(scan){
        lock.current=true;setBusy("data");
        try{setResult(await scanStrategy(parsed.strategy,row.history_limit));setSnapshotAt(Date.now());}
        catch(e){setError(e instanceof Error?e.message:"Current signal unavailable.");}
        finally{lock.current=false;setBusy(null);}
      }
    }catch{setError("Saved strategy could not be loaded.");}
  }
  function edit(value:string){setSavedId(undefined);clearReview();setPrompt(value);setProposal(null);setResult(null);setSnapshotAt(null);setError("");}
  function toggleManual(){
    if(lock.current)return;
    if(!manual)setManualText(JSON.stringify(proposal?.strategy??{market:"BTC",timeframe:"1h",direction:"LONG",logic:"AND",conditions:[{indicator:"RSI",period:14,operator:"CROSS_ABOVE",threshold:30}]},null,2));
    setManual(!manual);
  }
  function applyManual(){
    if(lock.current||!enabled)return;
    setSavedId(undefined);clearReview();setProposal(null);setResult(null);setSnapshotAt(null);setError("");
    try{const parsed=parseManualStrategy(manualText);setProposal(parsed);setPrompt(JSON.stringify(parsed.strategy));}
    catch(e){setError(e instanceof Error?e.message:"Invalid strategy JSON.");}
  }
  async function compile(){
    if(!enabled||lock.current||!prompt.trim())return;
    lock.current=true;setSavedId(undefined);clearReview();setBusy("compile");setError("");setProposal(null);setResult(null);setSnapshotAt(null);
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
    lock.current=true;clearReview();setBusy("data");setResult(null);setSnapshotAt(null);setError("");
    try{
      setResult(await scanStrategy(strategy,historyLimit));setSnapshotAt(Date.now());
    }catch(e){setError(e instanceof Error?e.message:"Candle data unavailable.");}
    finally{lock.current=false;setBusy(null);}
  }
  const strategy=proposal?.strategy;
  let draft:Draft|null=null, draftError="";
  if(strategy){
    try{
      const values=Object.fromEntries(Object.entries(fields).filter(([key,value])=>value.trim()&&!(key==="stopLoss"&&omitStop)).map(([key,value])=>[key,Number(value)]));
      draft=strategyEntry(strategy,values,policy.maxSlippage,omitStop);
    }catch(e){draftError=e instanceof Error?e.message:"Invalid order settings.";}
  }
  const checks=draft?[...localProposalChecks(draft.intent,policy),{label:"Selected slippage within guardrail cap",passed:allowedSlippage(draft.slippage,policy.maxSlippage)}]:[];
  let currentMatch=false;
  try{if(strategy&&result){requireCurrentSignal(strategy,result.latest,Math.max(clock,Date.now()));currentMatch=true;}}catch{}
  const signalKey=strategy&&result?`${strategy.market}:${strategy.direction}:${strategy.timeframe}:${result.latest.timestamp}`:"";
  const alreadyAttempted=attempted.includes(signalKey);
  const canReview=!!draft&&!!result&&currentMatch&&!alreadyAttempted&&checks.every(c=>c.passed)&&enabled;
  const reviewMatches=!!review&&!!draft&&JSON.stringify(review.intent)===JSON.stringify(draft.intent)&&review.slippage===draft.slippage;
  const canApprove=canReview&&reviewMatches&&!!review&&review.serverVerified&&budgetSaved&&isFreshQuote(review.quote.stamp,Math.max(clock,Date.now()))&&isFreshQuote(review.quote.checkedAt,Math.max(clock,Date.now()))&&executionEnabled;

  async function verifySignal(s:Strategy,expected:{timestamp:number;close:number},d:Draft){
    const p=latestPolicy.current;
    if(localProposalChecks(d.intent,p).some(c=>!c.passed)||!allowedSlippage(d.slippage,p.maxSlippage))throw new Error("Current guardrails block the order.");
    const fresh=await scanStrategy(s,historyLimit);
    requireCurrentSignal(s,fresh.latest,Date.now(),expected);
  }
  async function reviewOrder(){
    if(!canReview||!strategy||!result||!draft||lock.current)return;
    const d=draft, s=strategy, expected={timestamp:result.latest.timestamp,close:result.latest.close};
    lock.current=true;clearReview();setBusy("review");
    try{
      await verifySignal(s,expected,d);
      if(budgetSaved){
        const res=await fetch("/api/ai/budget",{method:"POST",headers:{"Content-Type":"application/json","x-infochain-wallet":address},body:JSON.stringify({mode:"check",intent:d.intent,slippage:d.slippage,signalKey,strategyId:savedId,signal:{strategy:s,historyLimit,close:expected.close}}),signal:AbortSignal.timeout(30000)});
        const data=await res.json();
        if(!res.ok||data.ok!==true||data.reviewOnly!==true)throw Error(typeof data.error==="string"?data.error:"Server preflight unavailable.");
      }
      const quote=await reviewAiPerp(address,d.intent,{...latestPolicy.current,maxSlippage:d.slippage});
      requireCurrentSignal(s,result.latest,Date.now(),expected);
      setReview({...d,quote,signal:expected,serverVerified:budgetSaved});
    }catch(e){setOrderError(e instanceof Error?e.message:"Live review failed.");}
    finally{lock.current=false;setBusy(null);}
  }
  async function execute(){
    if(!canApprove||!approved||!review||!strategy||lock.current)return;
    const r=review,s=strategy;
    const kind=r.quote.allowanceReady?"submit":"approve";
    lock.current=true;setBusy(kind);setOrderError("");
    try{
      const verify=()=>verifySignal(s,r.signal,r);
      const p={...latestPolicy.current,maxSlippage:r.slippage};
      if(kind==="approve"){
        await approveAiCollateral(address,r.intent,p,verify);
        clearReview();setOrderError("Collateral approval completed. Check live guardrails again before submitting.");
      }else{
        await verify();
        setAttempted(prev=>[...prev,signalKey]);
        const sent=await submitAiPerp(address,r.intent,p,r.quote,verify,signalKey,{strategy:s,historyLimit,close:r.signal.close},savedId);
        setSubmitted(sent);clearReview();
      }
    }catch(e){clearReview();setOrderError(e instanceof Error?e.message:"Wallet action failed. Check transaction history before retrying.");}
    finally{lock.current=false;setBusy(null);await refresh();}
  }
  return <div className="grid gap-3 lg:grid-cols-5 items-start">
    <div className={panel+" lg:col-span-2 rounded-md p-4 space-y-3"}>
      <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-bold text-white">Strategy instructions</h2><button className={button} aria-pressed={manual} disabled={!!busy} onClick={toggleManual}>{manual?"AI PROMPT":"ADVANCED"}</button></div><p className="text-[10px] text-zinc-400">{savedId?"Saved strategy loaded · journal attribution enabled":`Draft from ${agentName} · edits are not saved`}</p>
      {!manual&&<><div className="flex flex-wrap gap-1">{examples.map(x=><button key={x.name} disabled={!!busy} onClick={()=>edit(x.prompt)} className={button}>{x.name}</button>)}</div>
      <label className="block text-[10px] text-zinc-400">SIGNAL RULES<textarea rows={4} maxLength={2000} disabled={!!busy} value={prompt} onChange={e=>edit(e.target.value)} className="mt-1 w-full resize-y border border-zinc-700 bg-[#07090c] p-3 text-[12px] leading-relaxed text-white outline-none focus:border-cyan-500"/></label>
      </>}
      {manual&&<label className="block text-[10px] text-zinc-400">STRATEGY JSON<textarea rows={12} maxLength={4000} spellCheck={false} disabled={!!busy} value={manualText} onChange={e=>{setManualText(e.target.value);setSavedId(undefined);clearReview();setProposal(null);setResult(null);setSnapshotAt(null);setError("");}} className="mt-1 w-full resize-y border border-zinc-700 bg-[#07090c] p-3 text-xs text-white outline-none focus:border-cyan-500"/><span className="block mt-1">Validated rules only · no executable code or Gemini call.</span></label>}
      <details className="text-[11px] text-zinc-400"><summary className="cursor-pointer text-cyan-200">Supported rules</summary><p className="mt-2">BTC, ETH, LINK for order review · 15m / 1h / 4h / 1d · up to 5 AND or OR rules across up to 3 timeframes (completed candles only). RSI, EMA, SMA, change %, MACD, Bollinger %B, ATR %, price levels, prior high/low breakouts and every-candle signals. Set trade parameters below.</p></details>
      {loginRequired&&<button className={button+" w-full"} disabled={loginBusy||!!busy} onClick={login}>LOG IN WITH WALLET</button>}
      <button className={primary+" w-full"} disabled={!!busy||!enabled||!(manual?manualText:prompt).trim()} onClick={manual?applyManual:compile}>{manual?"VALIDATE & APPLY RULES":busy==="compile"?"COMPILING…":"COMPILE STRATEGY"}</button>
      {!enabled&&<><p className="text-[11px] text-amber-300">Connect the authorized Sepolia owner wallet and enable the preview provider.</p><button className={button+" w-full"} disabled={loginBusy||!!busy} onClick={refresh}>CHECK PROVIDER STATUS</button></>}
      {error&&<p role="alert" className="text-[11px] text-red-300 break-words">{error}</p>}
      <div className="border-t border-zinc-800 pt-3 space-y-3">
        <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-bold text-white">Order settings</h2><span className="text-[10px] text-cyan-300">GMX PERP</span></div>
        <p className="text-[10px] text-zinc-400">Market and side follow the compiled rules.</p>
        <div className="grid grid-cols-2 gap-2">
          {([["amount","COLLATERAL (USDC)","Enter amount"],["leverage","LEVERAGE (x)","Enter leverage"],["stopLoss","STOP LOSS (USD)","Enter price"],["slippage","MAX SLIPPAGE (%)",String(policy.maxSlippage)]] as [keyof typeof fields,string,string][]).map(([key,title,placeholder])=><label key={key} className="text-[10px] text-zinc-400">{title}<input type="number" step="0.01" min={key==="slippage"?0:key==="leverage"?1:0.01} max={key==="slippage"?Math.min(policy.maxSlippage,5):key==="leverage"?Math.min(policy.maxLeverage,10):1000000} className={numberInput} value={fields[key]} placeholder={placeholder} disabled={!!busy||(key==="stopLoss"&&omitStop)} onChange={e=>editField(key,e.target.value)}/></label>)}
        </div>
        {!policy.mandatoryStopLoss&&<label className="flex items-center gap-2 text-[10px] text-zinc-400"><input type="checkbox" checked={noStop} disabled={!!busy} onChange={e=>{setSavedId(undefined);setNoStop(e.target.checked);clearReview();}}/> Explicitly omit stop loss</label>}
        <p className="text-[10px] text-zinc-400">Caps: {policy.maxTrade} USDC · {policy.maxLeverage}x · {policy.maxSlippage}% slippage. Blank slippage uses the configured cap.</p>
      </div>
      <SavedStrategies key={address} address={address} enabled={enabled} busy={!!busy} draft={strategy&&proposal?{prompt,proposal,history_limit:historyLimit,settings:{...fields,noStop}}:null} onLoad={row=>void loadSaved(row)} onReview={row=>void loadSaved(row,true)}/>
    </div>
    <div className="lg:col-span-3 space-y-3">
      <div className={panel+" p-4 space-y-3"}>
        <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-bold text-white">Compiled rules</h2><span className="text-[10px] text-cyan-300">SIGNAL RULES</span></div>
        {!proposal?<p className="text-[11px] text-zinc-500">Compile instructions to inspect the exact signal rules.</p>:strategy?<details className="text-[11px] text-zinc-400"><summary className="cursor-pointer">Rule interpretation</summary><p className="mt-2">{proposal.reason}</p></details>:<p className="text-[11px] text-zinc-300">{proposal.reason}</p>}
        {strategy&&<>
          <div className="grid grid-cols-3 gap-2">{[["MARKET",strategy.market+"-USD"],["TIMEFRAME",strategy.timeframe],["SIGNAL SIDE",strategy.direction]].map(([k,v])=><div key={k} className="border-l border-zinc-800 pl-3"><div className="text-[10px] text-zinc-400">{k}</div><div className="text-base font-bold text-white">{v}</div></div>)}</div>
          {strategy.conditions.some(c=>c.indicator==="EVERY_BAR")&&<p className="text-[11px] text-amber-300">Recurring signal only. Paper queues a future open when flat; manual live review requires approval. Exact opening fills are not guaranteed.</p>}
          {strategy.conditions.map((c,i)=><div key={i} className="border-b border-zinc-800 py-2 text-[11px] text-zinc-300">{i>0&&<span className="text-cyan-300 mr-2">{strategy.logic??"AND"}</span>}{describe(c)}</div>)}
          <p className="text-[10px] text-zinc-400">{historyLimit} requested candles · change depth in scanner</p>
          <button className={primary+" w-full"} disabled={!!busy||!enabled} onClick={evaluate}>{busy==="data"?"LOADING CANDLES…":result?"REFRESH SIGNAL SNAPSHOT":"EVALUATE ON GMX CANDLES"}</button>
        </>}
      </div>
      {strategy&&<BacktestPanel key={address+JSON.stringify(strategy)+historyLimit} strategy={strategy} limit={historyLimit} enabled={enabled} busy={!!busy}/>}
      {strategy&&<MarketScanner key={JSON.stringify(strategy)} strategy={strategy} enabled={enabled} busy={!!busy} limit={historyLimit} onLimitChange={changeHistoryLimit}/>}
      {result&&strategy&&<div className={panel+" p-4 space-y-3"}>
        <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-bold text-white">Signal snapshot</h2><span className={`text-[11px] font-bold ${result.latest.matched?"text-emerald-300":"text-amber-300"}`}>{result.latest.matched?"RULES MATCHED":"WAIT · NO MATCH"}</span></div>
        <div className="grid grid-cols-3 gap-2">{[["CLOSE",fmt(result.latest.close)+" USD"],["MATCHED BARS",String(result.matches)],["EVALUATED BARS",String(result.history.length)]].map(([key,v])=><div key={key} className="border border-zinc-800 p-3"><div className="text-[9px] text-zinc-400">{key}</div><div className="text-base font-bold text-white">{v}</div></div>)}</div>
        {result.latest.checks.map((c,i)=><div key={i} className="flex justify-between gap-2 text-[11px] border-b border-zinc-800 pb-2"><span className="text-zinc-300">{describe(c.condition)}<span className="block text-zinc-500">Previous {fmt(c.previous)} · Current {fmt(c.current)}</span></span><span className={c.passed?"text-emerald-300":"text-amber-300"}>{c.passed?"MATCH":"WAIT"}</span></div>)}
        <SignalChart result={result}/>
        <p className="text-[10px] text-zinc-400">GMX Sepolia-configured SDK candle data · last evaluated interval ended {new Date(result.latest.timestamp+frameMs[strategy.timeframe]).toLocaleString()} · snapshot {snapshotAt?new Date(snapshotAt).toLocaleTimeString():"—"}. Newest returned bar excluded conservatively. This is a historical signal scan, not fills, returns, live guardrails or a backtest. This workspace snapshot refreshes manually; saved strategies have a separate monitor.</p>
      </div>}
      <div className={panel+" p-4 space-y-3"}>
        <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-bold text-white">Signal order & guardrails</h2><span className={currentMatch?"text-[10px] text-emerald-300":"text-[10px] text-amber-300"}>{currentMatch?"CURRENT MATCH":"AWAITING CURRENT MATCH"}</span></div>
        {draft?<div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{[["MARKET",draft.intent.pair],["SIDE",draft.intent.side],["NOTIONAL",fmt(draft.intent.collateral_usdc*draft.intent.leverage)+" USD"],["COLLATERAL",fmt(draft.intent.collateral_usdc)+" USDC"],["STOP LOSS",draft.intent.stop_loss===null?"None":fmt(draft.intent.stop_loss)+" USD"],["MAX SLIPPAGE",draft.slippage+"%"]].map(([k,v])=><div key={k} className="border border-zinc-800 bg-[#07090c] p-2"><div className="text-[10px] text-zinc-400">{k}</div><div className="text-sm font-bold text-white">{v}</div></div>)}</div>:<p className="text-[11px] text-zinc-400">{draftError||"Compile a strategy and complete the order settings."}</p>}
        {checks.map(c=><div key={c.label} className="flex justify-between gap-2 text-[11px] border-b border-zinc-800 pb-2"><span className="text-zinc-300">{c.label}</span><span className={c.passed?"text-emerald-300":"text-red-300"}>{c.passed?"PASS":"BLOCK"}</span></div>)}
        {alreadyAttempted&&<p className="text-[11px] text-amber-300">Order already attempted for this signal in this workspace. Check transaction and order history before any retry.</p>}
        <button className={primary+" w-full"} disabled={!canReview||!!busy} onClick={reviewOrder}>{busy==="review"?"RECHECKING SIGNAL AND GMX…":"CHECK SIGNAL & LIVE GUARDRAILS"}</button>
        {review&&reviewMatches&&<div className="border border-cyan-800 p-3 space-y-2 text-[11px]">
          <div className="text-cyan-200 font-bold">LIVE REVIEW SNAPSHOT</div>
          <p className={review.serverVerified?"text-emerald-300":"text-amber-300"}>{review.serverVerified?"Server signal + saved AI limits + on-chain policy: PASS · no reservation made.":"Server preflight not run · save AI limits, then review again."}</p>
          {[["Oracle midpoint",fmt(review.quote.mark)+" USD"],["Entry price bound",fmt(review.quote.priceUsd)+" USD"],["Est. liquidation",review.quote.liquidation===undefined?"Unavailable":fmt(review.quote.liquidation)+" USD"],["Available collateral",fmt(review.quote.balance)+" USDC"],["Initial fees",review.quote.minFee+" ETH + gas"],["Collateral approval",review.quote.allowanceReady?"Ready":"Required"]].map(([k,v])=><div key={k} className="flex justify-between gap-2"><span className="text-zinc-400">{k}</span><span className="text-white">{v}</span></div>)}
          <p className="text-zinc-400">Checked {new Date(review.quote.checkedAt).toLocaleTimeString()} · expires within 60 seconds. GMX may still cancel or fail to execute orders.</p>
        </div>}
        {executionEnabled?<><label className="flex gap-2 items-start text-[11px] text-zinc-300"><input type="checkbox" checked={approved} disabled={!canApprove||!!busy} onChange={e=>setApproved(e.target.checked)}/>I reviewed the exact testnet order. An attempt reserves your AI budget even if the wallet rejects it.</label>
          <button className={primary+" w-full"} disabled={!canApprove||!approved||!!busy} onClick={execute}>{busy==="approve"||busy==="submit"?"WALLET ACTION…":review?.quote.allowanceReady?"APPROVE ORDER IN METAMASK":"APPROVE EXACT COLLATERAL IN METAMASK"}</button></>:<p className="text-[11px] text-amber-300">Review only: wallet execution pilot is disabled. No transaction will be sent.</p>}
        {orderError&&<p role="alert" className="text-[11px] text-red-300 break-words">{orderError}</p>}
        {submitted&&<div role="status" className="border border-cyan-800 bg-cyan-950/25 p-3 text-[11px] text-cyan-100">{submitted.receiptConfirmed?"Order transaction confirmed; keeper execution not verified.":"Submitted; receipt not verified. Check before retrying."}<a href={`https://sepolia.arbiscan.io/tx/${submitted.hash}`} target="_blank" rel="noreferrer" className="block underline mt-2">View transaction ↗</a>{!submitted.journaled&&<p className="text-amber-300">Hash not saved to attempt history. Keep this link; do not retry.</p>}</div>}
        <p className="text-[10px] text-zinc-400">Manual order review only. The saved-strategy monitor records signals but never executes orders. Historical matches are not backtest returns; a current match alone does not establish a safe or profitable trade.</p>
      </div>
    </div>
  </div>;
}

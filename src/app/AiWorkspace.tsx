"use client";
import StrategyLab from "./StrategyLab";
import { allowedSlippage, checkOrderSettings, hasIndicatorRules, parseOrderSettings } from "./orderSettings";
import { useEffect, useRef, useState } from "react";
import { hexlify, toUtf8Bytes } from "ethers";
import { reviewAiPerp, approveAiCollateral, submitAiPerp, type AiPerpReview } from "./gmx";
import { GEMINI_MODEL, localProposalChecks, parseProposal, type AiProposal, type Check, type ProposalMode, type ProposalPolicy } from "./aiIntent";

type Props = {
  agentName: string; initialPrompt: string; initialMode: ProposalMode;
  address: string; chainId: string; policy: ProposalPolicy;
};
type Availability = { configured: boolean; authorized: boolean; model: string; executionEnabled: boolean };
const shell = "border border-zinc-800 bg-[#0d1015]";
const label = "text-[10px] font-bold tracking-[0.14em] text-zinc-400";
const button = "border border-zinc-700 px-3 py-2 text-[10px] font-bold tracking-wider hover:border-cyan-500 disabled:opacity-40 disabled:cursor-not-allowed";
const primary = "border border-cyan-600 bg-cyan-950/40 hover:bg-cyan-900/50 px-4 py-2.5 text-[11px] font-bold tracking-wider text-cyan-200 disabled:opacity-40 disabled:cursor-not-allowed";
const money = (x: number) => "$" + x.toLocaleString("en-US", { maximumFractionDigits: 2 });

export default function AiWorkspace({ agentName, initialPrompt, initialMode, address, chainId, policy }: Props) {
  const [research, setResearch] = useState(false);
  const [labPrompt, setLabPrompt] = useState("");
  const [settings, setSettings] = useState({amount:"", leverage:"", stopLoss:"", slippage:""});
  const [selectedSlippage, setSelectedSlippage] = useState<number | null>(null);
  const [mode, setMode] = useState(initialMode);
  const [prompt, setPrompt] = useState(initialPrompt);
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [proposal, setProposal] = useState<(AiProposal & { model: string; createdAt: number }) | null>(null);
  const [remoteChecks, setRemoteChecks] = useState<Check[]>([]);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [quote, setQuote] = useState<AiPerpReview | null>(null);
  const [submitted, setSubmitted] = useState<{hash:string;receiptConfirmed:boolean} | null>(null);
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const testnet = chainId.toLowerCase() === "0x66eee" && /^0x[0-9a-f]{40}$/i.test(address);

  async function refresh() {
    try {
      const r = await fetch(`/api/ai/proposal?address=${encodeURIComponent(address)}`, { cache: "no-store" });
      if (!r.ok) throw new Error();
      const status = await r.json() as Availability;
      setAvailability(status);
    } catch { setAvailability(null); setError("Could not check AI provider configuration."); }
  }
  useEffect(() => { void refresh(); }, []);
  const clear = () => { setSelectedSlippage(null); setProposal(null); setRemoteChecks([]); setCheckedAt(null); setQuote(null); setSubmitted(null); setApproved(false); setError(""); };

  function editSetting(key: keyof typeof settings, value: string) {
    setSettings(prev => ({...prev,[key]:value})); clear();
  }
  function openLab() { setLabPrompt(hasIndicatorRules(prompt) ? prompt : ""); setResearch(true); }
  const effectivePolicy = {...policy, maxSlippage: selectedSlippage ?? NaN};
  const slipValid = selectedSlippage !== null && allowedSlippage(selectedSlippage, policy.maxSlippage);
  async function login() {
    if (!testnet || lock.current || !window.ethereum) return;
    lock.current = true; setBusy(true); setError("");
    try {
      const [current] = await window.ethereum.request({ method: "eth_accounts" });
      if (!current || current.toLowerCase() !== address.toLowerCase()) throw new Error("Wallet changed.");
      const time = Date.now();
      const message = `InfoChain login on ${location.host}\nAddress: ${current.toLowerCase()}\nTime: ${time}`;
      const signature = await window.ethereum.request({ method: "personal_sign", params: [hexlify(toUtf8Bytes(message)), current] });
      const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address: current, time, signature }) });
      if (!r.ok) throw new Error("Wallet login failed.");
      await refresh();
    } catch { setError("Wallet login cancelled or unavailable."); }
    finally { lock.current = false; setBusy(false); }
  }
  async function generate() {
    if (lock.current || !testnet || !availability?.configured || !availability.authorized || !prompt.trim()) return;
    lock.current = true; setBusy(true); clear();
    try {
      const fields = Object.fromEntries(Object.entries(settings).filter(([key,value]) => value.trim() && (mode === "perp" || key === "amount" || key === "slippage")).map(([key,value]) => [key, Number(value)]));
      const requested = parseOrderSettings(fields, mode);
      const slip = requested.slippage ?? policy.maxSlippage;
      if (!allowedSlippage(slip, policy.maxSlippage)) throw new Error("Slippage must be within your configured cap and 0–5%.");
      // Perp slippage is always explicit; spot uses the box or the configured cap.
      requested.slippage = slip;
      const r = await fetch("/api/ai/proposal", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, mode, address, settings: requested }), signal: AbortSignal.timeout(25000) });
      const body = await r.json();
      if (!r.ok) throw new Error(typeof body.error === "string" ? body.error : "Proposal request failed.");
      const parsed = checkOrderSettings(parseProposal({ intent: body.intent, reason: body.reason }, mode), requested);
      if (body.model !== GEMINI_MODEL || !Number.isFinite(body.createdAt)) throw new Error("Unrecognized proposal source.");
      setSelectedSlippage(slip);
      setProposal({ ...parsed, model: body.model, createdAt: body.createdAt });
    } catch (e) { setError(e instanceof Error ? e.message : "Proposal request failed."); }
    finally { lock.current = false; setBusy(false); }
  }

  async function check() {
    if (!proposal?.intent || proposal.intent.action !== "OPEN_PERP" || !testnet || lock.current || !slipValid) return;
    const intent = proposal.intent;
    lock.current = true; setBusy(true); setError(""); setRemoteChecks([]); setCheckedAt(null); setQuote(null);
    setApproved(false);
    try {
      const reviewed = await reviewAiPerp(address,intent,effectivePolicy);
      setQuote(reviewed);
      setRemoteChecks([
        {label:"On-chain caps and kill switch",passed:true},
        {label:"Fresh Sepolia oracle and slippage bound",passed:true},
        {label:"Stop price and estimated liquidation",passed:true},
        {label:"No matching open position or pending order",passed:true},
        {label:"Collateral and initial execution fee balance",passed:true},
      ]);
    } catch (e) {
      setRemoteChecks([{label:"Required live testnet review",passed:false}]);
      setError(e instanceof Error ? e.message : "Testnet checks failed.");
    } finally { setCheckedAt(Date.now()); lock.current = false; setBusy(false); }
  }
  async function execute(kind: "approve" | "submit") {
    if (lock.current || !proposal?.intent || proposal.intent.action !== "OPEN_PERP" || !quote || !availability?.executionEnabled || !testnet || !approved || !slipValid || !allPassed) return;
    lock.current=true;setBusy(true);setError("");
    try {
      if (kind === "approve") {
        await approveAiCollateral(address,proposal.intent,effectivePolicy);
        setQuote(null);setRemoteChecks([]);setCheckedAt(null);setApproved(false);
        setError("Collateral approval confirmed. Refresh live guardrails before submitting.");
      } else {
        const result = await submitAiPerp(address,proposal.intent,effectivePolicy,quote);
        setSubmitted(result);setQuote(null);setApproved(false);
      }
    } catch(e) {setError(e instanceof Error ? e.message : "Wallet action failed. Check transaction history before retrying.");setQuote(null);setApproved(false);}
    finally {lock.current=false;setBusy(false);}
  }

  const intent = proposal?.intent;
  const localChecks = intent ? [...localProposalChecks(intent, policy), ...(intent.action === "OPEN_PERP" ? [{label:"Selected slippage within guardrail cap",passed:slipValid}] : [])] : [];
  const allChecks = [...localChecks, ...remoteChecks];
  const localPassed = localChecks.filter(c => c.passed).length;
  const allPassed = !!quote && allChecks.every(c=>c.passed);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[10px] tracking-[0.19em] text-cyan-300 font-bold">INFOCHAIN / AI STUDIO</div>
          <h1 className="mt-1 text-xl md:text-2xl font-semibold tracking-tight text-white">{research ? "Strategy Lab" : "Trade proposal workspace"}</h1>
          <p className="mt-1 text-[11px] text-zinc-400">{research ? "Compile indicator rules and inspect completed-candle matches." : "Create an order from your strategy, verify the risk, then approve with your wallet."}</p>
        </div>
        <span className="border border-cyan-800 bg-cyan-950/30 px-3 py-2 text-[10px] text-cyan-200">ARBITRUM SEPOLIA / TESTNET</span>
      </div>
      <div className="grid gap-2 sm:grid-cols-3 text-[11px]">
        <div className={shell + " p-3"}><div className={label}>MODEL</div><div className="mt-1 font-bold text-white">Gemini 3.5 Flash-Lite</div><div className={availability?.configured ? "text-emerald-300" : "text-amber-300"}>{availability === null ? "Checking provider" : availability.configured ? "Configured · owner pilot" : "API not configured"}</div></div>
        <div className={shell + " p-3"}><div className={label}>WALLET</div><div className="mt-1 font-bold text-white">{testnet ? address.slice(0, 6) + "…" + address.slice(-4) : "Connect testnet wallet"}</div><div className="text-zinc-400">{availability?.authorized ? "Owner session available" : "Wallet login required for AI"}</div></div>
        <div className={shell + " p-3"}><div className={label}>EXECUTION</div><div className="mt-1 font-bold text-white">{!research && availability?.executionEnabled ? "Manual approval" : "Review only"}</div><div className="text-zinc-400">{research ? "Signal research · no execution" : availability?.executionEnabled ? "MetaMask confirmation required" : "Execution pilot disabled"}</div></div>
      </div>
      <div className="flex gap-2">
        <button disabled={busy} onClick={()=>setResearch(false)} className={button+(!research?" bg-cyan-950/50 text-cyan-200 border-cyan-700":" text-zinc-400")}>TRADE PROPOSAL</button>
        <button disabled={busy} onClick={openLab} className={button+(research?" bg-cyan-950/50 text-cyan-200 border-cyan-700":" text-zinc-400")}>STRATEGY LAB</button>
      </div>
      {research ? <StrategyLab key={address} initialPrompt={labPrompt} address={address} enabled={testnet&&availability?.configured===true&&availability.authorized===true} loginRequired={testnet&&availability?.configured===true&&!availability.authorized} login={login} refresh={refresh} loginBusy={busy}/> :
      <div className="grid gap-3 lg:grid-cols-5 items-start">
        <div className={shell + " lg:col-span-2 lg:sticky lg:top-4 rounded-md overflow-hidden"}>
          <div className="p-4 border-b border-zinc-800"><h2 className="text-sm font-bold text-white">1. Strategy</h2><p className="text-[10px] text-zinc-500 mt-1">Loaded from {agentName}; edits here do not change the saved agent.</p></div>
          <div className="p-4 space-y-3">
            <div className="grid grid-cols-2 gap-1">
              {(["perp", "spot"] as const).map(m => <button key={m} disabled={busy} onClick={() => {setMode(m); setSettings({amount:"",leverage:"",stopLoss:"",slippage:""}); clear();}} className={button + (mode === m ? " bg-cyan-950/50 text-cyan-200 border-cyan-700" : " text-zinc-400")}>{m === "perp" ? "GMX PERP" : "SPOT"}</button>)}
            </div>
            <p className="text-[11px] text-zinc-400">{mode === "spot" ? "Single swap proposal only. Recurring strategies and timeframe indicators are not supported yet; spot execution is disabled." : "Single immediate market entry. For RSI, EMA or conditional signals, use Strategy Lab."}</p>
            <label className="block text-[10px] text-zinc-400">TRADE INSTRUCTION
              <textarea rows={4} maxLength={2000} disabled={busy} value={prompt} onChange={e => { setPrompt(e.target.value); clear(); }} className="mt-1 w-full resize-y border border-zinc-700 bg-[#07090c] px-3 py-3 text-[12px] leading-relaxed text-white outline-none focus:border-cyan-500" placeholder="e.g. Open a BTC long at market."/>
            </label>
            <div className="text-[10px] text-zinc-500 text-right">{prompt.length}/2000</div>
            {hasIndicatorRules(prompt) && <div className="border border-cyan-800 bg-cyan-950/20 p-3 space-y-2 text-[11px] text-cyan-100">Indicator conditions belong in Strategy Lab, not an immediate order.<button disabled={busy} onClick={openLab} className={button+" w-full"}>OPEN IN STRATEGY LAB</button></div>}
            <div className="border-t border-zinc-800 pt-3 space-y-2">
              <h3 className="text-[11px] font-bold text-white">Order settings</h3>
              <p className="text-[10px] text-zinc-400">Supply values here instead of typing them. Blank values use your instruction, except slippage uses your guardrail cap.</p>
              <div className="grid grid-cols-2 gap-2">
                {([["amount",mode==="perp"?"COLLATERAL (USDC)":"SWAP AMOUNT (USD)","From instruction"],...(mode==="perp"?[["leverage","LEVERAGE (x)","From instruction"],["stopLoss","STOP LOSS (USD)","From instruction"]]:[]),["slippage","MAX SLIPPAGE (%)",String(policy.maxSlippage)]] as [keyof typeof settings,string,string][]).map(([key,title,placeholder])=><label key={key} className="block text-[10px] text-zinc-400">{title}<input type="number" step="0.01" min={key==="slippage"?0:key==="leverage"?1:0.01} max={key==="slippage"?Math.min(policy.maxSlippage,5):key==="leverage"?10:1000000} disabled={busy} value={settings[key]} placeholder={placeholder} onChange={e=>editSetting(key,e.target.value)} className="mt-1 w-full border border-zinc-700 bg-[#07090c] px-2 py-2 text-[12px] text-white outline-none focus:border-cyan-500"/></label>)}
              </div>
              <div className="text-[10px] text-zinc-500">Slippage cap: {policy.maxSlippage}% · edits invalidate previous reviews.</div>
            </div>
            {!availability?.configured && <div className="border border-amber-800/60 bg-amber-950/20 p-3 text-[11px] text-amber-200">Preview requires server-side Gemini configuration. No model requests are sent until enabled.</div>}
            {availability?.configured && !availability.authorized && <button className={button + " w-full"} disabled={!testnet || busy} onClick={login}>LOG IN WITH WALLET</button>}
            <button className={primary + " w-full"} disabled={busy || !testnet || !availability?.configured || !availability.authorized || !prompt.trim()} onClick={generate}>{busy ? "WORKING…" : "GENERATE AI PROPOSAL"}</button>
            <button className={button + " w-full text-zinc-400"} disabled={busy} onClick={refresh}>CHECK PROVIDER STATUS</button>
            {!proposal && error && <p role="alert" className="text-[11px] text-red-300 break-words">{error}</p>}
          </div>
        </div>
        <div className="lg:col-span-3 space-y-3">
          <div className={shell}>
            <div className="p-4 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-bold text-white">2. Order review</h2><span className="text-[10px] text-cyan-300">{proposal ? "GEMINI OUTPUT" : "AWAITING PROPOSAL"}</span></div>
            <div className="p-4 space-y-3">
              {!proposal ? <div className="min-h-28 flex flex-col justify-center border border-dashed border-zinc-800 p-4 text-zinc-500 text-[11px]">No AI proposal yet. Generate one from the strategy instruction to review exact trade parameters.</div> :
                <><p className="text-[11px] text-zinc-300 break-words">{proposal.reason}</p>
                {intent && (intent.action === "OPEN_PERP" ? <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[["MARKET", intent.pair], ["DIRECTION", intent.side], ["COLLATERAL", money(intent.collateral_usdc)], ["LEVERAGE", intent.leverage + "x"], ["NOTIONAL", money(intent.collateral_usdc * intent.leverage)], ["STOP LOSS", intent.stop_loss === null ? "None" : money(intent.stop_loss)], ["MAX SLIPPAGE", selectedSlippage+"%"]].map(([k,v]) => <div key={k} className="border border-zinc-800 bg-[#07090c] p-3"><div className="text-[10px] text-zinc-400">{k}</div><div className={`mt-1 text-base font-bold break-words ${v === "LONG" ? "text-emerald-300" : v === "SHORT" ? "text-red-300" : "text-white"}`}>{v}</div></div>)}
                </div> : <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{[["PAIR", intent.params.pair],["ACTION",intent.action],["AMOUNT",money(intent.params.amount_usd)],["CONDITION",intent.params.target_price],["SLIPPAGE",intent.params.max_slippage_pct+"%"],["ROUTE",intent.params.route]].map(([k,v]) => <div key={k} className="border border-zinc-800 bg-[#07090c] p-3"><div className="text-[10px] text-zinc-400">{k}</div><div className={`mt-1 text-base font-bold break-words ${v === "LONG" ? "text-emerald-300" : v === "SHORT" ? "text-red-300" : "text-white"}`}>{v}</div></div>)}</div>)}
                <p className="text-[10px] text-zinc-500">Generated {new Date(proposal.createdAt).toLocaleTimeString()} · Not authorized or executed.</p></>}
            </div>
          </div>
          <div className={shell}>
            <div className="p-4 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-bold text-white">3. Guardrails & approval</h2>{intent && <span className="text-[10px] text-cyan-300">{localPassed}/{localChecks.length} LOCAL CHECKS</span>}</div>
            <div className="p-4 space-y-3">
              {!intent ? <p className="text-[11px] text-zinc-500">A valid proposal is required to evaluate configured limits.</p> :
              <>{allChecks.map((c,i) => <div key={i} className="flex items-start gap-2 justify-between text-[11px] border-b border-zinc-800/70 pb-2"><span className="text-zinc-300">{c.label}</span><span className={c.passed ? "text-emerald-300" : "text-red-300"}>{c.passed ? "PASS" : "BLOCK"}</span></div>)}
              {quote && <div className="grid grid-cols-2 gap-2 text-[11px]"><div className="border border-zinc-800 p-2 text-zinc-400">Oracle midpoint<br/><span className="text-white">{money(quote.mark)}</span></div><div className="border border-zinc-800 p-2 text-zinc-400">Est. liquidation<br/><span className="text-white">{quote.liquidation === undefined ? "Unavailable" : money(quote.liquidation)}</span></div></div>}
              {intent.action === "OPEN_PERP" ? <button className={button + " w-full text-cyan-200"} disabled={busy || !testnet || !slipValid} onClick={check}>CHECK LIVE TESTNET GUARDRAILS</button> : <p className="text-[11px] text-amber-300">Spot execution is not implemented. Review only.</p>}
              {checkedAt && <p className="text-[10px] text-zinc-400">Checked at {new Date(checkedAt).toLocaleTimeString()} · {quote ? "Quote expires within 60 seconds; final checks repeat before submission." : "Review unavailable or consumed."}</p>}</>}
              {quote && <div className="border border-zinc-800 bg-[#07090c] rounded p-3 space-y-2 text-[11px]">
                {[["Available USDC.SG",money(quote.balance)],["Entry price bound",money(quote.priceUsd)],["Slippage cap",`${selectedSlippage}%`],["Initial execution fees",`${quote.minFee} ETH + gas`],["Collateral approval",quote.allowanceReady ? "Ready" : "Required"]].map(([k,v])=><div key={k} className="flex gap-3 justify-between"><span className="text-zinc-400">{k}</span><span className="font-bold text-white text-right">{v}</span></div>)}
                <p className="text-zinc-500">Estimated liquidation and trigger execution are not guaranteed. GMX may cancel or fail after submission.</p>
              </div>}
              {submitted && <div className="border border-cyan-800 bg-cyan-950/25 p-3 text-[11px] text-cyan-100" role="status">{submitted.receiptConfirmed ? "Order transaction confirmed; keeper execution not verified." : "Submitted; receipt not verified. Do not retry until checked."}<a className="block underline mt-2" href={`https://sepolia.arbiscan.io/tx/${submitted.hash}`} target="_blank" rel="noreferrer">View transaction ↗</a></div>}
              {intent?.action === "OPEN_PERP" && <div className="border-t border-zinc-800 pt-3 space-y-2">
                {availability?.executionEnabled ? <><label className="flex items-start gap-2 text-[11px] text-zinc-300"><input type="checkbox" checked={approved} onChange={e=>setApproved(e.target.checked)} disabled={!allPassed||busy} className="mt-0.5 accent-cyan-400"/>I have reviewed the exact testnet order and understand that local reservations are browser-only and attempted submissions count toward the local daily cap.</label>
                <button className={`${primary} w-full`} disabled={!approved||!allPassed||busy||!!submitted} onClick={()=>execute(quote?.allowanceReady?"submit":"approve")}>{quote?.allowanceReady ? "APPROVE ORDER IN METAMASK" : "APPROVE EXACT COLLATERAL IN METAMASK"}</button></> : <p className="text-[11px] text-zinc-400">Execution pilot is locked until live review is verified. No order will be sent from this workspace yet.</p>}
              </div>}
              {proposal && error && <p role="alert" className="text-[11px] text-red-300 break-words">{error}</p>}
            </div>
          </div>
        </div>
      </div>}
    </section>
  );
}

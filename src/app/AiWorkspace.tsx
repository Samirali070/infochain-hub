"use client";
import { useEffect, useRef, useState } from "react";
import { hexlify, toUtf8Bytes } from "ethers";
import { chainAllows } from "./chain";
import { sdk } from "./gmx";
import { estimateEntryLiquidation, validateTriggers } from "./triggerValidation";
import { GEMINI_MODEL, localProposalChecks, parseProposal, type AiProposal, type Check, type ProposalMode, type ProposalPolicy } from "./aiIntent";

type Props = {
  agentName: string; initialPrompt: string; initialMode: ProposalMode;
  address: string; chainId: string; policy: ProposalPolicy;
};
type Availability = { configured: boolean; authorized: boolean; model: string };
const shell = "border border-zinc-800 bg-[#0d1015]";
const label = "text-[10px] font-bold tracking-[0.14em] text-zinc-400";
const button = "border border-zinc-700 px-3 py-2 text-[10px] font-bold tracking-wider hover:border-cyan-500 disabled:opacity-40 disabled:cursor-not-allowed";
const primary = "border border-cyan-600 bg-cyan-950/40 hover:bg-cyan-900/50 px-4 py-2.5 text-[11px] font-bold tracking-wider text-cyan-200 disabled:opacity-40 disabled:cursor-not-allowed";
const money = (x: number) => "$" + x.toLocaleString("en-US", { maximumFractionDigits: 2 });

export default function AiWorkspace({ agentName, initialPrompt, initialMode, address, chainId, policy }: Props) {
  const [mode, setMode] = useState(initialMode);
  const [prompt, setPrompt] = useState(initialPrompt);
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [proposal, setProposal] = useState<(AiProposal & { model: string; createdAt: number }) | null>(null);
  const [remoteChecks, setRemoteChecks] = useState<Check[]>([]);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [quote, setQuote] = useState<{ mark: number; liquidation?: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const testnet = chainId.toLowerCase() === "0x66eee" && /^0x[0-9a-f]{40}$/i.test(address);

  async function refresh() {
    try {
      const r = await fetch("/api/ai/proposal", { cache: "no-store" });
      if (!r.ok) throw new Error();
      const status = await r.json() as Availability;
      setAvailability(status);
    } catch { setAvailability(null); setError("Could not check AI provider configuration."); }
  }
  useEffect(() => { void refresh(); }, []);
  const clear = () => { setProposal(null); setRemoteChecks([]); setCheckedAt(null); setQuote(null); setError(""); };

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
      const r = await fetch("/api/ai/proposal", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, mode, address }), signal: AbortSignal.timeout(25000) });
      const body = await r.json();
      if (!r.ok) throw new Error(typeof body.error === "string" ? body.error : "Proposal request failed.");
      const parsed = parseProposal({ intent: body.intent, reason: body.reason }, mode);
      if (body.model !== GEMINI_MODEL || !Number.isFinite(body.createdAt)) throw new Error("Unrecognized proposal source.");
      setProposal({ ...parsed, model: body.model, createdAt: body.createdAt });
    } catch (e) { setError(e instanceof Error ? e.message : "Proposal request failed."); }
    finally { lock.current = false; setBusy(false); }
  }

  async function check() {
    if (!proposal?.intent || proposal.intent.action !== "OPEN_PERP" || !testnet || lock.current) return;
    const intent = proposal.intent;
    lock.current = true; setBusy(true); setError(""); setRemoteChecks([]); setCheckedAt(null); setQuote(null);
    const results: Check[] = [];
    try {
      const eth = window.ethereum;
      const accounts = await eth?.request({ method: "eth_accounts" });
      const currentChain = await eth?.request({ method: "eth_chainId" });
      if (!accounts?.[0] || accounts[0].toLowerCase() !== address.toLowerCase() || currentChain?.toLowerCase() !== "0x66eee") {
        throw new Error("Wallet or network changed.");
      }
      const allowed = await chainAllows(address, intent.collateral_usdc, intent.leverage);
      results.push({ label: "On-chain trade cap, leverage and kill policy", passed: allowed });
      const [markets, tokens, prices] = await Promise.all([sdk.fetchMarkets(), sdk.fetchTokens(), sdk.fetchTokenPrices({ signal: AbortSignal.timeout(8000) })]);
      const name = intent.pair.split("-")[0];
      const market = markets.find(m => m.symbol.startsWith(name + "/USD") && m.symbol.includes("USDC.SG"));
      const token = tokens.find(t => market && t.address.toLowerCase() === market.indexTokenAddress.toLowerCase());
      if (!market || !token) throw new Error("GMX testnet market unavailable.");
      const timestamp = prices.originTs < 1e12 ? prices.originTs * 1000 : prices.originTs;
      if (!Number.isFinite(timestamp) || Date.now() - timestamp > 60000 || timestamp > Date.now() + 5000) throw new Error("GMX oracle data is stale.");
      const entry = Object.entries(prices.prices).find(([key]) => key.toLowerCase() === token.address.toLowerCase())?.[1];
      if (!entry || entry.minPrice <= BigInt(0) || entry.maxPrice < entry.minPrice) throw new Error("GMX oracle price unavailable.");
      const low = Number(entry.minPrice) / 1e30, high = Number(entry.maxPrice) / 1e30;
      const mark = (low + high) / 2;
      if (!Number.isFinite(mark) || mark <= 0) throw new Error("Invalid GMX oracle price.");
      const tier = market.leverageTiers?.[0];
      const factor = tier?.minCollateralFactor === undefined ? NaN : Number(tier.minCollateralFactor) / 1e30;
      const liq = estimateEntryLiquidation(mark, intent.leverage, factor, intent.side === "LONG");
      setQuote({ mark, liquidation: liq });
      results.push({ label: "Fresh GMX Sepolia oracle price (no fallback)", passed: true });
      if (intent.stop_loss !== null) {
        try {
          validateTriggers(intent.side === "LONG", intent.side === "LONG" ? low : high, liq, intent.stop_loss, 0);
          results.push({ label: "Stop loss versus oracle and estimated liquidation", passed: true });
        } catch { results.push({ label: "Stop loss versus oracle and estimated liquidation", passed: false }); }
      }
      const usdc = tokens.find(t => t.symbol === "USDC.SG");
      if (!usdc) throw new Error("GMX collateral unavailable.");
      const positions = await sdk.fetchPositionsInfo({ address });
      const existing = positions.some(p => p.marketAddress.toLowerCase() === market.marketTokenAddress.toLowerCase() &&
        p.collateralTokenAddress.toLowerCase() === usdc.address.toLowerCase() && p.isLong === (intent.side === "LONG") && BigInt(p.sizeInUsd) > BigInt(0));
      results.push({ label: "No existing matching position (standalone estimate only)", passed: !existing });
    } catch (e) {
      results.push({ label: "Required testnet data unavailable", passed: false });
      setError(e instanceof Error ? e.message : "Testnet checks failed.");
    } finally {
      setRemoteChecks(results); setCheckedAt(Date.now()); lock.current = false; setBusy(false);
    }
  }

  const intent = proposal?.intent;
  const localChecks = intent ? localProposalChecks(intent, policy) : [];
  const allChecks = [...localChecks, ...remoteChecks];
  const localPassed = localChecks.filter(c => c.passed).length;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[10px] tracking-[0.19em] text-cyan-300 font-bold">INFOCHAIN / AI STUDIO</div>
          <h1 className="mt-1 text-2xl md:text-3xl font-semibold tracking-tight text-white">Trade proposal workspace</h1>
          <p className="mt-1 text-[11px] text-zinc-400">Interpret strategy → review parameters → check guardrails. No automatic execution.</p>
        </div>
        <span className="border border-cyan-800 bg-cyan-950/30 px-3 py-2 text-[10px] text-cyan-200">ARBITRUM SEPOLIA / TESTNET</span>
      </div>
      <div className="grid gap-3 md:grid-cols-3 text-[11px]">
        <div className={shell + " p-3"}><div className={label}>MODEL</div><div className="mt-1 font-bold text-white">Gemini 3.5 Flash-Lite</div><div className={availability?.configured ? "text-emerald-300" : "text-amber-300"}>{availability === null ? "Checking provider" : availability.configured ? "Configured · owner pilot" : "API not configured"}</div></div>
        <div className={shell + " p-3"}><div className={label}>WALLET</div><div className="mt-1 font-bold text-white">{testnet ? address.slice(0, 6) + "…" + address.slice(-4) : "Connect testnet wallet"}</div><div className="text-zinc-400">{availability?.authorized ? "Owner session available" : "Wallet login required for AI"}</div></div>
        <div className={shell + " p-3"}><div className={label}>EXECUTION</div><div className="mt-1 font-bold text-white">Review only</div><div className="text-zinc-400">Transaction approval not enabled</div></div>
      </div>
      <div className="grid gap-3 lg:grid-cols-5 items-start">
        <div className={shell + " lg:col-span-2"}>
          <div className="p-4 border-b border-zinc-800"><h2 className="text-sm font-bold text-white">Strategy instructions</h2><p className="text-[10px] text-zinc-500 mt-1">Loaded from {agentName}; edits here do not change the saved agent.</p></div>
          <div className="p-4 space-y-3">
            <div className="grid grid-cols-2 gap-1">
              {(["perp", "spot"] as const).map(m => <button key={m} disabled={busy} onClick={() => {setMode(m); clear();}} className={button + (mode === m ? " bg-cyan-950/50 text-cyan-200 border-cyan-700" : " text-zinc-400")}>{m === "perp" ? "GMX PERP" : "SPOT"}</button>)}
            </div>
            <label className="block text-[10px] text-zinc-400">TRADE INSTRUCTION
              <textarea rows={7} maxLength={2000} disabled={busy} value={prompt} onChange={e => { setPrompt(e.target.value); clear(); }} className="mt-1 w-full resize-y border border-zinc-700 bg-[#07090c] px-3 py-3 text-[12px] leading-relaxed text-white outline-none focus:border-cyan-500" placeholder="Specify market, side, collateral, leverage and stop loss."/>
            </label>
            <div className="text-[10px] text-zinc-500 text-right">{prompt.length}/2000</div>
            {!availability?.configured && <div className="border border-amber-800/60 bg-amber-950/20 p-3 text-[11px] text-amber-200">Preview requires server-side Gemini configuration. No model requests are sent until enabled.</div>}
            {availability?.configured && !availability.authorized && <button className={button + " w-full"} disabled={!testnet || busy} onClick={login}>LOG IN WITH WALLET</button>}
            <button className={primary + " w-full"} disabled={busy || !testnet || !availability?.configured || !availability.authorized || !prompt.trim()} onClick={generate}>{busy ? "WORKING…" : "GENERATE AI PROPOSAL"}</button>
            <button className={button + " w-full text-zinc-400"} disabled={busy} onClick={refresh}>CHECK PROVIDER STATUS</button>
            {error && <p role="alert" className="text-[11px] text-red-300 break-words">{error}</p>}
          </div>
        </div>
        <div className="lg:col-span-3 space-y-3">
          <div className={shell}>
            <div className="p-4 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-bold text-white">Proposed trade</h2><span className="text-[10px] text-cyan-300">{proposal ? "GEMINI OUTPUT" : "AWAITING PROPOSAL"}</span></div>
            <div className="p-4 space-y-3">
              {!proposal ? <div className="min-h-28 flex flex-col justify-center border border-dashed border-zinc-800 p-4 text-zinc-500 text-[11px]">No AI proposal yet. Generate one from the strategy instruction to review exact trade parameters.</div> :
                <><p className="text-[11px] text-zinc-300 break-words">{proposal.reason}</p>
                {intent && (intent.action === "OPEN_PERP" ? <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[["MARKET", intent.pair], ["DIRECTION", intent.side], ["COLLATERAL", money(intent.collateral_usdc)], ["LEVERAGE", intent.leverage + "x"], ["NOTIONAL", money(intent.collateral_usdc * intent.leverage)], ["STOP LOSS", intent.stop_loss === null ? "None" : money(intent.stop_loss)]].map(([k,v]) => <div key={k} className="border border-zinc-800 bg-[#07090c] p-3"><div className="text-[9px] text-zinc-500">{k}</div><div className="mt-1 text-sm font-bold text-white break-words">{v}</div></div>)}
                </div> : <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{[["PAIR", intent.params.pair],["ACTION",intent.action],["AMOUNT",money(intent.params.amount_usd)],["CONDITION",intent.params.target_price],["SLIPPAGE",intent.params.max_slippage_pct+"%"],["ROUTE",intent.params.route]].map(([k,v]) => <div key={k} className="border border-zinc-800 bg-[#07090c] p-3"><div className="text-[9px] text-zinc-500">{k}</div><div className="mt-1 text-sm font-bold text-white break-words">{v}</div></div>)}</div>)}
                <p className="text-[10px] text-zinc-500">Generated {new Date(proposal.createdAt).toLocaleTimeString()} · Not authorized or executed.</p></>}
            </div>
          </div>
          <div className={shell}>
            <div className="p-4 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-bold text-white">Guardrail review</h2>{intent && <span className="text-[10px] text-cyan-300">{localPassed}/{localChecks.length} LOCAL CHECKS</span>}</div>
            <div className="p-4 space-y-3">
              {!intent ? <p className="text-[11px] text-zinc-500">A valid proposal is required to evaluate configured limits.</p> :
              <>{allChecks.map((c,i) => <div key={i} className="flex items-start gap-2 justify-between text-[11px] border-b border-zinc-800/70 pb-2"><span className="text-zinc-300">{c.label}</span><span className={c.passed ? "text-emerald-300" : "text-red-300"}>{c.passed ? "PASS" : "BLOCK"}</span></div>)}
              {quote && <div className="grid grid-cols-2 gap-2 text-[11px]"><div className="border border-zinc-800 p-2 text-zinc-400">Oracle midpoint<br/><span className="text-white">{money(quote.mark)}</span></div><div className="border border-zinc-800 p-2 text-zinc-400">Est. liquidation<br/><span className="text-white">{quote.liquidation === undefined ? "Unavailable" : money(quote.liquidation)}</span></div></div>}
              {intent.action === "OPEN_PERP" ? <button className={button + " w-full text-cyan-200"} disabled={busy || !testnet} onClick={check}>CHECK LIVE TESTNET GUARDRAILS</button> : <p className="text-[11px] text-amber-300">Spot execution is not implemented. Review only.</p>}
              {checkedAt && <p className="text-[10px] text-zinc-500">Checked at {new Date(checkedAt).toLocaleTimeString()} · Snapshot only; recheck before trading.</p>}</>}
              <div className="border border-zinc-700 bg-black/20 p-3 text-[11px] text-zinc-400">Manual transaction approval will require verified current risk, slippage, balances and pending-order state. This workspace cannot send transactions yet.</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

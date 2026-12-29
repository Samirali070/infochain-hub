"use client";
import StrategyLab from "./StrategyLab";
import { hasIndicatorRules } from "./orderSettings";
import { useEffect, useRef, useState } from "react";
import { hexlify, toUtf8Bytes } from "ethers";
import type { ProposalPolicy } from "./aiIntent";

type Props = {
  agentName: string; initialPrompt: string;
  address: string; chainId: string; policy: ProposalPolicy;
};
type Availability = { configured: boolean; authorized: boolean; model: string; executionEnabled: boolean };
const shell = "border border-zinc-800 bg-[#0d1015]";
const label = "text-[10px] font-bold tracking-[0.14em] text-zinc-400";

export default function AiWorkspace({ agentName, initialPrompt, address, chainId, policy }: Props) {
  const [availability, setAvailability] = useState<Availability | null>(null);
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

  const enabled = testnet && availability?.configured === true && availability.authorized === true;
  return <section className="space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="text-[10px] tracking-[0.19em] text-cyan-300 font-bold">INFOCHAIN / AI STUDIO</div>
        <h1 className="mt-1 text-xl md:text-2xl font-semibold tracking-tight text-white">Strategy Lab</h1>
        <p className="mt-1 text-[11px] text-zinc-400">Build a strategy, evaluate completed candles and review a matched signal for a manual testnet order.</p>
      </div>
      <span className="border border-cyan-800 bg-cyan-950/30 px-3 py-2 text-[10px] text-cyan-200">ARBITRUM SEPOLIA / TESTNET</span>
    </div>
    <div className="grid gap-2 sm:grid-cols-3 text-[11px]">
      <div className={shell+" p-3"}><div className={label}>MODEL</div><div className="mt-1 font-bold text-white">Gemini 3.5 Flash-Lite</div><div className={availability?.configured?"text-emerald-300":"text-amber-300"}>{availability===null?"Checking provider":availability.configured?"Configured · owner pilot":"API not configured"}</div></div>
      <div className={shell+" p-3"}><div className={label}>WALLET</div><div className="mt-1 font-bold text-white">{testnet?address.slice(0,6)+"…"+address.slice(-4):"Connect testnet wallet"}</div><div className="text-zinc-400">{availability?.authorized?"Owner session available":"Wallet login required for AI"}</div></div>
      <div className={shell+" p-3"}><div className={label}>EXECUTION</div><div className="mt-1 font-bold text-white">{enabled&&availability?.executionEnabled?"Manual approval":"Review only"}</div><div className="text-zinc-400">{enabled&&availability?.executionEnabled?"MetaMask confirmation required":"Execution pilot disabled"}</div></div>
    </div>
    {error&&<p role="alert" className="text-[11px] text-red-300">{error}</p>}
    <StrategyLab key={address} initialPrompt={hasIndicatorRules(initialPrompt)?initialPrompt:undefined} agentName={agentName} address={address} policy={policy}
      enabled={enabled} executionEnabled={enabled&&availability?.executionEnabled===true} loginRequired={testnet&&availability?.configured===true&&!availability.authorized}
      login={login} refresh={refresh} loginBusy={busy}/>
  </section>;
}

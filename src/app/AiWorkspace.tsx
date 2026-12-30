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
        <h1 className="mt-1 text-xl md:text-2xl font-semibold tracking-tight text-white">Strategy Lab</h1>
        <p className="mt-1 text-[11px] text-zinc-400">Build rules, test signals and review testnet orders.</p>
      </div>
      <span className="border border-cyan-800 bg-cyan-950/30 px-3 py-2 text-[10px] text-cyan-200">ARBITRUM SEPOLIA / TESTNET</span>
    </div>
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-zinc-800 py-2 text-[11px]">
      <span className="flex items-center gap-2"><span className={`h-1.5 w-1.5 rounded-full ${availability?.configured?"bg-emerald-400":"bg-amber-400"}`}/><span className="text-zinc-300">{availability?.model||"Gemini"}</span><span className="text-zinc-500">{availability===null?"Checking":availability.configured?"Configured":"Not configured"}</span></span>
      <span className="text-zinc-400">{testnet?address.slice(0,6)+"…"+address.slice(-4):"Connect testnet wallet"} · {availability?.authorized?"Owner session":"Login required"}</span>
      <span className="text-amber-200">{enabled&&availability?.executionEnabled?"Manual MetaMask approval":"Review only · execution disabled"}</span>
    </div>
    {error&&<p role="alert" className="text-[11px] text-red-300">{error}</p>}
    <StrategyLab key={address} initialPrompt={hasIndicatorRules(initialPrompt)?initialPrompt:undefined} agentName={agentName} address={address} policy={policy}
      enabled={enabled} executionEnabled={enabled&&availability?.executionEnabled===true} loginRequired={testnet&&availability?.configured===true&&!availability.authorized}
      login={login} refresh={refresh} loginBusy={busy}/>
  </section>;
}

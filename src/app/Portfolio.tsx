"use client";
import { useEffect, useState, useRef } from "react";
import { Contract, JsonRpcProvider, formatEther } from "ethers";
import {ensureWalletLogin} from "./walletAccess";
import {parseTradeHistory,recentPerformance} from "./tradeEvidence";
import AgentPerformancePanel from "./AgentPerformancePanel";
import PaperPortfolio from "./PaperPortfolio";
import { sdk } from "./gmx";

type Log = { id: number; address: string; action: string; created_at: string };
const money = (n: number) => `${n < 0 ? "-" : ""}$${Math.abs(n).toFixed(2)}`;

export default function Portfolio({ address }: { address: string }) {
  const [d, setD] = useState<{ open: number; done: number | null; base:number|null; costs:number|null; fills:number; exits:number; positive:number|null; eth: number; usdc: number } | null>(null);
  const [me, setMe] = useState<{ owner: boolean; logs: Log[]; available?:boolean } | null>(null);
  const loginLock=useRef(false);
  const [msg, setMsg] = useState("");

  const loadLogs = () => fetch("/api/logs?address="+encodeURIComponent(address),{cache:"no-store"}).then((r) => (r.ok ? r.json() : null)).then(setMe).catch(() => setMe(null));

  useEffect(() => {
    setD(null);setMe(null);
    if (!address) return;
    let live = true;
    async function load() {
      const rpc = new JsonRpcProvider("https://sepolia-rollup.arbitrum.io/rpc");
      const [positions, trades, eth, tokens] = await Promise.all([
        sdk.fetchPositionsInfo({ address }), sdk.fetchTrades({ address, limit: 50 }), rpc.getBalance(address), sdk.fetchTokens(),
      ]);
      const usdc=tokens.find(t=>t.symbol==="USDC.SG");
      if(!usdc||positions.some(p=>p.account.toLowerCase()!==address.toLowerCase()||typeof p.pnlAfterFees!=="bigint"))throw Error("Account data unavailable.");
      const bal = await new Contract(usdc.address, ["function balanceOf(address) view returns (uint256)"], rpc).balanceOf(address);
      const p=recentPerformance(parseTradeHistory(trades,address),usdc.address);
      if(live)setMsg("");
      if (live) setD({
        open: (positions as unknown as { pnlAfterFees: bigint }[]).reduce((a, p) => a + Number(p.pnlAfterFees) / 1e30, 0),
        done: p.pnl===null?null:Number(p.pnl)/1e30,base:p.base===null?null:Number(p.base)/1e30,costs:p.costs===null?null:Number(p.costs)/10**usdc.decimals,fills:p.fills,exits:p.exits,positive:p.positive,
        eth: Number(formatEther(eth)), usdc: Number(bal) / 10 ** usdc.decimals,
      });
    }
    load().catch(() => {if(live){setD(null);setMsg("Could not load portfolio.");}});
    loadLogs();
    const t = setInterval(() => load().catch(() => {if(live){setD(null);setMsg("Could not load portfolio.");}}), 20000);
    return () => { live = false; clearInterval(t); };
  }, [address]);

  async function login() {
    if(loginLock.current)return;
    loginLock.current=true;
    try {
      await ensureWalletLogin(address);
      setMsg("Logged in.");
      loadLogs();
    } catch { setMsg("Login cancelled or unavailable."); }
    finally { loginLock.current=false; }
  }

  if (!address) return null;
  const rows: [string, string][] = d ? [["UNREALIZED PNL", money(d.open)], ["GMX EXIT PNL (LAST 50 EVENTS)", d.done===null?"Unavailable":money(d.done)], ["ETH", d.eth.toFixed(4)], ["USDC.SG", d.usdc.toFixed(2)]] : [];
  return (
    <div className="border border-zinc-800 bg-[#0c0f13] p-4 space-y-2 text-[10px]">
      <div className="font-bold tracking-[0.14em] text-zinc-200">PORTFOLIO // TESTNET</div>
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between"><span className="text-zinc-500">{k}</span><span className="font-bold text-white">{v}</span></div>
      ))}
      {d&&<details className="border-t border-zinc-800 pt-2 space-y-1"><summary className="cursor-pointer text-cyan-200">Recent execution metrics</summary>
        {[["Executed position actions",String(d.fills)],["Exit actions",String(d.exits)],["Positive exit actions",d.positive===null?"Unavailable":String(d.positive)],["Reported base exit PnL",d.base===null?"Unavailable":money(d.base)],["Reported position costs (USDC.SG)",d.costs===null?"Unavailable":d.costs.toFixed(4)]].map(([label,value])=><div key={label} className="flex justify-between gap-2"><span className="text-zinc-400">{label}</span><span>{value}</span></div>)}
        <p className="text-zinc-500">Latest 50 events; reductions are not complete trades. Reported costs exclude wallet gas and cannot establish complete net USD PnL. Use lifecycle check in AI Studio for receipt evidence.</p>
      </details>}
      <AgentPerformancePanel key={"ledger-"+address} address={address}/>
      <PaperPortfolio key={address} address={address}/>
      {!me && <button onClick={login} className="w-full border border-zinc-700 py-2 font-bold text-zinc-200">LOG IN WITH WALLET</button>}
      {me && (
        <div className="border-t border-zinc-800 pt-2 space-y-1">
          <div className="font-bold text-cyan-200">{me.available===false?"PREVIEW AUDIT STORAGE UNAVAILABLE":me.owner ? "OWNER // ALL AUDIT LOGS" : "YOUR AUDIT LOG"}</div>
          {me.logs.slice(0, 10).map((l) => (
            <div key={l.id} className="text-zinc-400">{new Date(l.created_at).toLocaleString()} · {me.owner ? `${l.address.slice(0, 6)} · ` : ""}{l.action}</div>
          ))}
        </div>
      )}
      {msg && <p className="text-zinc-500">{msg}</p>}
    </div>
  );
}

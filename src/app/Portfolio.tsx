"use client";
import { useEffect, useState } from "react";
import { BrowserProvider, Contract, JsonRpcProvider, formatEther, hexlify, toUtf8Bytes } from "ethers";
import { sdk, marketInfo } from "./gmx";

type Log = { id: number; address: string; action: string; created_at: string };
const money = (n: number) => `${n < 0 ? "-" : ""}$${Math.abs(n).toFixed(2)}`;

export default function Portfolio({ address }: { address: string }) {
  const [d, setD] = useState<{ open: number; done: number; eth: number; usdc: number } | null>(null);
  const [me, setMe] = useState<{ owner: boolean; logs: Log[]; available?:boolean } | null>(null);
  const [msg, setMsg] = useState("");

  const loadLogs = () => fetch("/api/logs").then((r) => (r.ok ? r.json() : null)).then(setMe).catch(() => setMe(null));

  useEffect(() => {
    if (!address) return;
    let live = true;
    async function load() {
      const rpc = new JsonRpcProvider("https://sepolia-rollup.arbitrum.io/rpc");
      const [positions, trades, eth, m] = await Promise.all([
        sdk.fetchPositionsInfo({ address }), sdk.fetchTrades({ address, limit: 50 }), rpc.getBalance(address), marketInfo("BTC"),
      ]);
      const bal = await new Contract(m.usdc.address, ["function balanceOf(address) view returns (uint256)"], rpc).balanceOf(address);
      const list = (Array.isArray(trades) ? trades : (trades as unknown as { trades: unknown[] }).trades) as { eventName: string; pnlUsd?: string | bigint }[];
      if (live) setD({
        open: (positions as unknown as { pnlAfterFees: bigint }[]).reduce((a, p) => a + Number(p.pnlAfterFees) / 1e30, 0),
        done: list.filter((t) => t.eventName === "OrderExecuted").reduce((a, t) => a + Number(t.pnlUsd ?? 0) / 1e30, 0),
        eth: Number(formatEther(eth)), usdc: Number(bal) / 10 ** m.usdc.decimals,
      });
    }
    load().catch(() => live && setMsg("Could not load portfolio."));
    loadLogs();
    const t = setInterval(() => load().catch(() => {}), 20000);
    return () => { live = false; clearInterval(t); };
  }, [address]);

  async function login() {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const eth = (window as any).ethereum;
      const user = await (await new BrowserProvider(eth).getSigner()).getAddress();
      const time = Date.now();
      const message = `InfoChain login on ${location.host}\nAddress: ${user.toLowerCase()}\nTime: ${time}`;
      const signature = await eth.request({ method: "personal_sign", params: [hexlify(toUtf8Bytes(message)), user] });
      const r = await fetch("/api/login", { method: "POST", body: JSON.stringify({ address: user, time, signature }) });
      const body = await r.json();
      setMsg(!r.ok ? body.error : body.logged === "ok" ? "Logged in." : `Logged in, but not saved: ${body.logged}`);
      loadLogs();
    } catch {
      setMsg("Login cancelled.");
    }
  }

  if (!address) return null;
  const rows: [string, string][] = d ? [["UNREALIZED PNL", money(d.open)], ["REALIZED (LAST 50)", money(d.done)], ["ETH", d.eth.toFixed(4)], ["USDC.SG", d.usdc.toFixed(2)]] : [];
  return (
    <div className="border border-zinc-800 bg-[#0c0f13] p-4 space-y-2 text-[10px]">
      <div className="font-bold tracking-[0.14em] text-zinc-200">PORTFOLIO // TESTNET</div>
      {rows.map(([k, v]) => (
        <div key={k} className="flex justify-between"><span className="text-zinc-500">{k}</span><span className="font-bold text-white">{v}</span></div>
      ))}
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

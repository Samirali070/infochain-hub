"use client";
import { useEffect, useState } from "react";
import { BrowserProvider, Contract, parseUnits } from "ethers";
import { sdk } from "./gmx";

const ROUTER = "0x3Fb6d5429612588510341eA60AacC282dB264295";
const NAMES: Record<number, string> = { 2: "MARKET OPEN", 3: "LIMIT ENTRY", 4: "MARKET CLOSE", 5: "TAKE PROFIT", 6: "STOP LOSS" };
type Row = { key: string; label: string; size: number; trigger: number };

async function loadOrders(address: string): Promise<Row[]> {
  const [orders, markets, tokens] = await Promise.all([sdk.fetchOrders({ address }), sdk.fetchMarkets(), sdk.fetchTokens()]);
  return (orders as unknown as { key: string; orderType: number; marketAddress: string; isLong: boolean; sizeDeltaUsd: bigint; triggerPrice: bigint }[]).map((o) => {
    const market = markets.find((m) => m.marketTokenAddress.toLowerCase() === o.marketAddress.toLowerCase());
    const index = tokens.find((t) => t.address.toLowerCase() === market?.indexTokenAddress.toLowerCase());
    return {
      key: o.key,
      label: `${NAMES[o.orderType] ?? "ORDER"} · ${o.isLong ? "LONG" : "SHORT"} ${market?.symbol.split(" ")[0] ?? ""}`,
      size: Number(o.sizeDeltaUsd) / 1e30,
      trigger: index ? Number(o.triggerPrice) / 10 ** (30 - index.decimals) : 0,
    };
  });
}

export default function Orders({ address }: { address: string }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (!address) return;
    let live = true;
    const load = () => loadOrders(address)
      .then((r) => { if (live) { setRows(r); setStatus(""); } })
      .catch(() => live && setStatus("Could not load open orders."));
    load();
    const timer = setInterval(load, 15000);
    return () => { live = false; clearInterval(timer); };
  }, [address]);

  async function cancel(key: string) {
    setBusy(key);
    setStatus("Confirm in MetaMask...");
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const eth = (window as any).ethereum;
      await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x66eee" }] });
      const router = new Contract(ROUTER, ["function cancelOrder(bytes32)"], await new BrowserProvider(eth).getSigner());
      await (await router.cancelOrder(key, { maxFeePerGas: parseUnits("0.5", "gwei"), maxPriorityFeePerGas: parseUnits("0.03", "gwei") })).wait();
      setRows((r) => r.filter((o) => o.key !== key));
      setStatus("Order cancelled.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message.slice(0, 120) : "Cancel failed.");
    }
    setBusy("");
  }

  if (!address) return null;
  return (
    <div className="border-t border-zinc-800 pt-3 space-y-2">
      <div className="font-bold tracking-[0.14em] text-zinc-200">OPEN ORDERS</div>
      {!rows.length && !status && <p className="text-zinc-500">No open orders.</p>}
      {rows.map((o) => (
        <div key={o.key} className="flex items-center justify-between gap-2 border border-zinc-800 p-2">
          <div>
            <div className="font-bold text-white">{o.label}</div>
            <div className="text-zinc-500">${o.size.toFixed(2)} @ ${o.trigger.toLocaleString("en-US", { maximumFractionDigits: 2 })}</div>
          </div>
          <button disabled={!!busy} onClick={() => cancel(o.key)} className="border border-red-800 bg-red-950/40 px-2 py-1 font-bold text-red-200 disabled:opacity-50">CANCEL</button>
        </div>
      ))}
      {status && <p className="text-zinc-400 break-words">{status}</p>}
    </div>
  );
}

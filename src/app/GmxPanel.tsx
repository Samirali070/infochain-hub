"use client";
import { useEffect, useState } from "react";
import { GmxApiSdk } from "@gmx-io/sdk/v2";

const sdk = new GmxApiSdk({ chainId: 421614 });
const show = (v: unknown) =>
  JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x), 2);

export default function GmxPanel({ address }: { address: string }) {
  const [price, setPrice] = useState("loading...");
  const [positions, setPositions] = useState("Connect your wallet.");

  useEffect(() => {
    async function load() {
      try {
        const candles = (await sdk.fetchOhlcv({ symbol: "ETH", timeframe: "1m", limit: 2 })) as unknown as { timestamp: number; close: number }[];
        const last = [...candles].sort((a, b) => b.timestamp - a.timestamp)[0];
        setPrice(last ? `$${Number(last.close).toFixed(2)}` : "no data");
      } catch {
        setPrice("could not load");
      }
      if (!address) return setPositions("Connect your wallet.");
      try {
        const list = await sdk.fetchPositionsInfo({ address });
        setPositions(list.length ? show(list) : "No open positions.");
      } catch {
        setPositions("Could not load positions.");
      }
    }
    load();
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, [address]);

  return (
    <div className="border border-zinc-800 bg-zinc-950 p-4 space-y-2 text-[10px] text-zinc-300">
      <div className="font-bold tracking-wider text-cyan-200">GMX TESTNET // ETH {price}</div>
      <pre className="max-h-48 overflow-auto whitespace-pre-wrap">{positions}</pre>
    </div>
  );
}

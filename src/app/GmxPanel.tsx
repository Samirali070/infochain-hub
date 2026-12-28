"use client";
import Orders from "./Orders";
import CloseButton from "./CloseButton";
import { setTriggers, type Position } from "./gmx";
import { useEffect, useState } from "react";
import { GmxApiSdk } from "@gmx-io/sdk/v2";

const sdk = new GmxApiSdk({ chainId: 421614 });

type Raw = bigint | string | number | undefined;
type Pos = { marketAddress: string;
  indexName: string; isLong: boolean; sizeInUsd: Raw; collateralUsd: Raw;
  leverage: Raw; pnlAfterFees: Raw; pnlAfterFeesPercentage: Raw;
  entryPrice: Raw; markPrice: Raw; liquidationPrice: Raw;
};

const num = (v: Raw) => Number(v ?? 0) / 1e30;
const usd = (v: Raw) =>
  v === undefined ? "-" : `$${num(v).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

export default function GmxPanel({ address }: { address: string }) {
  const [price, setPrice] = useState("...");
  const [positions, setPositions] = useState<Pos[]>([]);
  const [note, setNote] = useState("Loading...");
  const [slDraft, setSlDraft] = useState<Record<string, string>>({});
  const [tpDraft, setTpDraft] = useState<Record<string, string>>({});
  const [orderBusy, setOrderBusy] = useState<Record<string, boolean>>({});
  const [orderMsg, setOrderMsg] = useState<Record<string, string>>({});

  useEffect(() => {
    async function load() {
      try {
        const c = (await sdk.fetchOhlcv({ symbol: "ETH", timeframe: "1m", limit: 2 })) as unknown as { timestamp: number; close: number }[];
        const last = [...c].sort((a, b) => b.timestamp - a.timestamp)[0];
        setPrice(last ? `$${Number(last.close).toFixed(2)}` : "-");
      } catch {
        setPrice("-");
      }
      if (!address) {
        setPositions([]);
        return setNote("Connect your wallet.");
      }
      try {
        const list = (await sdk.fetchPositionsInfo({ address })) as unknown as Pos[];
        setPositions(list);
        setNote(list.length ? "" : "No open positions.");
      } catch {
        setNote("Could not update positions.");
      }
    }
    load();
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, [address]);

  return (
    <div className="border border-zinc-800 bg-[#0c0f13] p-4 space-y-3 text-[10px]">
      <div className="flex justify-between font-bold tracking-[0.14em]">
        <span className="text-zinc-200">GMX POSITIONS // TESTNET</span>
        <span className="text-cyan-200">ETH {price}</span>
      </div>
      {note && <p className="text-zinc-500">{note}</p>}
      {positions.map((p, i) => {
        const up = num(p.pnlAfterFees) >= 0;
        const rows = [
          ["SIZE", usd(p.sizeInUsd)],
          ["COLLATERAL", usd(p.collateralUsd)],
          ["ENTRY", usd(p.entryPrice)],
          ["MARK", usd(p.markPrice)],
        ];
        return (
          <div key={i} className="border border-zinc-800 p-3 space-y-2">
            <div className="flex justify-between text-[11px] font-bold">
              <span className={p.isLong ? "text-emerald-300" : "text-red-300"}>
                {p.isLong ? "LONG" : "SHORT"} {p.indexName} · {(Number(p.leverage ?? 0) / 10000).toFixed(1)}x
              </span>
              <span className={up ? "text-emerald-300" : "text-red-300"}>
                {up ? "+" : ""}{usd(p.pnlAfterFees)} ({(Number(p.pnlAfterFeesPercentage ?? 0) / 100).toFixed(2)}%)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {rows.map(([label, value]) => (
                <div key={label}>
                  <div className="text-zinc-500">{label}</div>
                  <div className="font-bold text-white">{value}</div>
                </div>
              ))}
            </div>
            <div className="flex justify-between border-t border-zinc-800 pt-2">
              <span className="text-zinc-500">LIQUIDATION PRICE</span>
              <span className="font-bold text-amber-300">{usd(p.liquidationPrice)}</span>
            </div>
            <div className="border-t border-zinc-800 pt-2 space-y-1.5">
              <div className="grid grid-cols-2 gap-1.5">
                <div className="flex gap-1">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder="SL $"
                    value={slDraft[`${p.marketAddress}-${p.isLong}`] || ""}
                    onChange={(e) => setSlDraft((prev) => ({ ...prev, [`${p.marketAddress}-${p.isLong}`]: e.target.value }))}
                    className="w-full min-w-0 border border-zinc-800 bg-black px-1.5 py-1 text-[10px] text-white"
                  />
                  <button
                    disabled={orderBusy[`${p.marketAddress}-${p.isLong}-SL`]}
                    onClick={async () => {
                      const key = `${p.marketAddress}-${p.isLong}`;
                      const val = Number(slDraft[key]);
                      if (!val || val <= 0) return;
                      setOrderBusy((prev) => ({ ...prev, [`${key}-SL`]: true }));
                      try {
                        await setTriggers(p as unknown as Position, address, Number(slDraft[key]), Number(tpDraft[key]));
                        setOrderMsg((prev) => ({ ...prev, [key]: "SL/TP sent." }));
                      } catch (err) {
                        setOrderMsg((prev) => ({ ...prev, [key]: err instanceof Error ? err.message.slice(0, 80) : "SL failed." }));
                      }
                      setOrderBusy((prev) => ({ ...prev, [`${key}-SL`]: false }));
                    }}
                    className="px-2 py-1 border border-red-800/80 bg-red-950/40 text-red-200 text-[9px] font-bold disabled:opacity-40 whitespace-nowrap"
                  >
                    SL
                  </button>
                </div>
                <div className="flex gap-1">
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder="TP $"
                    value={tpDraft[`${p.marketAddress}-${p.isLong}`] || ""}
                    onChange={(e) => setTpDraft((prev) => ({ ...prev, [`${p.marketAddress}-${p.isLong}`]: e.target.value }))}
                    className="w-full min-w-0 border border-zinc-800 bg-black px-1.5 py-1 text-[10px] text-white"
                  />
                  <button
                    disabled={orderBusy[`${p.marketAddress}-${p.isLong}-TP`]}
                    onClick={async () => {
                      const key = `${p.marketAddress}-${p.isLong}`;
                      const val = Number(tpDraft[key]);
                      if (!val || val <= 0) return;
                      setOrderBusy((prev) => ({ ...prev, [`${key}-TP`]: true }));
                      try {
                        await setTriggers(p as unknown as Position, address, Number(slDraft[key]), Number(tpDraft[key]));
                        setOrderMsg((prev) => ({ ...prev, [key]: "SL/TP sent." }));
                      } catch (err) {
                        setOrderMsg((prev) => ({ ...prev, [key]: err instanceof Error ? err.message.slice(0, 80) : "TP failed." }));
                      }
                      setOrderBusy((prev) => ({ ...prev, [`${key}-TP`]: false }));
                    }}
                    className="px-2 py-1 border border-emerald-800/80 bg-emerald-950/40 text-emerald-200 text-[9px] font-bold disabled:opacity-40 whitespace-nowrap"
                  >
                    TP
                  </button>
                </div>
              </div>
              {orderMsg[`${p.marketAddress}-${p.isLong}`] && (
                <p className="text-[9px] text-zinc-400">{orderMsg[`${p.marketAddress}-${p.isLong}`]}</p>
              )}
            </div>
            <CloseButton position={p} address={address} />
          </div>
        );
      })}
      <Orders address={address} />
    </div>
  );
}

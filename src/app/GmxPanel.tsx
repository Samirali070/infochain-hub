"use client";
import Orders, { type OrderSnapshot } from "./Orders";
import CloseButton from "./CloseButton";
import { setTriggers, type Position } from "./gmx";
import { validateTriggers,triggerObservation } from "./triggerValidation";
import { useEffect, useState, useRef } from "react";
import { GmxApiSdk } from "@gmx-io/sdk/v2";

const sdk = new GmxApiSdk({ chainId: 421614 });

type Raw = bigint | string | number | undefined;
type Pos = Position & {
  collateralUsd: Raw;
  leverage: Raw; pnlAfterFees: Raw; pnlAfterFeesPercentage: Raw;
  entryPrice: Raw; liquidationPrice: Raw;
};

const num = (v: Raw) => Number(v ?? 0) / 1e30;
const usd = (v: Raw) =>
  v === undefined ? "-" : `$${num(v).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

export default function GmxPanel({ address }: { address: string }) {
  const [snapshot, setSnapshot] = useState<OrderSnapshot | null>(null);
  const [price, setPrice] = useState("...");
  const [positions, setPositions] = useState<Pos[]>([]);
  const [note, setNote] = useState("Loading...");
  const [slDraft, setSlDraft] = useState<Record<string, string>>({});
  const [tpDraft, setTpDraft] = useState<Record<string, string>>({});
  const submitLock = useRef(new Set<string>());
  const [orderBusy, setOrderBusy] = useState<Record<string, boolean>>({});
  const [orderMsg, setOrderMsg] = useState<Record<string, string>>({});

  useEffect(() => {
    let active=true;setPositions([]);setNote("Loading...");
    async function load() {
      try {
        const c = (await sdk.fetchOhlcv({ symbol: "ETH", timeframe: "1m", limit: 2 })) as unknown as { timestamp: number; close: number }[];
        const last = [...c].sort((a, b) => b.timestamp - a.timestamp)[0];
        if(active)setPrice(last ? `$${Number(last.close).toFixed(2)}` : "-");
      } catch {
        if(active)setPrice("-");
      }
      if(!active)return;
      if (!address) {
        setPositions([]);
        return setNote("Connect your wallet.");
      }
      try {
        const raw=await sdk.fetchPositionsInfo({address});
        if(!active)return;
        if(raw.some(p=>p.account.toLowerCase()!==address.toLowerCase()))throw Error("Account positions unavailable.");
        const list=raw as unknown as Pos[];
        setPositions(list);
        setNote(list.length ? "" : "No open positions.");
      } catch {
        if(active){setPositions([]);setNote("Could not update positions.");}
      }
    }
    load();
    const timer = setInterval(load, 15000);
    return () => {active=false;clearInterval(timer);};
  }, [address]);

  return (
    <div className="border border-zinc-800 bg-[#0c0f13] p-4 space-y-3 text-[10px]">
      <div className="flex justify-between font-bold tracking-[0.14em]">
        <span className="text-zinc-200">GMX POSITIONS // TESTNET</span>
        <span className="text-cyan-200">ETH {price}</span>
      </div>
      {note && <p className="text-zinc-500">{note}</p>}
      {positions.map((p) => {
        const key = `${address}-${p.marketAddress}-${p.collateralTokenAddress}-${p.isLong}`;
        const up = num(p.pnlAfterFees) >= 0;

        const loadedOrders =
          snapshot?.address === address ? snapshot.rows : null;

        const triggers = (loadedOrders ?? []).filter(o =>
          o.marketAddress.toLowerCase() === p.marketAddress.toLowerCase() &&
          o.isLong === p.isLong &&
          o.collateralTokenAddress.toLowerCase() === p.collateralTokenAddress.toLowerCase() &&
          (o.orderType === 5 || o.orderType === 6)
        );
        const rows = [
          ["SIZE", usd(p.sizeInUsd)],
          ["COLLATERAL", usd(p.collateralUsd)],
          ["ENTRY", usd(p.entryPrice)],
          ["MARK", usd(p.markPrice)],
        ];
        return (
          <div key={key} className="border border-zinc-800 p-3 space-y-2">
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
            <div className="border-t border-zinc-800 pt-2 space-y-2">

              <div className="grid grid-cols-2 gap-2">
                <label className="text-red-300">
                  STOP LOSS
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder="SL $"
                    disabled={orderBusy[key]}
                    value={slDraft[key] || ""}
                    onChange={e => setSlDraft(prev => ({
                      ...prev, [key]: e.target.value
                    }))}
                    className="mt-1 w-full min-w-0 border border-zinc-800 bg-black px-2 py-2 text-white"
                  />
                </label>

                <label className="text-emerald-300">
                  TAKE PROFIT
                  <input
                    type="number"
                    min="0"
                    step="any"
                    placeholder="TP $"
                    disabled={orderBusy[key]}
                    value={tpDraft[key] || ""}
                    onChange={e => setTpDraft(prev => ({
                      ...prev, [key]: e.target.value
                    }))}
                    className="mt-1 w-full min-w-0 border border-zinc-800 bg-black px-2 py-2 text-white"
                  />
                </label>
              </div>

              <button
                disabled={orderBusy[key] || !address}
                onClick={async () => {
                  if (submitLock.current.has(key)) return;

                  submitLock.current.add(key);
                  setOrderBusy(prev => ({ ...prev, [key]: true }));

                  try {
                    const sl = Number(slDraft[key] || 0);
                    const tp = Number(tpDraft[key] || 0);
                    validateTriggers(p.isLong, num(p.markPrice),
                      p.liquidationPrice === undefined ? undefined : num(p.liquidationPrice), sl, tp);

                    setOrderMsg(prev => ({
                      ...prev, [key]: "Confirm in MetaMask..."
                    }));

                    await setTriggers(p, address, sl, tp);

                    setOrderMsg(prev => ({
                      ...prev, [key]: "SL/TP orders submitted. Check open orders."
                    }));

                    setSlDraft(prev => ({ ...prev, [key]: "" }));
                    setTpDraft(prev => ({ ...prev, [key]: "" }));

                  } catch (e) {
                    setOrderMsg(prev => ({
                      ...prev,
                      [key]: e instanceof Error ? e.message : "SL/TP failed."
                    }));
                  } finally {
                    submitLock.current.delete(key);
                    setOrderBusy(prev => ({ ...prev, [key]: false }));
                  }
                }}
                className="w-full border border-cyan-800 bg-cyan-950/40 py-2 font-bold text-cyan-200 disabled:opacity-40"
              >
                {orderBusy[key] ? "SUBMITTING..." : "SET SL / TP (1 TX)"}
              </button>

              <p className="text-zinc-500 text-[9px]">
                Creates new trigger orders. Cancel existing orders before replacing them.
              </p>

              {orderMsg[key] && (
                <p className="text-[9px] text-zinc-300 break-words">
                  {orderMsg[key]}
                </p>
              )}
            </div>
            <div className="border-t border-zinc-800 pt-2 space-y-2">
              <div className="font-bold text-zinc-400">
                OPEN SL/TP // POSITION MATCH
              </div>

              <div className="flex flex-wrap gap-3 text-[10px] text-zinc-400">
                <span>SL · {triggerObservation(p,loadedOrders===null?null:triggers,6)}</span>
                <span>TP · {triggerObservation(p,loadedOrders===null?null:triggers,5)}</span>
              </div>
              {loadedOrders === null ? (
                <p className="text-amber-300">Order data unavailable.</p>
              ) : triggers.length === 0 ? (
                <p className="text-zinc-500">No matching trigger orders.</p>
              ) : (
                <>
                  {triggers.map(o => (
                    <div key={o.key} className="flex justify-between gap-2">
                      <span className={o.orderType === 6
                        ? "text-red-300" : "text-emerald-300"}>
                        {o.orderType === 6 ? "SL" : "TP"} @ {o.trigger > 0
                          ? `$${o.trigger.toLocaleString("en-US", { maximumFractionDigits: 2 })}`
                          : "Unavailable"}
                      </span>
                      <span className="text-zinc-400">
                        Size ${o.size.toFixed(2)}{o.isFrozen ? " · FROZEN" : ""}
                      </span>
                    </div>
                  ))}

                  <p className="text-amber-300 text-[9px]">
                    Observed requests only; execution and position protection are not guaranteed.
                  </p>
                </>
              )}
            </div>

            <CloseButton position={p} address={address} />
          </div>
        );
      })}
      <Orders address={address} onSnapshot={setSnapshot} />
    </div>
  );
}

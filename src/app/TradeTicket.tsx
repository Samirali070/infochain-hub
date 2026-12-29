"use client";
import { useEffect, useRef, useState } from "react";
import { chainAllows } from "./chain";
import { marketInfo, openPosition, usdcBalance } from "./gmx";
import { estimateEntryLiquidation } from "./triggerValidation";

export default function TradeTicket({
  address = "0x71C9...492b",
  maxLeverage = 5,
  stopped = false,
  onMarketChange,
}: {
  address?: string;
  maxLeverage?: number;
  stopped?: boolean;
  onMarketChange?: (symbol: string) => void;
}) {
  const [name, setName] = useState<"BTC" | "ETH" | "LINK">("BTC");
  const [isLong, setLong] = useState(true);
  const [margin, setMargin] = useState("5");
  const [leverage, setLeverage] = useState(2);
  const [stopLoss, setStopLoss] = useState("");
  const [takeProfit, setTakeProfit] = useState("");
  const [limitPrice, setLimitPrice] = useState("");
  const [orderType, setOrderType] = useState<"market" | "limit">("market");
  const [price, setPrice] = useState(0);
  const [minColFactor, setMinColFactor] = useState(0.005);
  const [balance, setBalance] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [txHash, setTxHash] = useState("");
  const lock = useRef(false);

  const max = Math.max(1, Math.min(10, maxLeverage));
  const lev = Math.min(leverage, max);
  const usd = Number(margin) || 0;
  const sizeUsd = usd * lev;
  const liq = estimateEntryLiquidation(price, lev, minColFactor, isLong);
  const money = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

  useEffect(() => {
    let live = true;
    const load = () =>
      marketInfo(name)
        .then((m) => { if (live) { setPrice(m.price); setMinColFactor(m.minCollateralFactor); } })
        .catch(() => live && setPrice(0));
    setPrice(0);
    load();
    const t = setInterval(load, 15000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [name]);

  useEffect(() => {
    if (address)
      usdcBalance(address)
        .then(setBalance)
        .catch(() => setBalance(null));
  }, [address, busy]);

  async function open() {
    if (lock.current || stopped) return;
    lock.current = true;
    setBusy(true);
    setTxHash("");
    try {
      setStatus("Checking your on-chain limits...");
      if (!(await chainAllows(address, usd, lev)))
        throw new Error("Blocked by your guardrails: over your limit, or trading is stopped.");
      const slNum = stopLoss.trim() ? Number(stopLoss) : undefined;
      if (slNum !== undefined) {
        if (!Number.isFinite(slNum) || slNum <= 0) throw new Error("Invalid Stop Loss price.");
        if (isLong && price > 0 && slNum >= price) throw new Error("LONG Stop Loss must be below mark price.");
        if (!isLong && price > 0 && slNum <= price) throw new Error("SHORT Stop Loss must be above mark price.");
      }
      setStatus(slNum ? "Confirm position (and SL) in MetaMask..." : "Confirm in MetaMask, then waiting for GMX...");
      const tpNum = takeProfit.trim() ? Number(takeProfit) : undefined;
      if (tpNum !== undefined) {
        if (!Number.isFinite(tpNum) || tpNum <= 0) throw new Error("Invalid Take Profit price.");
        if (isLong && price > 0 && tpNum <= price) throw new Error("LONG Take Profit must be above mark price.");
        if (!isLong && price > 0 && tpNum >= price) throw new Error("SHORT Take Profit must be below mark price.");
      }
      const limNum = orderType === "limit" ? Number(limitPrice) : undefined;
      if (limNum !== undefined && (!Number.isFinite(limNum) || limNum <= 0)) throw new Error("Invalid Limit price.");
      if (limNum && (slNum || tpNum)) {
        throw new Error("Place the limit entry first, then set SL/TP after execution.");
      }

      const result = await openPosition(address, name, isLong, usd, lev, slNum, tpNum, limNum);
      setTxHash(result.hash);
      setStatus(result.receiptConfirmed
        ? "Order transaction confirmed. GMX execution is not yet verified; check open orders and trade history."
        : "Transaction submitted; receipt not verified. Check the transaction before retrying.");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e ?? "");
      const code = (e as { code?: number | string })?.code;
      const declined = code === 4001 || code === "ACTION_REJECTED" || /user rejected|rejected|denied|4001/i.test(msg);
      setStatus(declined ? "Transaction declined." : msg.slice(0, 140) || "Order failed.");
    }
    lock.current = false;
    setBusy(false);
  }

  const tab = (on: boolean, color = "bg-zinc-800 text-white") =>
    `py-2.5 rounded font-bold tracking-wider border transition-colors disabled:opacity-50 ${on ? `border-zinc-600 ${color}` : "border-zinc-800 text-zinc-400 hover:border-zinc-600"}`;

  return (
    <div className="w-full min-w-0 font-mono">
      <div className="w-full border border-zinc-800 bg-[#0d1015] rounded-md p-3 space-y-3 text-[11px]">
        <div className="font-bold tracking-[0.14em] text-zinc-200">
          INFOCHAIN TRADE // GMX TESTNET
        </div>
        <div className="grid grid-cols-3 gap-1">
          {(["BTC", "ETH", "LINK"] as const).map((n) => (
            <button key={n} disabled={busy} onClick={() => { setName(n); onMarketChange?.(n); }} className={tab(name === n)}>
              {n}/USD
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-1">
          <button
            disabled={busy}
            onClick={() => setLong(true)}
            className={tab(isLong, "bg-emerald-950/60 text-emerald-300")}
          >
            LONG
          </button>
          <button
            disabled={busy}
            onClick={() => setLong(false)}
            className={tab(!isLong, "bg-red-950/60 text-red-300")}
          >
            SHORT
          </button>
        </div>
        <div className="grid grid-cols-2 gap-1" aria-label="Order type">
          {(["market","limit"] as const).map(type => <button key={type} type="button" disabled={busy} onClick={()=>{setOrderType(type); if(type==="limit"){setStopLoss("");setTakeProfit("");} else setLimitPrice("");}} className={tab(orderType===type)}>{type.toUpperCase()}</button>)}
        </div>
        <label className="block text-zinc-400">
          <span className="flex justify-between gap-2">
            <span>MARGIN (USDC.SG)</span>
            <span>BALANCE {balance === null ? "-" : balance.toFixed(2)}</span>
          </span>
          <input
            type="number"
            min="0.01"
            step="0.01"
            disabled={busy}
            value={margin}
            onChange={(e) => setMargin(e.target.value)}
            className="mt-1 w-full border border-zinc-800 bg-black px-2 py-2 text-sm text-white"
          />
        </label>
        <label className="block text-zinc-500">
          <span className="flex justify-between">
            <span>LEVERAGE (YOUR CAP {max}x)</span>
            <span className="font-bold text-cyan-200">{lev}x</span>
          </span>
          <input
            type="range"
            min={1}
            max={max}
            value={lev}
            disabled={busy}
            onChange={(e) => setLeverage(Number(e.target.value))}
            className="w-full accent-cyan-300"
          />
        </label>
        {orderType === "market" ? <div className="space-y-2">
          <div className="text-zinc-400">SL / TP <span className="text-zinc-500">(optional)</span></div>
          <div className="grid grid-cols-2 gap-2">        <label className="block min-w-0 text-zinc-400">
          <span className="flex flex-wrap justify-between gap-1">
            <span>Stop loss ($)</span>
            <span className="text-zinc-600">{isLong ? "< mark" : "> mark"}</span>
          </span>
          <input
            type="number"
            min="0"
            step="any"
            placeholder={price ? (isLong ? (price * 0.95).toFixed(2) : (price * 1.05).toFixed(2)) : "Optional"}
            disabled={busy}
            value={stopLoss}
            onChange={(e) => setStopLoss(e.target.value)}
            className="mt-1 w-full border border-zinc-800 bg-black px-2 py-1.5 text-sm text-white"
          />
        </label>
                <label className="block min-w-0 text-zinc-400">
          <span className="flex flex-wrap justify-between gap-1">
            <span>Take profit ($)</span>
            <span className="text-zinc-600">{isLong ? "> mark" : "< mark"}</span>
          </span>
          <input
            type="number"
            min="0"
            step="any"
            placeholder={price ? (isLong ? (price * 1.1).toFixed(2) : (price * 0.9).toFixed(2)) : "Optional"}
            disabled={busy}
            value={takeProfit}
            onChange={(e) => setTakeProfit(e.target.value)}
            className="mt-1 w-full border border-zinc-800 bg-black px-2 py-1.5 text-sm text-white"
          />
        </label>
</div></div> : <div className="space-y-2">        <label className="block text-zinc-500">
          <span className="flex justify-between">
            <span>LIMIT ENTRY PRICE ($)</span>
            <span className="text-zinc-600">Required</span>
          </span>
          <input
            type="number"
            min="0"
            step="any"
            placeholder={price ? price.toFixed(2) : "Market"}
            disabled={busy}
            value={limitPrice}
            onChange={(e) => setLimitPrice(e.target.value)}
            className="mt-1 w-full border border-zinc-800 bg-black px-2 py-1.5 text-sm text-white"
          />
        </label>
<p className="text-amber-300 text-[10px]">Set SL/TP after your limit order executes. GMX may restrict cancellation on testnet.</p></div>}
        <div className="space-y-1 border-t border-zinc-800 pt-2">
          {[
            ["MARK PRICE", price ? money(price) : "..."],
            ["COLLATERAL", money(usd)],
            ["POSITION SIZE", money(sizeUsd)],
            ["LEVERAGE", `${lev}x`],
            ["POSITION FEE", "N/A (via SDK)"],
            ["INITIAL EXEC. FEE", "0.001 ETH / order"],
            ["PRICE IMPACT", "N/A (via SDK)"],
            ["EST. LIQUIDATION*", price && liq !== undefined ? money(liq) : "-"],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between">
              <span className="text-zinc-500">{k}</span>
              <span className="font-bold text-white">{v}</span>
            </div>
          ))}
        </div>
        <button
          disabled={busy || stopped || !address || !price || usd <= 0 || (orderType === "limit" && !(Number(limitPrice)>0))}
          onClick={open}
          className={`w-full py-3 rounded border font-bold tracking-[0.14em] disabled:opacity-40 ${
            isLong
              ? "border-emerald-700 bg-emerald-950/50 text-emerald-200"
              : "border-red-700 bg-red-950/50 text-red-200"
          }`}
        >
          {!address ? "CONNECT WALLET" : `${orderType === "limit" ? "PLACE LIMIT" : "OPEN"} ${isLong ? "LONG" : "SHORT"} ${name}`}
        </button>
        {status && <p className="text-zinc-400 break-words" role="status">{status}</p>}
        {txHash && <a className="text-cyan-300 underline" href={`https://sepolia.arbiscan.io/tx/${txHash}`} target="_blank" rel="noreferrer">VIEW TRANSACTION</a>}
      </div>
    </div>
  );
}
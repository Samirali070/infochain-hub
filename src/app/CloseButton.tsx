"use client";
import { useRef, useState } from "react";
import { closePosition, type Position } from "./gmx";

export default function CloseButton({ position, address }: { position: unknown; address: string }) {
  const lock = useRef(false);
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [pct, setPct] = useState(1);
  const [hash, setHash] = useState("");

  async function onClick() {
    if (lock.current) return;
    if (!armed) return setArmed(true);
    lock.current = true;
    setHash("");
    setArmed(false);
    setBusy(true);
    setStatus("Confirm in MetaMask, then waiting for GMX...");
    try {
      const result = await closePosition(position as Position, address, pct);
      setHash(result.hash);
      setStatus(result.reductionObserved ? "Requested reduction observed; keeper order attribution unverified." : result.receiptConfirmed ? "Receipt confirmed; reduction not verified. Check GMX before retrying." : "Submitted; receipt not verified. Do not retry until checked.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message.slice(0, 120) : "Close failed.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1">
      <div className="flex gap-1">
        {[0.25, 0.5, 1].map((v) => (
          <button key={v} disabled={busy} onClick={() => { setPct(v); setArmed(false); }}
            className={`px-2 py-1 border text-[9px] font-bold ${pct === v ? "border-cyan-600 bg-cyan-950/50 text-cyan-200" : "border-zinc-800 text-zinc-500"}`}>
            {v * 100}%
          </button>
        ))}
      </div>
      
      <button disabled={busy} onClick={onClick}
        className={`px-2 py-1 border text-[9px] font-bold tracking-wider disabled:opacity-40 ${armed ? "border-red-500 bg-red-950/70 text-red-200" : "border-zinc-700 text-zinc-300"}`}>
        {armed ? `CONFIRM CLOSE ${pct * 100}%` : `CLOSE ${pct * 100}%`}
      </button>
      {status && <div className="text-[9px] text-zinc-400">{status}</div>}
      {hash && <a className="block text-[9px] text-cyan-300 underline" href={`https://sepolia.arbiscan.io/tx/${hash}`} target="_blank" rel="noreferrer">View close transaction</a>}
    </div>
  );
}

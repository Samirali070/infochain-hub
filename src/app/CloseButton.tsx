"use client";
import { useState } from "react";
import { closePosition, type Position } from "./gmx";

export default function CloseButton({ position, address }: { position: unknown; address: string }) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [pct, setPct] = useState(1);

  async function onClick() {
    if (!armed) return setArmed(true);
    setArmed(false);
    setBusy(true);
    setStatus("Confirm in MetaMask, then waiting for GMX...");
    try {
      const ok = await closePosition(position as Position, address, pct);
      setStatus(ok ? "Closed." : "Not executed. Check GMX Trades for the reason before retrying.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message.slice(0, 120) : "Close failed.");
    }
    setBusy(false);
  }

  return (
    <div className="space-y-1">
      <button disabled={busy} onClick={onClick}
        className={`px-2 py-1 border text-[9px] font-bold tracking-wider disabled:opacity-40 ${armed ? "border-red-500 bg-red-950/70 text-red-200" : "border-zinc-700 text-zinc-300"}`}>
        {armed ? "CONFIRM CLOSE" : "CLOSE"}
      </button>
      {status && <div className="text-[9px] text-zinc-400">{status}</div>}
    </div>
  );
}

"use client";
import { useState } from "react";
import { GmxApiSdk } from "@gmx-io/sdk/v2";
import { BrowserProvider, parseUnits } from "ethers";

const sdk = new GmxApiSdk({ chainId: 421614 });
type Pos = { marketAddress: string; collateralTokenAddress: string; isLong: boolean; sizeInUsd: bigint | string };
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

async function close(p: Pos, address: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const eth = (window as any).ethereum;
  await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x66eee" }] });
  const signer = await new BrowserProvider(eth).getSigner();
  const from = await signer.getAddress();
  if (!same(from, address)) throw new Error("Wrong wallet account selected.");

  const market = (await sdk.fetchMarkets()).find((m) => same(m.marketTokenAddress, p.marketAddress));
  const token = (await sdk.fetchTokens()).find((t) => same(t.address, p.collateralTokenAddress));
  if (!market || !token) throw new Error("Could not identify the position.");

  const order = await sdk.prepareOrder({
    kind: "decrease",
    orderType: "market",
    symbol: market.symbol,
    direction: p.isLong ? "long" : "short",
    size: BigInt(p.sizeInUsd),
    collateralToken: token.symbol,
    receiveToken: token.symbol,
    mode: "classic",
    from,
  });
  if (order.payloadType !== "transaction") throw new Error("Unexpected order type.");

  const tx = await signer.sendTransaction({
    to: order.payload.to,
    data: order.payload.data,
    value: BigInt(order.payload.value ?? 0),
    maxFeePerGas: parseUnits("0.5", "gwei"),
    maxPriorityFeePerGas: parseUnits("0.03", "gwei"),
  });
  await tx.wait();
}

export default function CloseButton({ position, address }: { position: unknown; address: string }) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  async function onClick() {
    if (!armed) return setArmed(true);
    setBusy(true);
    setStatus("Confirm in MetaMask...");
    try {
      await close(position as Pos, address);
      setStatus("Order sent. GMX closes it shortly.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message.slice(0, 120) : "Close failed.");
      setBusy(false);
    }
    setArmed(false);
  }

  return (
    <div className="space-y-1">
      <button disabled={busy} onClick={onClick} className="w-full py-2 border border-red-800 bg-red-950/40 font-bold tracking-wider text-red-200 disabled:opacity-50">
        {armed ? "CLICK AGAIN TO CLOSE" : "CLOSE POSITION"}
      </button>
      {status && <p className="text-zinc-400 break-words">{status}</p>}
    </div>
  );
}

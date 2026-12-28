"use client";
import { useState } from "react";
import { BrowserProvider, Contract, parseUnits } from "ethers";

const ADDRESS = "0x1969eDF8B47506D91f6733E8f3d7DE9c19272d05";
const ABI = [
  "function limits(address) view returns (uint256 maxTradeUsd, uint8 maxLeverage, bool killed)",
  "function setLimits(uint256 maxTradeUsd, uint8 maxLeverage)",
  "function setKill(bool killed)",
];
const fees = () => ({
  maxFeePerGas: parseUnits("0.5", "gwei"),
  maxPriorityFeePerGas: parseUnits("0.01", "gwei"),
});

export default function Guardrails() {
  const [open, setOpen] = useState(false);
  const [account, setAccount] = useState("");
  const [maxUsd, setMaxUsd] = useState("100");
  const [maxLev, setMaxLev] = useState("5");
  const [saved, setSaved] = useState("");
  const [killed, setKilled] = useState(false);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function getContract() {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const eth = (window as any).ethereum;
    if (!eth) throw new Error("Install MetaMask to continue.");
    await eth.request({ method: "eth_requestAccounts" });
    await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x66eee" }] });
    const signer = await new BrowserProvider(eth).getSigner();
    return { contract: new Contract(ADDRESS, ABI, signer), user: await signer.getAddress() };
  }

  async function load() {
    const { contract, user } = await getContract();
    const l = await contract.limits(user);
    setAccount(user);
    setSaved(`$${l.maxTradeUsd} per trade, ${l.maxLeverage}x leverage`);
    setKilled(l.killed);
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setStatus("Waiting for wallet and network...");
    try {
      await action();
      setStatus("Done.");
    } catch (e) {
      setStatus(e instanceof Error ? e.message.slice(0, 140) : "Something went wrong.");
    }
    setBusy(false);
  }

  const save = () => run(async () => {
    const { contract } = await getContract();
    await (await contract.setLimits(BigInt(maxUsd), Number(maxLev), fees())).wait();
    await load();
  });

  const toggleKill = () => run(async () => {
    const { contract } = await getContract();
    await (await contract.setKill(!killed, fees())).wait();
    await load();
  });

  const button = "w-full border border-zinc-700 rounded px-3 py-2 hover:bg-zinc-800 disabled:opacity-50";
  const input = "w-full bg-black border border-zinc-700 rounded px-2 py-1 mt-1";

  return (
    <div className="fixed bottom-4 right-4 z-[100] w-64 text-sm text-zinc-200">
      {open && (
        <div className="mb-2 space-y-3 rounded-lg border border-zinc-700 bg-zinc-950 p-3">
          {!account ? (
            <button className={button} disabled={busy} onClick={() => run(load)}>Connect wallet</button>
          ) : (
            <>
              <p className="text-zinc-400">{account.slice(0, 6)}...{account.slice(-4)}</p>
              <p>Saved: {saved}</p>
              <label className="block">Max trade (USD)
                <input className={input} type="number" min="0" value={maxUsd} onChange={(e) => setMaxUsd(e.target.value)} />
              </label>
              <label className="block">Max leverage
                <input className={input} type="number" min="0" max="255" value={maxLev} onChange={(e) => setMaxLev(e.target.value)} />
              </label>
              <button className={button} disabled={busy} onClick={save}>Save limits</button>
              <button className={`${button} ${killed ? "text-emerald-400" : "text-red-400"}`} disabled={busy} onClick={toggleKill}>
                {killed ? "Resume trading" : "Stop all trading"}
              </button>
            </>
          )}
          <p className="break-words text-zinc-400">{status}</p>
        </div>
      )}
      <button className={`${button} bg-zinc-950`} onClick={() => setOpen(!open)}>
        Guardrails{killed ? " (stopped)" : ""}
      </button>
    </div>
  );
}

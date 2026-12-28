"use client";
import { GmxApiSdk } from "@gmx-io/sdk/v2";
import { useState } from "react";
import { BrowserProvider, Contract, ZeroAddress, ZeroHash, parseUnits, formatEther } from "ethers";

const ROUTER = "0x3Fb6d5429612588510341eA60AacC282dB264295";
const VAULT = "0x1b8AC606de71686fd2a1AEDEcb6E0EFba28909a2";
const ABI = [
  "function multicall(bytes[] data) payable returns (bytes[])",
  "function sendWnt(address receiver, uint256 amount) payable",
  "function createOrder(((address,address,address,address,address,address,address[]),(uint256,uint256,uint256,uint256,uint256,uint256,uint256,uint256),uint8,uint8,bool,bool,bool,bytes32,bytes32[])) payable returns (bytes32)",
];
type Pos = { marketAddress: string; collateralTokenAddress: string; isLong: boolean; sizeInUsd: bigint | string; markPrice: bigint | string };

async function close(p: Pos, address: string) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const eth = (window as any).ethereum;
  await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x66eee" }] });
  const signer = await new BrowserProvider(eth).getSigner();
  const from = await signer.getAddress();
  if (from.toLowerCase() !== address.toLowerCase()) throw new Error("Wrong wallet account selected.");

  // Accept at most 2% worse than the current price (contract format for ETH).
  const sdk = new GmxApiSdk({ chainId: 421614 });
  const same = (x: string, y: string) => x.toLowerCase() === y.toLowerCase();
  const market = (await sdk.fetchMarkets()).find((m) => same(m.marketTokenAddress, p.marketAddress));
  const index = (await sdk.fetchTokens()).find((t) => market && same(t.address, market.indexTokenAddress));
  if (!index) throw new Error("Unknown market. Close it on GMX instead.");
  const worst = (BigInt(p.markPrice) * BigInt(p.isLong ? 98 : 102)) / BigInt(100) / BigInt("1" + "0".repeat(index.decimals));
  const zero = ZeroAddress;
  const router = new Contract(ROUTER, ABI, signer);
  let fee = parseUnits("0.001", "ether");

  for (let attempt = 0; attempt < 3; attempt++) {
    const order = [
      [from, zero, zero, zero, p.marketAddress, p.collateralTokenAddress, []],
      [BigInt(p.sizeInUsd), 0, 0, worst, fee, 0, 0, 0],
      4, 0, p.isLong, false, false, ZeroHash, [],
    ];
    const calls = [
      router.interface.encodeFunctionData("sendWnt", [VAULT, fee]),
      router.interface.encodeFunctionData("createOrder", [order]),
    ];
    try {
      const tx = await router.multicall(calls, { value: fee, maxFeePerGas: parseUnits("0.5", "gwei"), maxPriorityFeePerGas: parseUnits("0.03", "gwei") });
      await tx.wait();
      return;
    } catch (e) {
      const data = String((e as { data?: string }).data ?? "");
      if (!data.startsWith("0x5dac504d")) throw e;
      const min = BigInt("0x" + data.slice(10, 74));
      fee = (min * BigInt(13)) / BigInt(10);
      if (fee > parseUnits("0.01", "ether")) throw new Error("GMX fee too high: " + formatEther(min) + " ETH");
    }
  }
  throw new Error("Could not set the GMX fee. Try again.");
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

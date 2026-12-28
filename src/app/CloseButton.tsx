"use client";
import { useState } from "react";
import { BrowserProvider, Contract, ZeroAddress, ZeroHash, parseUnits } from "ethers";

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
  const worst = (BigInt(p.markPrice) * BigInt(p.isLong ? 98 : 102)) / BigInt(100) / BigInt("1000000000000000000");
  const fee = parseUnits("0.001", "ether");
  const zero = ZeroAddress;
  const order = [
    [from, zero, zero, zero, p.marketAddress, p.collateralTokenAddress, []],
    [BigInt(p.sizeInUsd), 0, 0, worst, fee, 0, 0, 0],
    4, 0, p.isLong, false, false, ZeroHash, [],
  ];

  const router = new Contract(ROUTER, ABI, signer);
  const calls = [
    router.interface.encodeFunctionData("sendWnt", [VAULT, fee]),
    router.interface.encodeFunctionData("createOrder", [order]),
  ];
  const options = { value: fee, maxFeePerGas: parseUnits("0.5", "gwei"), maxPriorityFeePerGas: parseUnits("0.03", "gwei") };
  await router.multicall.staticCall(calls, { value: fee }); // dry run first
  const tx = await router.multicall(calls, options);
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

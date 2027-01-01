"use client";
import { useEffect, useRef, useState } from "react";
import { Contract, parseUnits, JsonRpcProvider, AbiCoder, keccak256 } from "ethers";
import {receiptOutcome} from "./txLifecycle";
import {strictSigner,assertWalletContext} from "./walletAccess";
import { sdk } from "./gmx";

const ROUTER = "0x3Fb6d5429612588510341eA60AacC282dB264295";
const NAMES: Record<number, string> = { 2: "MARKET OPEN", 3: "LIMIT ENTRY", 4: "MARKET CLOSE", 5: "TAKE PROFIT", 6: "STOP LOSS" };
export type Row = { collateralTokenAddress: string; isFrozen: boolean; marketAddress: string; isLong: boolean; orderType: number; key: string; label: string; size: number; sizeRaw:string; trigger: number; cancelDisabled?: boolean };

export type OrderSnapshot = {
  address: string;
  rows: Row[] | null;
};

async function cancellationFlags(types: number[]) {
  const flags = new Map<number, boolean>();
  const provider = new JsonRpcProvider(
    "https://sepolia-rollup.arbitrum.io/rpc"
  );

  try {
    const router = new Contract(ROUTER, [
      "function orderHandler() view returns (address)",
      "function dataStore() view returns (address)"
    ], provider);

    const handler = await router.orderHandler();
    const store = new Contract(
      await router.dataStore(),
      ["function getBool(bytes32) view returns (bool)"],
      provider
    );

    const abi = AbiCoder.defaultAbiCoder();
    const base = keccak256(
      abi.encode(["string"], ["CANCEL_ORDER_FEATURE_DISABLED"])
    );

    await Promise.all([...new Set(types)].map(async (type) => {
      const key = keccak256(abi.encode(
        ["bytes32", "address", "uint256"],
        [base, handler, type]
      ));
      flags.set(type, await store.getBool(key));
    }));
  } catch (e) {
    console.warn("Could not verify GMX cancellation flags", e);
  } finally {
    provider.destroy();
  }

  return flags;
}

async function loadOrders(address: string): Promise<Row[]> {
  const [orders, markets, tokens] = await Promise.all([sdk.fetchOrders({ address }), sdk.fetchMarkets(), sdk.fetchTokens()]);
  if(!Array.isArray(orders)||orders.some(o=>o.account.toLowerCase()!==address.toLowerCase()))throw Error("Account orders unavailable.");
  const flags = await cancellationFlags(
    (orders as unknown as { orderType: number }[])
      .map(o => Number(o.orderType))
  );
  return orders.map((o) => {
    const market = markets.find((m) => m.marketTokenAddress.toLowerCase() === o.marketAddress.toLowerCase());
    const index = tokens.find((t) => t.address.toLowerCase() === market?.indexTokenAddress.toLowerCase());
    return {
      key: o.key,
      marketAddress: o.marketAddress,
      collateralTokenAddress: o.initialCollateralTokenAddress,
      isFrozen: o.isFrozen,
      isLong: o.isLong,
      orderType: Number(o.orderType),
      cancelDisabled: flags.get(Number(o.orderType)),
      label: `${NAMES[o.orderType] ?? "ORDER"} · ${o.isLong ? "LONG" : "SHORT"} ${market?.symbol.split(" ")[0] ?? ""}`,
      size: Number(o.sizeDeltaUsd) / 1e30,
      sizeRaw:o.sizeDeltaUsd.toString(),
      trigger: index ? Number(o.triggerPrice) / 10 ** (30 - index.decimals) : 0,
    };
  });
}

export default function Orders({
  address, onSnapshot
}: {
  address: string;
  onSnapshot?: (value: OrderSnapshot) => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState("");
  const lock=useRef(false);
  const [attempted,setAttempted]=useState<string[]>([]);

  useEffect(() => {
    setRows([]);setAttempted([]);
    onSnapshot?.({ address, rows: null });
    if (!address) return;
    let live = true;
    const load = () => loadOrders(address)
      .then((r) => {
        if (live) {
          setRows(r);
          onSnapshot?.({ address, rows: r });
        }
      })
      .catch(() => {
        if (live) {
          setRows([]);
          setStatus("Could not load open orders.");
          onSnapshot?.({ address, rows: null });
        }
      });
    load();
    const timer = setInterval(load, 15000);
    return () => { live = false; clearInterval(timer); };
  }, [address, onSnapshot]);

  async function cancel(key: string) {
    if(lock.current||attempted.includes(key))return;
    lock.current=true;setBusy(key);
    setStatus("Confirm in MetaMask...");
    try {
      const order=rows.find(o=>o.key===key);
      if(!order||order.cancelDisabled!==false||(await cancellationFlags([order.orderType])).get(order.orderType)!==false)throw Error("GMX cancellation unavailable.");
      const router = new Contract(ROUTER, ["function cancelOrder(bytes32)"], await strictSigner(address));
      await assertWalletContext(window.ethereum,address);
      setAttempted(prev=>[...prev,key]);
      const tx=await router.cancelOrder(key, { maxFeePerGas: parseUnits("0.5", "gwei"), maxPriorityFeePerGas: parseUnits("0.03", "gwei") });
      let result;
      let receipt;
      try{receipt=await tx.wait();}catch(e){result=receiptOutcome(tx.hash,undefined,e);}
      result??=receiptOutcome(tx.hash,receipt);
      if(!result.receiptConfirmed){setStatus("Cancellation receipt unverified. Check "+result.hash);return;}
      try{
        const fresh=await loadOrders(address);
        setRows(fresh);onSnapshot?.({address,rows:fresh});
        setStatus(fresh.some(o=>o.key===key)?"Cancellation receipt confirmed; order still listed. Check GMX.":"Cancellation receipt confirmed; order no longer listed. Check trade history for outcome.");
      }catch{setRows([]);onSnapshot?.({address,rows:null});setStatus("Cancellation receipt confirmed; open-order state unavailable. Check "+result.hash);}
    } catch (e) {
      setStatus((e instanceof Error ? e.message.slice(0, 180) : "Cancel failed.")+" Check history before retrying.");
    }finally{lock.current=false;setBusy("");}
  }

  if (!address) return null;
  return (
    <div className="border-t border-zinc-800 pt-3 space-y-2">
      <div className="font-bold tracking-[0.14em] text-zinc-200">OPEN ORDERS</div>
      {!rows.length && !status && <p className="text-zinc-500">No open orders.</p>}
      {rows.map((o) => (
        <div key={o.key} className="flex items-center justify-between gap-2 border border-zinc-800 p-2">
          <div>
            <div className="font-bold text-white">{o.label}</div>
            <div className="text-zinc-500">${o.size.toFixed(2)} @ ${o.trigger.toLocaleString("en-US", { maximumFractionDigits: 2 })}</div>
          </div>
          <button disabled={!!busy || o.cancelDisabled !== false || attempted.includes(o.key)} onClick={() => cancel(o.key)} className="border border-red-800 bg-red-950/40 px-2 py-1 font-bold text-red-200 disabled:opacity-50">{o.cancelDisabled === true
      ? "GMX DISABLED"
      : o.cancelDisabled === undefined
        ? "UNAVAILABLE"
        : busy === o.key
          ? "CANCELLING..."
          : attempted.includes(o.key)?"CHECK TX":"CANCEL"}</button>
        </div>
      ))}
      {status && <p className="text-zinc-400 break-words">{status}</p>}
    </div>
  );
}

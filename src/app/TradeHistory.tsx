"use client";

import { useEffect, useState } from "react";
import { sdk } from "./gmx";

type Trade = {
  id: string;
  account: string;
  marketAddress?: string;
  isLong?: boolean;
  orderType: number;
  eventName: string;
  sizeDeltaUsd?: string;
  pnlUsd?: string;
  timestamp: number;
  transactionHash: string;
};

function usd(value: unknown) {
  if (
    typeof value !== "string" &&
    typeof value !== "bigint" &&
    typeof value !== "number"
  ) return "—";

  const n = Number(value) / 1e30;

  if (!Number.isFinite(n)) return "—";

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD"
  }).format(n);
}

function isTrade(value: unknown): value is Trade {
  if (typeof value !== "object" || value === null) return false;

  const r = value as Record<string, unknown>;

  return (
    typeof r.id === "string" &&
    typeof r.account === "string" &&
    typeof r.orderType === "number" &&
    typeof r.eventName === "string" &&
    typeof r.timestamp === "number" &&
    typeof r.transactionHash === "string"
  );
}

function orderName(type: number) {
  const names: Record<number, string> = {
    0: "MARKET SWAP",
    1: "LIMIT SWAP",
    2: "MARKET INCREASE",
    3: "LIMIT INCREASE",
    4: "MARKET DECREASE",
    5: "LIMIT DECREASE",
    6: "STOP LOSS",
    7: "LIQUIDATION"
  };

  return names[type] || `ORDER TYPE ${type}`;
}

export default function TradeHistory({
  address
}: {
  address: string;
}) {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [markets, setMarkets] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;

    setTrades([]);
    setError("");

    if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
      setLoading(false);
      return;
    }

    async function load() {
      setLoading(true);

      try {
        const response: unknown = await sdk.fetchTrades({
          address,
          limit: 50
        });

        const rows: unknown = Array.isArray(response)
          ? response
          : typeof response === "object" && response !== null
          ? (response as Record<string, unknown>).trades
          : undefined;

        if (!Array.isArray(rows) || !rows.every(isTrade)) {
          throw new Error("Unexpected GMX history format.");
        }

        const filtered = rows.filter(
          t => t.account.toLowerCase() === address.toLowerCase()
        );

        if (active) {
          setTrades(
            [...filtered].sort((a, b) => b.timestamp - a.timestamp)
          );
        }
      } catch (e) {
        if (active) {
          setError(
            e instanceof Error ? e.message : "History unavailable."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, [address, revision]);

  useEffect(() => {
    let active = true;

    sdk.fetchMarkets()
      .then(rows => {
        if (!active) return;

        setMarkets(Object.fromEntries(
          rows.map(m => [
            m.marketTokenAddress.toLowerCase(),
            m.symbol
          ])
        ));
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="border border-zinc-800 bg-[#0c0f13] p-4 space-y-3 text-[10px]">

      <div className="flex items-center justify-between">
        <span className="font-bold tracking-wider text-zinc-200">
          GMX TRADE HISTORY // TESTNET
        </span>

        <button
          disabled={!address || loading}
          onClick={() => setRevision(v => v + 1)}
          className="border border-zinc-700 px-2 py-1 text-cyan-200 disabled:opacity-40"
        >
          REFRESH
        </button>
      </div>

      {!address && (
        <p className="text-zinc-500">
          Connect your wallet to view trade history.
        </p>
      )}

      {loading && (
        <p className="text-zinc-400">Loading GMX history...</p>
      )}

      {error && (
        <p className="text-red-300 break-words">{error}</p>
      )}

      {address && !loading && !error && !trades.length && (
        <p className="text-zinc-500">No trade history returned.</p>
      )}

      <div className="max-h-[440px] overflow-y-auto space-y-2">

        {trades.map(t => {
          const market = t.marketAddress
            ? markets[t.marketAddress.toLowerCase()] ||
              t.marketAddress.slice(0, 10) + "..."
            : "—";

          const executed = t.eventName === "OrderExecuted";

          const validHash =
            /^0x[0-9a-fA-F]{64}$/.test(t.transactionHash);

          const timestamp = new Date(
            t.timestamp < 1e12 ? t.timestamp * 1000 : t.timestamp
          );

          return (
            <div key={t.id} className="border border-zinc-800 p-3 space-y-2">

              <div className="flex justify-between gap-2">
                <span className="font-bold text-white">{market}</span>

                <span className={
                  executed ? "text-emerald-300" : "text-zinc-400"
                }>
                  {t.eventName}
                </span>
              </div>

              <div className="text-zinc-400">
                {orderName(t.orderType)}
                {" · "}
                {typeof t.isLong === "boolean"
                  ? t.isLong ? "LONG" : "SHORT"
                  : "—"}
              </div>

              <div className="grid grid-cols-2 gap-2">

                <div>
                  <div className="text-zinc-500">SIZE DELTA</div>
                  <div className="font-bold text-white">
                    {usd(t.sizeDeltaUsd)}
                  </div>
                </div>

                <div>
                  <div className="text-zinc-500">GMX PNL</div>
                  <div className={
                    executed && t.pnlUsd != null && Number(t.pnlUsd) < 0
                      ? "font-bold text-red-300"
                      : "font-bold text-zinc-200"
                  }>
                    {executed ? usd(t.pnlUsd) : "—"}
                  </div>
                </div>

              </div>

              <div className="flex justify-between border-t border-zinc-800 pt-2">
                <span className="text-zinc-500">
                  {timestamp.toLocaleString("en-GB")}
                </span>

                {validHash && (
                  <a
                    href={`https://sepolia.arbiscan.io/tx/${t.transactionHash}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-cyan-300 hover:underline"
                  >
                    VIEW TX
                  </a>
                )}
              </div>

            </div>
          );
        })}

      </div>

      <p className="text-zinc-600">
        Latest 50 GMX trade events · Arbitrum Sepolia
      </p>
    </div>
  );
}

"use client";

import React, { useMemo, useState } from "react";

const TRADINGVIEW_SYMBOL_MAP: Record<string, string> = {
  BTC: "BINANCE:BTCUSDT",
  WBTC: "BINANCE:BTCUSDT",
  ETH: "BINANCE:ETHUSDT",
  LINK: "BINANCE:LINKUSDT",
  ARB: "BINANCE:ARBUSDT",
};

export default function App() {
  const [tradeChartSymbol, setTradeChartSymbol] = useState("ETH");
  const [chartInterval, setChartInterval] = useState("60");
  const [lang, setLang] = useState("en");

  const activeChartSymbol = useMemo(() => {
    if (typeof tradeChartSymbol === "string" && tradeChartSymbol.trim()) {
      const normalized = tradeChartSymbol.trim().toUpperCase();
      return TRADINGVIEW_SYMBOL_MAP[normalized] || `BINANCE:${normalized}USDT`;
    }
    return "BINANCE:ETHUSDT";
  }, [tradeChartSymbol]);

  const tradingViewEmbedUrl = useMemo(() => {
    const params = new URLSearchParams({
      symbol: activeChartSymbol,
      interval: chartInterval,
      theme: "dark",
      style: "1",
      locale: lang === "da" ? "da_DK" : "en",
      toolbar_bg: "#0d1015",
      enable_publishing: "false",
      hide_side_toolbar: "true",
      allow_symbol_change: "true",
      save_image: "false",
      backgroundColor: "#07090c",
      gridColor: "rgba(148, 163, 184, 0.08)",
    });
    return `https://s.tradingview.com/widgetembed/?${params.toString()}`;
  }, [activeChartSymbol, chartInterval, lang]);

  return (
    <div className="min-h-screen bg-[#07090c] text-zinc-100 font-mono p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border border-zinc-800 bg-[#0d1015] px-3 py-2 text-xs">
        <div className="flex items-center gap-1">
          {(["BTC", "ETH", "LINK", "ARB"] as const).map((sym) => (
            <button
              key={sym}
              onClick={() => setTradeChartSymbol(sym)}
              className={`px-2.5 py-1 border ${
                tradeChartSymbol === sym
                  ? "border-cyan-500 bg-cyan-950/50 text-cyan-200 font-bold"
                  : "border-zinc-800 text-zinc-400 hover:text-white"
              }`}
            >
              {sym}/USD
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <select
            value={chartInterval}
            onChange={(e) => setChartInterval(e.target.value)}
            className="bg-zinc-950 border border-zinc-800 px-2 py-1 text-zinc-200"
          >
            <option value="15">15m</option>
            <option value="60">1h</option>
            <option value="240">4h</option>
            <option value="1D">1D</option>
          </select>
          <button
            onClick={() => setLang((prev) => (prev === "en" ? "da" : "en"))}
            className="px-2 py-1 border border-zinc-800 text-zinc-300"
          >
            {lang.toUpperCase()}
          </button>
        </div>
      </div>

      <div className="h-[520px] w-full border border-zinc-800 bg-[#0d1015]">
        <iframe
          key={`${activeChartSymbol}-${chartInterval}-${lang}`}
          src={tradingViewEmbedUrl}
          title={`TradingView ${activeChartSymbol}`}
          className="w-full h-full border-0"
          loading="lazy"
          allowFullScreen
        />
      </div>
    </div>
  );
}

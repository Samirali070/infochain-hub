import type { Metadata } from "next";
import TerminalWorkspace from "../TerminalWorkspace";

export const metadata: Metadata = {
  title: "Trade & Strategy Lab | InfoChain",
  description: "InfoChain's Arbitrum Sepolia testnet trading workspace.",
};

const tabs = new Set(["hub", "paper", "ai", "create", "agents", "guardrails", "audit", "ship"]);

export default async function TradingPage({ searchParams }: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { tab } = await searchParams;
  const initialTab = typeof tab === "string" && tabs.has(tab) ? tab : "hub";
  return <TerminalWorkspace key={initialTab} initialTab={initialTab} />;
}

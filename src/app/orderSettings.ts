import type { AiProposal, ProposalMode } from "./aiIntent";

export type OrderSettings = { amount?: number; leverage?: number; stopLoss?: number; slippage?: number };

export function parseOrderSettings(raw: unknown, mode: ProposalMode): OrderSettings {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid order settings.");
  const allowed = mode === "perp" ? ["amount", "leverage", "stopLoss", "slippage"] : ["amount", "slippage"];
  for (const [key, value] of Object.entries(raw)) {
    if (!allowed.includes(key) || typeof value !== "number" || !Number.isFinite(value)) throw new Error("Invalid order setting: " + key);
    const min = key === "slippage" ? 0 : key === "leverage" ? 1 : 0.01;
    const max = key === "slippage" ? 5 : key === "leverage" ? 10 : 1_000_000;
    if (value < min || value > max || Math.abs(value * 100 - Math.round(value * 100)) > 1e-6) {
      throw new Error("Invalid " + key + ": use " + min + "–" + max + " with up to two decimals.");
    }
  }
  return raw as OrderSettings;
}

export function allowedSlippage(value: number, cap: number): boolean {
  return Number.isFinite(value) && Number.isFinite(cap) && value >= 0 && value <= 5 && value <= cap &&
    Math.abs(value * 100 - Math.round(value * 100)) <= 1e-6;
}

export function checkOrderSettings(proposal: AiProposal, settings: OrderSettings): AiProposal {
  const i = proposal.intent;
  if (!i) return proposal;
  const amount = i.action === "OPEN_PERP" ? i.collateral_usdc : i.params.amount_usd;
  const mismatch = (settings.amount !== undefined && settings.amount !== amount) ||
    (i.action === "OPEN_PERP" && ((settings.leverage !== undefined && settings.leverage !== i.leverage) ||
      (settings.stopLoss !== undefined && settings.stopLoss !== i.stop_loss))) ||
    (i.action !== "OPEN_PERP" && settings.slippage !== undefined && settings.slippage !== i.params.max_slippage_pct);
  return mismatch ? { intent: null, reason: "The result conflicts with your order settings. Align the instruction and fields, then generate again." } : proposal;
}

export const hasIndicatorRules = (prompt: string) => /\b(RSI|EMA|SMA|MACD|Ichimoku|stochastic|candles?|timeframe|recurring)\b/i.test(prompt);

/** Deterministically map a reviewed strategy, never a second model response, to an order. */
export function strategyEntry(strategy: import("./strategyEngine").Strategy, fields: unknown, cap: number, allowNoStop: boolean) {
  const settings=parseOrderSettings(fields,"perp");
  const {amount,leverage,stopLoss}=settings;
  const slippage=settings.slippage??cap;
  if (amount===undefined || leverage===undefined) throw new Error("Enter collateral and leverage.");
  if (stopLoss===undefined && !allowNoStop) throw new Error("Enter an explicit stop-loss price.");
  if (!allowedSlippage(slippage,cap)) throw new Error("Slippage must be within your guardrail cap and 0–5%.");
  if (!["BTC","ETH","LINK"].includes(strategy.market) || !["LONG","SHORT"].includes(strategy.direction)) throw new Error("Unsupported signal market or direction.");
  const notional=amount*leverage;
  if (notional>1_000_000 || Math.abs(notional*100-Math.round(notional*100))>1e-6) throw new Error("Position size must use exact cent precision.");
  return {intent:{action:"OPEN_PERP" as const,pair:strategy.market+"-USD",side:strategy.direction,collateral_usdc:amount,leverage,stop_loss:stopLoss??null,margin_mode:"ISOLATED",route:"GMX_V2"},slippage};
}

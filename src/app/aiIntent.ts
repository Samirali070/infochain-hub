/** Provider output is untrusted. Never turn missing or invalid values into trade defaults. */
export type SpotParams = {
  input_token: string;
  output_token: string;
  pair: string;
  amount_usd: number;
  target_price: string;
  max_slippage_pct: number;
  route: string;
};

export type TradingIntent =
  | {
      action: "OPEN_PERP";
      pair: string;
      side: "LONG" | "SHORT";
      collateral_usdc: number;
      leverage: number;
      stop_loss: number | null;
      margin_mode: string;
      route: string;
      params?: never;
    }
  | {
      action: "SWAP" | "REBALANCE";
      params: SpotParams;
      pair?: never;
      side?: never;
      collateral_usdc?: never;
      leverage?: never;
      stop_loss?: never;
      margin_mode?: never;
      route?: never;
    };

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("AI intent must be a JSON object.");
  }
  return value as Record<string, unknown>;
}

function exactKeys(value: Record<string, unknown>, keys: readonly string[]) {
  if (Object.keys(value).length !== keys.length || keys.some(k => !Object.hasOwn(value, k))) {
    throw new Error("AI intent contains missing or unexpected fields.");
  }
}

function enumValue<const T extends readonly string[]>(value: unknown, allowed: T, field: string): T[number] {
  if (typeof value !== "string" || !allowed.includes(value)) {
    throw new Error(`Invalid or unsupported AI intent field: ${field}.`);
  }
  return value as T[number];
}

function numberValue(value: unknown, field: string, minimum: number, inclusive = false): number {
  if (typeof value !== "number" || !Number.isFinite(value) ||
      (inclusive ? value < minimum : value <= minimum)) {
    throw new Error(`Invalid AI intent number: ${field}.`);
  }
  return value;
}

/**
 * Validates schema, not authorization or execution safety.
 * Wallet, user confirmation, freshness, policy, protocol and execution checks
 * are separate requirements. No transaction may be constructed here.
 */
export function validateAiIntent(value: unknown, mode: string): TradingIntent {
  const raw = record(value);
  if (mode === "perp") {
    exactKeys(raw, ["action", "pair", "side", "collateral_usdc", "leverage", "stop_loss", "margin_mode", "route"]);
    return {
      action: enumValue(raw.action, ["OPEN_PERP"], "action"),
      pair: enumValue(raw.pair, ["ETH-USD", "BTC-USD", "LINK-USD", "ARB-USD"], "pair"),
      side: enumValue(raw.side, ["LONG", "SHORT"], "side"),
      collateral_usdc: numberValue(raw.collateral_usdc, "collateral_usdc", 0),
      leverage: numberValue(raw.leverage, "leverage", 1, true),
      stop_loss: raw.stop_loss === null ? null : numberValue(raw.stop_loss, "stop_loss", 0),
      margin_mode: enumValue(raw.margin_mode, ["ISOLATED"], "margin_mode"),
      route: enumValue(raw.route, ["GMX_V2"], "route"),
    };
  }
  if (mode !== "spot") throw new Error("Unsupported AI intent mode.");
  exactKeys(raw, ["action", "params"]);
  const action = enumValue(raw.action, ["SWAP", "REBALANCE"], "action");
  const p = record(raw.params);
  exactKeys(p, ["input_token", "output_token", "pair", "amount_usd", "target_price", "max_slippage_pct", "route"]);
  const input = enumValue(p.input_token, ["USDC"], "input_token");
  const output = enumValue(p.output_token, ["ETH", "WBTC", "LINK", "ARB"], "output_token");
  const pair = enumValue(p.pair, [`${output}/${input}`], "pair");
  const slippage = numberValue(p.max_slippage_pct, "max_slippage_pct", 0, true);
  if (slippage > 100) throw new Error("Invalid AI intent slippage percentage.");
  const target = p.target_price;
  if (typeof target !== "string") throw new Error("Invalid AI intent target price.");
  if (target !== "MARKET") {
    const match = target.match(/^[<>]\s*\$?([0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?)\s+USD$/);
    const price = match ? Number(match[1].replace(/,/g, "")) : NaN;
    if (!Number.isFinite(price) || price <= 0) throw new Error("Invalid AI intent target price.");
  }
  return {
    action,
    params: {
      input_token: input,
      output_token: output,
      pair,
      amount_usd: numberValue(p.amount_usd, "amount_usd", 0),
      target_price: target,
      max_slippage_pct: slippage,
      route: enumValue(p.route, ["UNISWAP V3", "COWSWAP", "1INCH", "CURVE"], "route"),
    },
  };
}

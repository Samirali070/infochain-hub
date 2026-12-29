/** Exact cent precision + conservative, directional oracle price bound. */
export const QUOTE_MAX_AGE_MS = 60_000;
export function isFreshQuote(time: number, now = Date.now()) {
  return Number.isFinite(time) && time <= now + 5000 && now - time <= QUOTE_MAX_AGE_MS;
}
export function exactCents(value: number) {
  return Number.isFinite(value) && value > 0 && value <= 1_000_000 && Number(value.toFixed(2)) === value;
}
export function priceBound(low: bigint, high: bigint, decimals: number, slippage: number, isLong: boolean) {
  if (low <= BigInt(0) || high < low || !Number.isInteger(decimals) || decimals < 0 || decimals > 30 ||
    !Number.isFinite(slippage) || slippage < 0 || slippage > 5) throw new Error("Invalid oracle or slippage cap (0–5%).");
  const bps = BigInt(Math.floor(slippage * 100 + 1e-8));
  const scale = BigInt(10) ** BigInt(decimals);
  const mid = (low + high) / BigInt(2);
  const divisor = BigInt(10000) * scale;
  const numerator = mid * (isLong ? BigInt(10000) + bps : BigInt(10000) - bps);
  const bound = isLong ? numerator / divisor : (numerator + divisor - BigInt(1)) / divisor;
  if (bound <= BigInt(0) || (isLong ? high > bound * scale : low < bound * scale)) throw new Error("Oracle spread exceeds the configured slippage cap.");
  return { bound, priceUsd: Number(bound * scale) / 1e30 };
}

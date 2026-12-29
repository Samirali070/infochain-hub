/** Position snapshots are evidence of exposure, not proof of which keeper order executed. */
export type PositionIdentity = { marketAddress: string; collateralTokenAddress: string; isLong: boolean };
type SizedPosition = PositionIdentity & { sizeInUsd: bigint | string };
export function samePosition(a: PositionIdentity, b: PositionIdentity) {
  return a.marketAddress.toLowerCase() === b.marketAddress.toLowerCase() &&
    a.collateralTokenAddress.toLowerCase() === b.collateralTokenAddress.toLowerCase() && a.isLong === b.isLong;
}
export function positionSize(rows: SizedPosition[], position: PositionIdentity): bigint {
  if (!Array.isArray(rows)) throw new Error("Position snapshot unavailable.");
  const matched = rows.filter(row => samePosition(row, position));
  if (matched.length > 1) throw new Error("Ambiguous GMX position snapshot.");
  const size = BigInt(matched[0]?.sizeInUsd ?? 0);
  if (size < BigInt(0)) throw new Error("Invalid GMX position size.");
  return size;
}
export function closeSize(before: bigint, fraction: number) {
  if (before <= BigInt(0) || ![0.25, 0.5, 1].includes(fraction)) throw new Error("Invalid position or close percentage.");
  const size = before * BigInt(fraction * 100) / BigInt(100);
  if (size <= BigInt(0)) throw new Error("Close amount rounds to zero.");
  return size;
}
export function requestedReductionObserved(before: bigint, requested: bigint, current: bigint) {
  return before > BigInt(0) && requested > BigInt(0) && requested <= before &&
    current >= BigInt(0) && current <= before - requested;
}

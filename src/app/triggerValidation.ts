/** USD prices, rounded exactly as the current GMX order builder encodes them. */
export function validateTriggers(
  isLong: boolean,
  mark: number,
  liquidation: number | undefined,
  sl: number,
  tp: number,
) {
  if (!Number.isFinite(sl) || !Number.isFinite(tp) || sl < 0 || tp < 0 || (!sl && !tp)) {
    throw new Error("Enter valid SL and/or TP prices.");
  }
  if (!Number.isFinite(mark) || mark <= 0) throw new Error("Mark price unavailable.");

  const stop = Number(sl.toFixed(2));
  const profit = Number(tp.toFixed(2));
  if ((sl > 0 && stop <= 0) || (tp > 0 && profit <= 0)) throw new Error("Trigger price is below supported precision.");

  if (stop && (isLong ? stop >= mark : stop <= mark)) {
    throw new Error("Stop loss is on the wrong side of mark price.");
  }
  if (profit && (isLong ? profit <= mark : profit >= mark)) {
    throw new Error("Take profit is on the wrong side of mark price.");
  }
  if (stop) {
    if (liquidation === undefined || !Number.isFinite(liquidation) || liquidation <= 0) {
      throw new Error("Liquidation estimate unavailable. Cannot validate stop loss.");
    }
    if (isLong ? stop <= liquidation : stop >= liquidation) {
      throw new Error("Stop loss must trigger before the estimated liquidation price.");
    }
  }
}

/** Existing Trade Ticket approximation; not a GMX liquidation quote. */
export function estimateEntryLiquidation(mark: number, leverage: number, minCollateralFactor: number, isLong: boolean) {
  if (!Number.isFinite(mark) || mark <= 0 || !Number.isFinite(leverage) || leverage < 1 ||
      !Number.isFinite(minCollateralFactor) || minCollateralFactor < 0) return undefined;
  const maintenance = Math.max(minCollateralFactor, 0.005);
  return mark * (isLong ? 1 - 1 / leverage + maintenance : 1 + 1 / leverage - maintenance);
}

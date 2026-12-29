import { test } from "node:test";
import assert from "node:assert/strict";
import { validateAiIntent } from "../src/app/aiIntent.ts";

const perp = { action: "OPEN_PERP", pair: "BTC-USD", side: "LONG", collateral_usdc: 5, leverage: 2, stop_loss: 45000, margin_mode: "ISOLATED", route: "GMX_V2" };
const spot = { action: "SWAP", params: { input_token: "USDC", output_token: "ETH", pair: "ETH/USDC", amount_usd: 10, target_price: "< $2,000 USD", max_slippage_pct: 0.5, route: "UNISWAP V3" } };

test("valid perp intent is retained; not automatically authorized", () => {
  assert.deepEqual(validateAiIntent(perp, "perp"), perp);
  assert.deepEqual(validateAiIntent({...perp, stop_loss: null}, "perp"), {...perp, stop_loss: null});
});
test("no trade defaults for missing fields, wrong action or wrong direction", () => {
  const {collateral_usdc, ...missing} = perp;
  for (const invalid of [{}, null, [], missing, {...perp, action: "WITHDRAW"}, {...perp, side: "UP"}, {...perp, route: "EXTERNAL"}, {...perp, pair: "UNKNOWN-USD"}]) {
    assert.throws(() => validateAiIntent(invalid, "perp"));
  }
});
test("reject non-numeric and invalid trade amounts; no coercion", () => {
  for (const value of ["5", null, 0, -5, Infinity, NaN, true]) assert.throws(() => validateAiIntent({...perp, collateral_usdc: value}, "perp"));
  for (const value of [0, -1, "2", Infinity]) assert.throws(() => validateAiIntent({...perp, leverage: value}, "perp"));
  assert.throws(() => validateAiIntent({...perp, stop_loss: 0}, "perp"));
});
test("reject cross-mode, unrecognized mode and unexpected execution fields", () => {
  assert.throws(() => validateAiIntent(spot, "perp"));
  assert.throws(() => validateAiIntent(perp, "spot"));
  assert.throws(() => validateAiIntent(perp, "auto"));
  assert.throws(() => validateAiIntent({...perp, recipient: "0x123"}, "perp"));
});
test("valid conditional spot proposal is preserved and inconsistent pair rejected", () => {
  assert.deepEqual(validateAiIntent(spot, "spot"), spot);
  assert.throws(() => validateAiIntent({...spot, params: {...spot.params, pair: "BTC/USDC"}}, "spot"));
  assert.throws(() => validateAiIntent({...spot, params: {...spot.params, target_price: "< $0 USD"}}, "spot"));
  assert.throws(() => validateAiIntent({...spot, params: {...spot.params, target_price: "SELL NOW"}}, "spot"));
  assert.throws(() => validateAiIntent({...spot, params: {...spot.params, max_slippage_pct: 101}}, "spot"));
  assert.throws(() => validateAiIntent({...spot, params: {...spot.params, amount_usd: "10"}}, "spot"));
});

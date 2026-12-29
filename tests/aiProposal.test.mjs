import { test } from "node:test";
import assert from "node:assert/strict";
import { extractGeminiProposal, parseProposal, localProposalChecks, proposalSchema } from "../src/app/aiIntent.ts";

const intent = { action: "OPEN_PERP", pair: "BTC-USD", side: "LONG", collateral_usdc: 5, leverage: 2, stop_loss: 45000, margin_mode: "ISOLATED", route: "GMX_V2" };
const envelope = { intent, reason: "Explicit market entry." };
const response = (value, finishReason = "STOP") => ({ candidates: [{ finishReason, content: { parts: [{ text: JSON.stringify(value) }] } }] });
test("Gemini structured output validated without action authorization", () => {
  assert.deepEqual(extractGeminiProposal(response(envelope), "perp"), envelope);
  assert.deepEqual(extractGeminiProposal(response({ intent: null, reason: "Specify leverage." }), "perp"), { intent: null, reason: "Specify leverage." });
  assert.equal(proposalSchema("perp").additionalProperties, false);
});
test("reject truncated, invalid, injected fields, unsupported markets or refusals", () => {
  for (const raw of [response(envelope, "MAX_TOKENS"), response(envelope, "SAFETY"), {}, response({ ...envelope, execute: true }), response({ ...envelope, intent: { ...intent, pair: "ARB-USD" } }), response({ ...envelope, intent: { ...intent, leverage: "2" } }), response({ intent: null, reason: "" })]) {
    assert.throws(() => extractGeminiProposal(raw, "perp"));
  }
  assert.throws(() => parseProposal(envelope, "spot"));
});
test("local policy review blocks caps, disabled route, missing stop loss and kill switch", () => {
  const policy = { maxTrade: 10, dailyCap: 20, dailySpent: 0, maxLeverage: 3, maxSlippage: 1, mandatoryStopLoss: true, stopped: false, enabledDexs: ["GMX V2"], allowedPairs: [] };
  assert.ok(localProposalChecks(intent, policy).every(c => c.passed));
  const blocked = localProposalChecks({ ...intent, stop_loss: null }, { ...policy, maxTrade: 1, dailySpent: 19, maxLeverage: 1, stopped: true, enabledDexs: [] });
  assert.ok(blocked.every(c => !c.passed));
  assert.equal(localProposalChecks(intent, { ...policy, maxTrade: NaN }).find(c => c.label.includes("per-trade")).passed, false);
});

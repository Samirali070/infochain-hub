import { NextRequest, NextResponse } from "next/server";
import { session } from "../../auth";
import { geminiFailure } from "../../../geminiFailure";
import { extractGeminiProposal, GEMINI_MODEL, proposalInstructions, proposalSchema } from "../../../aiIntent";

import { extractStrategyProposal, strategyInstructions, strategySchema } from "../../../strategyEngine";

export const runtime = "nodejs";
const MAX_BYTES = 8192;
const cooldownMs = 10000;
let nextRequestAt = 0;
const json = (data: unknown, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
const fail = (error: string, status: number) => json({ error }, status);

function configured() {
  // Preview-only owner pilot; never automatically enable paid calls or production.
  return process.env.VERCEL_ENV !== "production" && process.env.INFOCHAIN_AI_ENABLED === "true" &&
    Boolean(process.env.GEMINI_API_KEY) && Boolean(process.env.SESSION_SECRET) && /^0x[0-9a-f]{40}$/i.test(process.env.OWNER_ADDRESS ?? "");
}
function ownerSession(req: NextRequest) {
  const user = session(req.cookies.get("ic")?.value);
  return user && user === process.env.OWNER_ADDRESS?.toLowerCase() ? user : null;
}
export async function GET(req: NextRequest) {
  const address = req.nextUrl.searchParams.get("address");
  const owner = ownerSession(req);
  const authorized = Boolean(owner && (!address || owner === address.toLowerCase()));
  return json({ configured: configured(), authorized, executionEnabled: configured() && authorized && process.env.INFOCHAIN_AI_EXECUTION_ENABLED === "true", model: GEMINI_MODEL });
}
async function readBounded(req: NextRequest): Promise<unknown> {
  const reader = req.body?.getReader();
  if (!reader) throw new Error("Missing body");
  const decoder = new TextDecoder();
  let total = 0, text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BYTES) { await reader.cancel(); throw new Error("Request too large"); }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return JSON.parse(text);
  } finally { reader.releaseLock(); }
}
export async function POST(req: NextRequest) {
  if (!configured()) return fail("Gemini is not enabled for this preview.", 503);
  // Same-origin owner-only pilot, no requests from arbitrary websites or wallets.
  let originHost: string | null = null;
  try { originHost = new URL(req.headers.get("origin") ?? "").host; } catch {}
  if (!originHost || originHost !== req.headers.get("host")) return fail("Invalid request origin.", 403);
  const user = ownerSession(req);
  if (!user) return fail("Log in with the owner wallet via Portfolio first.", 401);
  let body: Record<string, unknown>;
  try {
    const raw = await readBounded(req);
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error();
    body = raw as Record<string, unknown>;
  } catch { return fail("Invalid or oversized request.", 400); }
  const { prompt, mode, address } = body;
  if (Object.keys(body).length !== 3 || typeof address !== "string" ||
      address.toLowerCase() !== user || (mode !== "perp" && mode !== "spot" && mode !== "strategy") ||
      typeof prompt !== "string" || !prompt.trim() || prompt.length > 2000) {
    return fail("Invalid prompt, mode or wallet.", 400);
  }
  // Best effort per-instance throttle. Production needs a durable distributed quota.
  if (Date.now() < nextRequestAt) return fail("Wait 10 seconds before the next proposal.", 429);
  nextRequestAt = Date.now() + cooldownMs;
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
      signal: AbortSignal.timeout(20000), cache: "no-store",
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: mode === "strategy" ? strategyInstructions : proposalInstructions }] },
        contents: [{ role: "user", parts: [{ text: JSON.stringify({ mode, instruction: prompt }) }] }],
        generationConfig: { responseMimeType: "application/json", responseJsonSchema: mode === "strategy" ? strategySchema() : proposalSchema(mode),
          maxOutputTokens: 1024, thinkingConfig: { thinkingLevel: "minimal" } },
      }),
    });
    if (!response.ok) {
      const failure = geminiFailure(response.status);
      console.warn("[infochain-ai] upstream rejected", { status: response.status, mode });
      return fail(failure.error, failure.status);
    }
    const raw = await response.json();
    const proposal = mode === "strategy" ? extractStrategyProposal(raw) : extractGeminiProposal(raw, mode);
    return json({ ...proposal, model: GEMINI_MODEL, createdAt: Date.now() });
  } catch (error) {
    const timeout = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    console.warn("[infochain-ai] proposal failed", { mode, timeout });
    return fail(timeout ? "Gemini request timed out. Try again later; no trade has been sent." : "No valid AI proposal returned. No trade has been sent.", timeout ? 504 : 502);
  }
}

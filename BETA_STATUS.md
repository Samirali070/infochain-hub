# InfoChain closed-beta readiness

Baseline: main commit 199383e, 2026-12-29 (GitHub and developer terminal evidence).
Target remains Arbitrum Sepolia. This is not a mainnet readiness or audit attestation.

## Architecture inspected
- Next.js App Router, React, TypeScript, Vercel; main terminal UI in src/app/page.tsx.
- TradeTicket, GmxPanel, Orders, CloseButton, TradeHistory and Portfolio components use GMX API SDK v2 and ethers for testnet calls. gmx.ts builds transactions; chain.ts wraps the policy contract.
- API login signs/verifies a wallet message and issues a signed cookie; /api/logs accesses a Supabase REST logs table using server-side configuration. No database or secret values inspected. Agent/settings state in page.tsx is browser-local; durable persistence is not complete.
- No tracked smart-contract source, Supabase migrations/RLS policies or existing automated tests were found at baseline.

## Verified baseline evidence
- Developer reported and screenshots showed chart switching, consolidated SL/TP form, single close percentage controls, horizontal history, positions and open orders.
- Browser screenshots showed GMX-disabled cancel buttons and one duplicate SL submission blocked. This does not establish cross-device/on-chain duplicate guarantees.
- Read-only user RPC results showed CANCEL and UPDATE disabled for types 3, 5, 6 in the configured GMX handler. Do not bypass; recheck before release.
- Baseline developer terminal showed successful TypeScript/build and push of 199383e. Trigger list per market/side was compiled; browser verification of that specific commit remains outstanding.

## Review branch changes
- Match trigger rows using market, collateral token and direction, show frozen orders, and retain the explicit warning that coverage and execution are not verified.
- Validate existing position SL/TP against a freshly fetched exact position, mark and available GMX liquidation estimate before signing. Missing estimate blocks SL; TP-only remains available. Validate rounded encoded prices.
- For new market entries use the existing approximate standalone liquidation formula; reject attached SL/TP when increasing an existing matching position (combined position estimate not available). The estimate is not a quote or guarantee. Existing limit entry + attached triggers remain unsupported.
- Legacy single-trigger helper delegates to the same validation path.
- Add dependency-free validation unit tests. No transaction submitted, no database changes, no live-browser or on-chain execution tests performed.

## Outstanding release gates (in order)
1. Browser smoke test of exact-position triggers, frozen orders, wallet changes, validation, and partial quantities. Verify price units and refresh behavior against testnet. Order display may contain old or partially covering orders.
2. Lifecycle: distinguish submitted/confirmed receipt/executed/cancelled/failed; correlate order keys and keeper outcomes, refresh after actions, avoid stale reads; test duplicate behavior across clients and pending orders. Verify mark-price fallback and position-size correlation.
3. Kill switch: current handler writes policy stop then calls closeAll; UI currently marks revoked at request time and labels session keys as revoked/re-authorized without verified session-key operations. Review actual contract enforcement, partial failures, pending order restrictions, retries, and accurate status; no real kill tests yet.
4. Supabase: verify login challenge replay protection and account binding, cookie/session behavior, audit integrity, server-side authorization, RLS and per-wallet agent/settings persistence. Current client-submitted audit claims are not trusted evidence of chain execution. Do not migrate production without approval.
5. Tests: wallet/network/account switching, policy enforcement, invalid values, no-op/failed/partial execution, retries and stale results. Review token allowance scope, signer checks and limitations of client-only guardrails.
6. Obtain actual deployed contract source/ABI and configuration, dependency/security review, Strix review with explicitly authorized test scope, fix findings, re-test and document limitations.
7. Closed testnet beta only after release gates; mainnet separately approved with contract/config verification, independent security review and operational/legal readiness.

## Review branch automated verification
- Exact tracked baseline reconstructed from GitHub; original blob hashes verified. Dependencies installed with `npm ci` in an isolated workspace, not the developer Mac.
- `node --test tests/triggerValidation.test.mjs`: 5/5 passing.
- Clean checkout initially lacked generated Next.js route types; `npx next typegen` generated them. `npx tsc --noEmit` and `npm run build` then passed. No source workaround or disabled type checking.
- No production deploy, wallet signatures, database migrations, or secrets accessed. Browser and keeper execution verification remains open.

## AI agent track (parallel with trading lifecycle)
- Source inspection: saved agent templates and local regex simulator exist. Gemini/OpenAI browser request handlers are present but no active parse/provider control was located in the rendered page; no authenticated server-side model endpoint exists. Agent execution uses simulated audit records, not real GMX or spot transactions. The auto-exec toggle is not a background scheduler. Do not market these as live autonomous agents.
- Replaced permissive LLM normalization (which silently supplied direction, amount and leverage defaults) with a strict typed proposal validator for current spot/perp schemas. Missing, unknown, contradictory and non-numeric fields fail closed. Local regex previews remain simulations; validation neither authorizes a trade nor executes it. No provider or API key used.
- Verified 10/10 unit test cases across AI-intent and SL/TP validation; TypeScript and production build passed.
- Next: authenticated server-side parsing endpoint with fixed configured model, rate limits and bounded request size/timeout, no browser keys; make proposal/review UI reachable and distinguish local preview, live proposal, failures and stale responses. Choose provider and approve API cost before enabling calls.
- Then persist wallet-scoped agents/configuration; implement price-condition evaluation and dry-run history; connect explicit user-reviewed testnet perp execution only after lifecycle/kill/authorization gates. Spot adapters and background automation/session permissions require separate verification. No autonomous or mainnet execution without approval.

## Order lifecycle increment
- TradeTicket now displays a linked Arbitrum Sepolia transaction hash and distinguishes broadcast/receipt confirmation from GMX keeper execution; it no longer claims a position opened merely because its size changed. User should check the hash and history before retrying. Order-key correlation, durable pending state and close/kill outcome verification remain outstanding.
- GMX submission does not retry once a transaction has been broadcast. Receipt uncertainty is explicit; known reverted receipts throw. Trigger requests do not claim confirmation if the receipt cannot be verified.
- Perp entry checks the on-chain policy in the shared execution helper, also rechecking after any necessary token approval. New approvals request only the required amount; existing allowances are not revoked. Local user/admin policy, slippage, oracle freshness, and daily accounting still require further integration before AI execution.
- TypeScript, production build and existing 10 unit tests passed; no new on-chain actions or browser tests.

## Gemini AI Studio preview
- Added a visible landing CTA, terminal navigation tab and hub entry to AI Studio. The saved agent prompt can be edited in a separate workspace without mutating its saved strategy. The studio presents actual validated provider output (or a clarification/no proposal), exact trade fields, local policy checks, and read-only GMX Sepolia checks; no fake output or automatic execution.
- New server route /api/ai/proposal uses Gemini 3.5 Flash-Lite, bounded prompt/output/timeout, structured JSON with explicit null/no-proposal, response validation, no provider retry, same-origin owner cookie + address binding and best-effort per-instance throttle. The wallet session mechanism still needs replay protection and a distributed rate limit before public/billed access. Only the prompt and mode go to Google, not wallet address or wallet secrets. Users must not submit sensitive information in prompts; free-tier provider data terms apply.
- Preview pilot is disabled by default. To enable, configure GEMINI_API_KEY and INFOCHAIN_AI_ENABLED=true for Preview only, with existing OWNER_ADDRESS and SESSION_SECRET. Do not enable billing, use production secrets, or grant access to new users without approval. Use an eligible unbilled Gemini project. Do not put keys in browser code or GitHub. OpenAI not integrated in this increment.
- Perp live review reads chainAllows and testnet SDK oracle prices with freshness requirement and no fallback, tests stop loss against the estimate and checks for existing matching position. These checks are snapshots only, not a quote, authorization or assurance of protection. Market data availability, price units, policy semantics and liquidation estimate still need actual testnet verification. Spot proposals are review-only. Real AI transaction approval is deliberately not yet wired: slippage enforcement, balances/pending orders, durable daily allocation and wallet/receipt lifecycle must be verified before enabling.
- 13 unit tests passed, TypeScript and production build passed. Local HTTP smoke test confirmed unconfigured GET reported disabled and POST refused with 503. Browser smoke test could not run because the workspace's Chromium executable is unavailable. No provider calls, wallet signatures, transactions, migrations or paid billing changes.

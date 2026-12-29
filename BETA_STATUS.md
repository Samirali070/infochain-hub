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

## AI pilot approval and trading UX increment
- Vercel preview branch configuration verified by metadata only: Gemini key moved to the review branch preview, AI flag enabled there, owner wallet address available to preview, unique preview session secret created. Production Supabase untouched. No existing secret value read and no API call billed/tested by the assistant.
- AI Studio now uses a compact strategy → order review → guardrails and approval workflow. Live review requires exact cent precision, fresh Sepolia oracle price, directional integer slippage bound, conservative liquidation estimate, market minimums, collateral and initial execution-fee balance, matching wallet/chain, local and on-chain policy, and no existing matching position/order. This is a conservative snapshot, not an execution guarantee.
- Introduced owner-only manual approval code behind separate `INFOCHAIN_AI_EXECUTION_ENABLED=true` preview flag, intentionally unset until live proposal and risk review verified. It requests exact collateral approval separately if needed, rechecks before sending, uses the reviewed price bound instead of the legacy fixed slippage, submits only after explicit user confirmation, and disables fee retries for the pilot. Transaction hash distinguishes receipt and keeper outcome. Browser lock and conservative local UTC-day reservation prevent concurrent/repeated AI attempts on the same origin; attempted submissions count toward the cap. This does not enforce a cross-device, wallet-wide or on-chain daily cap; no public AI execution until durable budget, authorization, protocol state and execution tests pass.
- Trade ticket now has explicit market/limit tabs, compact paired SL/TP, and clearer direction buttons; limit entry requires a price and cannot attach triggers. Balance reads no longer auto-switch wallet network. Kill controls moved above portfolio/positions, wording avoids claiming verified session-key revocation. No actual kill action or transaction tested.
- Automated price bound / freshness / precision tests added. Browser and actual testnet provider/keeper smoke tests remain release gates. No production deployment or database migration authorized.

- Verification: TypeScript and Next.js build passed; all 15 automated tests passed.

## Owner preview evidence and provider diagnostics
- Owner screenshots show real Gemini output for both an unsupported recurring strategy and a valid ETH-USD perp proposal; all six local checks passed, and live review blocked an existing matching position. No transaction submitted. A later Spot request returned a generic upstream error; the exact Google HTTP status was not recorded at that time, so root cause remains unverified.
- Added safe upstream-status classification and logs (status, mode, timeout only; no prompt, keys, response body or headers). Strategy limitations shown before generation, duplicate error display removed. No automatic retries or paid calls. TypeScript, build and all 16 tests passed.

## Long-term product roadmap (2026-12-29)

Priority order is intentional: a working, safe trading product comes before a token. These are milestones, not promises of release dates or returns.

| Phase | Deliverable | Exit gate |
| --- | --- | --- |
| 1 — Trading + AI pilot | Verify the existing Gemini preview, live guardrails and exact-position trigger display; complete pending-order/keeper lifecycle and kill-switch handling. | Owner-reviewed Sepolia smoke tests, verified receipts and keeper outcomes, no unhandled duplicate or partial-failure paths; explicit approval before enabling the execution pilot. |
| 2 — Strategy engine | Typed conditional strategies (e.g. RSI, daily/weekly change), candle data, deterministic evaluation, paper trading/backtests, then monitored user-approved testnet proposals. | Defined data sources, candle timing, trigger deduplication, stale-data handling, durable state, realistic fee/slippage assumptions and repeatable tests. No autonomous execution yet. |
| 3 — Persistence + automation safety | Wallet-scoped agents/settings, authenticated audit logs, replay-safe sessions, RLS, durable budgets and scheduler; verify session-key scope and on-chain guardrails. | Authorization and isolation tests; no production migration or permission changes without approval. Autonomous testnet execution, if pursued, is a separate approved milestone. |
| 4 — Closed beta | Test end-to-end flows, improve UX and error recovery, authorize a scoped Strix security review, remediate findings and independently review deployed contracts. | Testnet-only release checklist, monitoring, documentation and known limitations; any mainnet release requires its own approval, security and legal review. |
| 5 — Optional token research | Explore whether an InfoChain token adds genuine product utility (agent credits, fee discounts, marketplace access or governance). Start with non-transferable test points or a standard testnet ERC-20; compare fixed supply, transparent allocations/vesting and optional burn mechanisms. | Demonstrated user demand, clear utility beyond price speculation, transparent economics and legal/security assessment. No public sale, guaranteed yield, or promised token price. |
| 6 — Optional token market infrastructure | Prototype a testnet liquidity pool, real trade-derived chart, token/pool analytics and treasury transparency. Evaluate a standard DEX pool rather than building an exchange. | Verify actual pool data, token balances, slippage/price impact, LP risks and chart accuracy. Any real liquidity funding, public token deployment, treasury transactions or mainnet launch must be separately approved after security and legal review. Burns do not guarantee appreciation. |

Immediate next task: confirm the latest Gemini diagnostics preview and test an explicit supported single-order proposal and live risk review on Sepolia. Complete order lifecycle and kill-switch safety before unlocking any actual AI trade. Develop deterministic strategy evaluation in parallel without adding paid dependencies or enabling live autonomous trading.

## Close lifecycle and kill policy safety increment
- Vercel diagnostic preview dpl_89bD5faWz52ufYEzGSKJUdRbW4Y6 is READY (deployment metadata, not a new Gemini call). Owner live proposal/review remains required before enabling manual AI execution.
- Close requests use the exact market/collateral/direction, fresh position size, supported close fraction, a strict connected Sepolia signer, and matching pending-entry/close checks before submission. Requests return a transaction hash and distinguish receipt confirmation from observed requested exposure reduction. A smaller reduction no longer counts as a full closure. Exposure reduction is not proof of an individual keeper order outcome. Browser locks and cooldown are advisory, not wallet-wide.
- The policy stop/resume requires the intended Sepolia wallet, a confirmed receipt and a matching state read. UI stops claiming session-key revocation/re-authorization, blocks new entry buttons while stopped/pending, records policy transaction hashes, and reports remaining positions and pending orders (or unknown if unavailable). Hard stop explicitly asks for confirmation, stops the batch after an uncertain or failed close, and never bypasses GMX cancellation restrictions. Existing trigger orders may remain active. Policy failure keeps a local stop in the current page; this is not durable across reloads or devices. No active session-key revocation is implemented.
- TypeScript and Next.js build passed; 18/18 unit tests passed (including exact identity and requested reduction). No signing, transaction broadcast, live close/kill, paid provider call, or production changes performed. Actual keeper order-key correlation, durable authorization/retry tracking, RPC failures and multi-client race tests remain release gates.

## Strategy Lab V1 — read-only conditional research
- User screenshot on the previous preview shows a successful Gemini single-order proposal and 6/6 local guardrails; live review and actual AI execution are still unverified.
- Added a separate Strategy Lab tab in AI Studio. Existing owner-only Gemini route and throttle compile a strict, non-executable strategy schema (BTC/ETH/LINK, 15m/1h/4h/1d, LONG/SHORT signal labels, up to three AND conditions). Supported rules: Wilder RSI, close versus EMA, percentage price change over N bars; strict above/below and cross above/below. Unsupported actions should be rejected; the model can misinterpret instructions, so inspect compiled rules before evaluating.
- Uses the existing Sepolia-configured GMX SDK candle endpoint on manual request, not mock data or an oracle fallback. Assumes UTC-aligned open timestamps (seconds/ms); excludes the newest bar conservatively, rejects incomplete/stale/gapped/invalid data and requires indicator warm-up. Shows the latest closed-bar rule checks, historical match count and price line with match markers. Not an execution signal service, backtest, or PnL simulation. No SL/TP automation, sizing, database persistence, scheduler or transactions; no paid dependency or provider configuration changes.
- TypeScript and build pass. 23/23 automated tests pass, including strict schema, Wilder RSI reference value, EMA/price change, crossover, AND and no-lookahead tests. Actual Gemini strategy response, provider candle availability/timeframe/timestamp conventions and browser rendering on preview still need owner smoke test. No external provider call or blockchain action performed in this workspace.

## Order settings and Strategy Lab handoff
- Owner screenshots show Gemini successfully compiled a BTC daily change + RSI rule set and the Sepolia-configured candle scan displayed 18 matches in 206 evaluated bars, with the most recent condition combination WAIT. This is owner-observed preview evidence, not backtest performance or transaction verification.
- Optional structured amount, leverage, stop-loss and slippage fields reduce the need for verbose instructions; slippage defaults to the current guardrail cap, must be within that cap and 0–5% with two decimal places. Returned proposals must match explicit settings; edits invalidate the previous proposal and approvals. The selected perp slippage is used for review and wallet execution price bounds, not only displayed. Free-text interpretation is still model-dependent; no conditional execution, spot execution or guardrail bypass.
- Indicator prompt detection offers direct handoff to the read-only Strategy Lab; no automatic order conversion or execution. No new dependencies or paid requests.

- Verification: TypeScript, Next.js build and 27/27 automated tests pass. New UI and Gemini settings mapping await owner preview test.

## Unified Strategy Lab — signal to manual order review
- Removed the standalone Trade Proposal UI; AI Studio opens Strategy Lab directly. Immediate manual trades remain in the Hub; spot execution remains unsupported. The old proposal API is retained for compatibility but the Lab does not need a second model call to construct a trade.
- Lab combines typed signal rules, completed-candle scan, explicit collateral/leverage/stop loss/slippage inputs, deterministic GMX perp draft, local guardrails and live review. No automatic order conversion from an unmatched or historical candle. Entry is blocked unless the newest completed UTC interval matches; stale, revised or changed candles require a new review. Fresh candle data and local policy are rechecked prior to the wallet actions and immediately before order submission; the existing strict on-chain checks, oracle bounds, owner session gate and separate collateral approval remain.
- The separate execution preview flag is still disabled. No wallet signatures or provider calls, no production changes. This is a manual foreground workflow, not an unattended strategy runner or wallet-wide signal deduplication; one attempted signal per market/side/timeframe/candle is tracked in the mounted workspace only. Browser-local reservation and on-chain checks remain; durable budgets, scheduler, and end-to-end keeper verification are unfinished.

- Verification: TypeScript, Next.js build and 29/29 unit tests passed. Actual browser flow, provider candle freshness and wallet lifecycle still need owner testnet validation.

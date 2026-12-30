<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## InfoChain beta development

- Active network: Arbitrum Sepolia (421614). Never switch to mainnet without explicit approval.
- Work on review branches; preserve the UI and existing working features. Do not merge or deploy to production without approval.
- Never access, print, commit or request wallet private keys, seed phrases, or secret environment values. Do not sign transactions, migrate production data or change security-sensitive permissions without explicit approval.
- Respect GMX protocol feature flags. Do not bypass disabled cancellation or update paths.
- Keep transaction submission, receipt confirmation, keeper execution, cancellation, and partial failures distinct in UI and logs. Do not claim session-key revocation or full position protection without evidence.
- Validate market, collateral, wallet, direction, prices, sizes, and current position data at the execution boundary. Fail closed when required risk/authorization data is missing.
- After each functional change run `npx next typegen` if route types are absent, `npx tsc --noEmit`, `npm run build`, and relevant automated tests. Run `node --test tests/*.test.mjs` (Node 22.18+ / 24 with native TypeScript stripping).
- Keep BETA_STATUS.md accurate; distinguish source inspection, automated checks, browser tests, and on-chain evidence. Do not present simulated flows as real.
- Keep production secrets server-only; prefer wallet-scoped authorization and least privilege; verify RLS before enabling persistence.

## Preview strategy persistence
- Use dedicated preview-only Supabase variables, never fall back to the existing production database. Do not apply schema or enable storage/monitor without verifying RLS, service-role grants and wallet isolation in a dedicated preview environment.
- Background monitoring is read-only GMX Sepolia candle research. Never sign, submit, approve or mutate a position from the monitor. Do not equate signal matches with an order or guaranteed delivery. Preserve the checkpoint/event deduplication and conditional claim semantics.

## Backtesting and UX
- Simulation must remain separate from execution and approvals. Use only completed, validated OHLC candles, next-bar entries, explicit cost/exit assumptions, conservative gap and ambiguous intrabar handling; label approximations and omitted costs. Do not equate historical returns with financial predictions or actual GMX fills.
- Keep new feature UI compact: avoid redundant text and decorative boxes, use expandable technical details, preserve essential error/risk labels. A cohesive, visually distinct terminal redesign is deferred until core beta functionality is complete.

- Product scope: copy trading is excluded from InfoChain. Prioritize core strategy research, monitored paper trading, testnet execution safety and beta security before optional editor/token work.
- Strategy engine changes must remain compatible with saved legacy rules and the preview Edge monitor. Deploy the matching worker before enabling new saved rule types; never change its existing authentication or database grants.

## Paper trading
- Trade dropdown hosts the normal trade workspace and separate Paper Trading. Paper positions and balances are purely virtual. Only use the isolated preview database, never live execution, approvals, or wallet funds.
- Forward simulator queues entry only on a newly observed completed candle, for a future bar; process previously queued entries and existing positions from contiguous data, without historical entries. Stop cancels queued entries and drains any existing virtual position. Commit state with wallet-scoped revision CAS, and retain prior state on data failure. Never activate new DB grants without owner approval.

- Preserve the custom dark Trade disclosure (Trade / Paper Trading) and reduce visual clutter; use progressive disclosure for technical details but never hide required risk, authorization or pending-order status. Paper is a permanent optional simulation, not a prerequisite for live trading.

## Durable AI preview budget
- AI Studio owner must explicitly save limits in the isolated preview database. Saved limits tighten the current local policy; only the AI submission path reserves durable UTC-day cents and deduplicates market/side/timeframe/closed-candle attempts via wallet-scoped revision CAS. Attempts remain charged after wallet rejection, uncertain broadcast or later failure; reservations are not fills, wallet-wide caps or an on-chain authorization boundary.
- Keep execution flag disabled until owner approves and validates the real testnet wallet flow. Never fall back to production log storage from preview. Do not equate transaction repricing, cancellation, receipt confirmation or position reduction with verified keeper execution.

## Telegram preview notifications
- Dedicated bot, preview-only, voluntary private chat pairing by short-lived hashed one-time challenge. No bot secrets or raw chat identifiers in browser responses or logs. Never accept trade/kill commands through Telegram. Worker uses existing ticket authorization and no wallet signing; bot calls stay off without explicit preview configuration.
- Distinguish paper PnL from actual keeper-confirmed PnL; policy stop/resume is a read-only observation, not proof of position closure, cancellation or key revocation. Durable claim before send, never automatically retry an ambiguous Telegram delivery. User can disconnect or change preferences; in-flight delivery cannot be recalled.
- Prefer fewer wallet prompts without granting broader allowance/authorization: passive account/network validation, reuse existing session, no signature for local simulation, skip verified unchanged policy writes. Real wallet transactions still require user approval.

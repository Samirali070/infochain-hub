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

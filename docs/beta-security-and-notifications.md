# Closed beta gates
- Owner-only Arbitrum Sepolia preview; execution stays disabled until explicit approval and a successful owner MetaMask end-to-end test.
- Verify save/reload AI limits, duplicate reservation across tabs/devices, policy stop, quote invalidation, rejected signature, repriced/reverted/unknown receipt, GMX keeper result and actual open SL.
- Audit: current preview avoids legacy production log storage. Implement separate append-only authenticated preview audit ledger after explicit grant approval. A reservation is an attempted budget use, not a confirmed actual trade.
- Authentication: reject malformed/expired login data; timestamp signatures still replayable for five minutes. Add domain-bound single-use nonces, logout/revocation, rate limits and authorization tests before inviting users. Review session key authorization and contract-level policy enforcement; do not claim MetaMask sessions or GMX orders are revoked by policy stop.
- Kill: verify no new permitted agent entry, distinguish policy stop transaction, position reduction, pending orders, partial failure, and inability to cancel/update protocol-disabled types. No automatic live execution and no hidden kill controls.
- Paper: owner creates virtual run, checks actual scheduled checkpoint and trade data; simulated results remain separate from GMX.
- Strix review: scope only authorized preview and source/mocked wallet; no production probes, real trades, or secret access. Resolve findings before wider beta.

# Telegram (future, opt-in)
- Site remains primary terminal. Notifications only: realized PnL after confirmed keeper exit, verified kill state with pending exposure warning, daily portfolio snapshot, and optional new signal. Link back to authenticated workspace; no trade/kill commands, wallet approval, or secret data in chat.
- Use explicit per-wallet opt-in, one-time chat link with revocation, per-event idempotency key and retry/backoff outbox, daily report timezone, rate limits, delivery/error state in site. No raw tokens in client, logs, or messages.
- Confirm data sources and authorization first; obtain owner approval for new preview schema/grants and enable delivery only when bot configuration is supplied securely. No Telegram requests made yet.
- Copy trading excluded. Advanced code editor and tokenomics are separate later milestones; UI polish remains a distinct sprint.

## Telegram V1 preview setup (implemented, transport not activated)
1. Owner creates a dedicated bot via official Telegram @BotFather /newbot. Never paste the token into chat or GitHub.
2. Vercel Preview (review/beta-trading-validation only): INFOCHAIN_TELEGRAM_BOT_USERNAME = public bot username without @. Redeploy that preview, not production.
3. Dedicated infochain-preview Supabase Edge Function Secrets: INFOCHAIN_TELEGRAM_BOT_TOKEN = bot token (secret); INFOCHAIN_TELEGRAM_SITE_URL = the verified InfoChain review preview URL; INFOCHAIN_TELEGRAM_ENABLED = true. No token in Vercel, client, database, or repo. Scheduler remains five minutes; do not share the bot with other polling/webhook services.
4. Connect Sepolia wallet, open Telegram below Portfolio, connect, open bot link and press Start before the 15-minute challenge expires. Refresh; verify linked status and confirmation message. Check daily UTC report, virtual exit and observed policy transition via authorized owner testing. Disconnect in InfoChain to stop future delivery; already dispatched messages cannot be recalled. To globally suspend notifications set Edge flag false. Do not remove existing monitor or paper configuration.
5. Delivery claim is durable, not a read receipt; ambiguous provider failures deliberately do not retry. Outbox retention and retry/reconciliation UI remain beta gates. Real GMX realized PnL and real portfolio reporting require trustworthy keeper/position accounting and authenticated audit storage. Telegram never executes or signs anything.

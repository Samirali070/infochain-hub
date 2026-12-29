# Owner-only preview strategy monitor

The Strategy Lab saves the reviewed compiled rule, original prompt, historical candle depth and draft order settings. Every save is a new, paused strategy. Loading only restores a draft. Background checks never use Gemini, wallet signatures, session keys or execution functions. The inbox records latest completed candle matches only (not trades, backtests, or guaranteed delivery). Missed intervals are not backfilled.

## Activation gate — not yet performed

1. Obtain approval for a **dedicated non-production Supabase project**, not the existing production database. Review and apply `supabase/preview/20261229_strategy_monitor.sql` there once. Inspect grants and RLS: anon/authenticated must have no access to either table or the scan-completion RPC. The service role bypasses RLS, so server wallet filtering is essential. Confirm actual isolation and RPC behavior using synthetic test records before enabling.
2. Configure these branch-scoped Vercel Preview variables (never print or commit values):
   - `INFOCHAIN_STRATEGIES_SUPABASE_URL`: dedicated preview project's HTTPS URL.
   - `INFOCHAIN_STRATEGIES_SUPABASE_SECRET_KEY`: that project's modern server-only Supabase secret key. No legacy key or fallback to production settings.
   - `INFOCHAIN_STRATEGIES_ENABLED=true`: only after verification of the database.
   - Existing preview `OWNER_ADDRESS` and `SESSION_SECRET` (do not reuse production session secret).
3. Redeploy preview; owner logs in, compiles, saves, refreshes, loads and checks draft settings. Confirm unauthorized requests cannot read or change records. The owner-only existing wallet session still requires replay protection before broad access.
4. To test monitoring, generate a unique random 32+ character `INFOCHAIN_MONITOR_SECRET` directly in secure configuration and set `INFOCHAIN_MONITOR_ENABLED=true` on this branch preview only. Redeploy. Enable a saved strategy and use CHECK NOW. Confirm status and possible match event, then rerun and verify no duplicate. Pause and verify no future work. Delete only a paused strategy (deletes its event history).
5. Configure an independently approved scheduler to POST to the stable **preview** deployment's `/api/strategies/monitor` every ~5 minutes, with Authorization: Bearer [monitor secret]. Keep deployment protection enabled; use an authorized scheduler integration if needed. Do not put secret in the URL or disable protection to make the scheduler work. Vercel legacy Cron Jobs run only on production and Hobby permits once per day, so do not add a production cron to this project. See https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs. Verify consecutive runs while browser is closed and confirm results appear when reopened. No scheduler is configured by this change.
6. Only after these tests may this feature be called working in preview. An in-app inbox is included; email, Telegram, mobile push and delivery tracking are future features.

The endpoint is hard-limited to Vercel Preview, owner-only or authenticated scheduler, eight strategies; each strategy checks only the most recent completed bar, claims a five-minute lease and atomically checkpoints plus inserts a match. The database enforces unique wallet/slot and unique strategy/candle; a failed fetch leaves prior checkpoint and retries later. Current rules are BTC/ETH/LINK, four timeframes and up to three AND conditions. No production changes.

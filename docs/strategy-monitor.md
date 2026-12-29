# Owner-only preview strategy monitor

The Strategy Lab saves the reviewed compiled rule, original prompt, historical candle depth and draft order settings. Every save is a new, paused strategy. Loading only restores a draft. Background checks never use Gemini, wallet signatures, session keys or execution functions. The inbox records latest completed candle matches only (not trades, backtests, or guaranteed delivery). Missed intervals are not backfilled.

## Activation gate — storage verified; monitor runtime test pending

1. Completed on the dedicated non-production Supabase project `infochain-preview` (USD 0/month quoted). The migration was applied and `supabase/preview/verify_strategy_monitor.sql` passed against that database. Synthetic changes rolled back; subsequent owner save was verified by aggregate SQL (one paused strategy, zero scan events at sprint start). RLS and client grants are verified at database level; server wallet filtering is still essential because service role bypasses RLS. Advisor INFO for no policies is expected; never grant public/client access just to suppress it.
2. Configure these branch-scoped Vercel Preview variables (never print or commit values). The URL, enable flag and dedicated server key are present on the review branch preview. Do not copy the existing production key:
   - `INFOCHAIN_STRATEGIES_SUPABASE_URL`: dedicated preview project's HTTPS URL.
   - `INFOCHAIN_STRATEGIES_SUPABASE_SECRET_KEY`: that project's modern server-only Supabase secret key. No legacy key or fallback to production settings.
   - `INFOCHAIN_STRATEGIES_ENABLED=true`: only after verification of the database.
   - Existing preview `OWNER_ADDRESS` and `SESSION_SECRET` (do not reuse production session secret).
3. Redeploy preview; owner logs in, compiles, saves, refreshes, loads and checks draft settings. Confirm unauthorized requests cannot read or change records. The owner-only existing wallet session still requires replay protection before broad access.
4. The owner added `INFOCHAIN_MONITOR_SECRET`, and `INFOCHAIN_MONITOR_ENABLED` is set on this branch preview only; deployment was verified READY. Enable a saved strategy and use CHECK NOW. Confirm status and possible match event, then rerun and verify no duplicate. No due work is reported separately from a new evaluation; the next eligible check timestamp is not a guarantee of scheduling. Pause and verify no future work. Delete only a paused strategy (deletes its event history).
5. Configure an independently approved scheduler to POST to the stable **preview** deployment's `/api/strategies/monitor` every ~5 minutes, with Authorization: Bearer [monitor secret]. Keep deployment protection enabled; use an authorized scheduler integration if needed. Do not put secret in the URL or disable protection to make the scheduler work. Vercel legacy Cron Jobs run only on production and Hobby permits once per day, so do not add a production cron to this project. See https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs. Verify consecutive runs while browser is closed and confirm results appear when reopened. No scheduler is configured by this change.
6. Only after these tests may this feature be called working in preview. An in-app inbox is included; email, Telegram, mobile push and delivery tracking are future features.

The endpoint is hard-limited to Vercel Preview, owner-only or authenticated scheduler, eight strategies; each strategy checks only the most recent completed bar, claims a five-minute lease and atomically checkpoints plus inserts a match. The database enforces unique wallet/slot and unique strategy/candle; a failed fetch leaves prior checkpoint and retries later. Current rules are BTC/ETH/LINK, four timeframes and up to five flat AND or OR conditions (legacy saved rules default to AND). No production changes.

## Automatic scheduler design (preview only)
The Supabase Edge worker reuses the same TypeScript monitor as CHECK NOW.
It is pinned to the dedicated preview URL and the Sepolia GMX candle endpoint.
The proposed private scheduler table binds to the sole existing preview owner;
an expiring one-use random ticket authenticates each invocation in addition to
gateway JWT verification. No service-role key travels via pg_net. The Edge
runtime uses its built-in server credential only for the existing REST/RPC
queries. No secrets are added to source. No Gemini, transaction, Vercel
protection change, or production fallback.

Activation received explicit owner approval for new pg_cron/pg_net extensions and
the isolated service-role grants. Applied the preview scheduler SQL, verified grants
and ticket consumption/replay/expiry, deployed the Edge function with JWT
verification enabled (upload its entrypoint and shared TypeScript dependencies
with the same relative paths), then enqueued once using the enabled public legacy
anon JWT. HTTP 200 returned zero due work, no errors and a consumed ticket.
Created the five-minute cron job (active, id 1). Multiple scheduled runs and a
new due candle still require verification. To stop the background worker globally, use
`cron.unschedule('infochain-preview-monitor')`. CHECK NOW stays available as a
manual fallback. An eligible timestamp alone does not establish scheduler health.

The scheduler is independent of the Vercel manual-monitor flag: pause individual
strategies or unschedule the cron job to stop background scanning. The UI states
that the dedicated preview is scheduled, not that every scheduled run succeeded.

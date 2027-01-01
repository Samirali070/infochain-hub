# Delegated execution — testnet design gate

The current preview has a **read-only candidate planner**, not an autonomous execution pilot.
It checks an owner-selected saved strategy, a current recorded monitor match and independent
completed candles, explicit stop-loss, expiry and scope caps, the existing conservative
reservation budget, the Sepolia policy contract, and matching positions/orders. It neither
reserves nor writes anything. The scope is a transient planning input, not a credential,
authorization, remaining-action counter or persisted delegation. A successful candidate still
requires the existing live quote, market minimums, collateral, allowance, trigger validity,
balance and wallet confirmation checks. The monitor remains read-only.

Before implementing a signing executor:

1. Record an owner-driven manual Sepolia entry with linked stop, keeper fill, protective
   order state, and final reduction using real receipts. Investigate any unresolved
   pending/cancelled/frozen/partial failures. Do not enable the AI execution flag until the
   owner explicitly approves and validates the real wallet flow.
2. Determine which GMX Sepolia delegated entry/update/cancel primitives actually exist on
   the deployed contracts; do not assume production/legacy router parity. Verify expiry,
   action-count enforcement, revocation and wallet funding path on Sepolia.
3. Define an enforceable least-privilege scope. A protocol grant allowing orders within an
   action count and time expiry is not a market, size, leverage, slippage or daily budget
   limit. App-side checks alone do not constrain a compromised signer. Require an audited
   enforceable guard or an equally limited funding/authority architecture before delegating.
   The owner must see the exact authority, exposure, allowed actions, duration, and revoke
   flow before any grant. Keep withdrawal/transfer authority excluded.
4. Use a separate isolated execution worker and secure signing environment, never the existing
   read-only Supabase monitor, browser storage, logs, database JSON, or Telegram. No raw
   private keys in app code or database. Keep mainnet excluded.
5. The execution worker must re-read wallet/policy/quote/scope immediately before submission,
   atomically claim and reserve an idempotency key and action budget, track uncertain
   broadcasts without retrying, verify receipt and keeper outcome independently, and
   reconcile actual fill/SL/TP/reduction. Scope expiry, kill switch, revoke and lost
   connectivity block new entries; they must never be treated as proof of close/cancel.
6. Verify revocation on-chain and test wrong wallet/network, expired scope, competing
   jobs, exhausted action budget, price moves, lost RPC, duplicate orders, stale
   callbacks, rejected approval, cancel/freeze and partial execution. Preserve access to
   independent user-controlled close/cancel flows, subject to protocol flags.

This is a future design and security gate; no new signer or contract grant is implemented.

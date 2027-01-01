begin;
create table public.infochain_agent_ledger (
 wallet text not null check(wallet ~ '^0x[0-9a-f]{40}$'),
 signal_key text not null check(signal_key ~ '^(BTC|ETH|LINK):(LONG|SHORT):(15m|1h|4h|1d):[0-9]{13}$'),
 strategy_id uuid not null,
 strategy_name text not null check(char_length(strategy_name) between 1 and 80),
 reserved_at bigint not null check(reserved_at>0),
 intent jsonb not null check(jsonb_typeof(intent)='object'),
 market text not null check(market ~ '^0x[0-9a-f]{40}$'),
 collateral text not null check(collateral ~ '^0x[0-9a-f]{40}$'),
 collateral_decimals integer not null check(collateral_decimals between 2 and 18),
 index_decimals integer not null check(index_decimals between 0 and 30),
 reported_hashes jsonb not null default '[]' check(jsonb_typeof(reported_hashes)='array' and jsonb_array_length(reported_hashes)<=2),
 revision integer not null default 0 check(revision>=0),
 verified_entry text unique check(verified_entry ~ '^0x[0-9a-f]{64}$'),
 verified_exit text unique check(verified_exit ~ '^0x[0-9a-f]{64}$'),
 performance jsonb check(jsonb_typeof(performance)='object'),
 primary key(wallet,signal_key),
 check((performance is null and verified_entry is null and verified_exit is null) or
       (performance is not null and verified_entry is not null and verified_exit is not null and verified_entry<>verified_exit))
);
create index infochain_agent_ledger_wallet_time on public.infochain_agent_ledger(wallet,reserved_at desc);
alter table public.infochain_agent_ledger enable row level security;
revoke all on public.infochain_agent_ledger from public,anon,authenticated,service_role;
grant select,insert,update on public.infochain_agent_ledger to service_role;
commit;

-- Apply ONLY to a dedicated preview database after approval. No production migration.
begin;
create table public.infochain_strategies (
  id uuid primary key default gen_random_uuid(),
  wallet text not null check (wallet ~ '^0x[0-9a-f]{40}$'),
  slot smallint not null check (slot between 1 and 8),
  name text not null check (char_length(name) between 1 and 80),
  prompt text not null check (char_length(prompt) between 1 and 2000),
  proposal jsonb not null,
  settings jsonb not null,
  history_limit int not null check (history_limit in (250,500,1000)),
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  next_check_at timestamptz not null default now(),
  last_checked_candle bigint,
  last_status text not null default 'NOT_CHECKED' check (last_status in ('NOT_CHECKED','MATCH','WAIT','UNAVAILABLE')),
  checked_at timestamptz,
  unique(wallet,slot),
  unique(wallet,id)
);
create table public.infochain_signal_events (
  id uuid primary key default gen_random_uuid(),
  wallet text not null,
  strategy_id uuid not null,
  candle_open bigint not null,
  close_price double precision not null check (close_price > 0),
  created_at timestamptz not null default now(),
  foreign key(wallet,strategy_id) references public.infochain_strategies(wallet,id) on delete cascade,
  unique(strategy_id,candle_open)
);
alter table public.infochain_strategies enable row level security;
alter table public.infochain_signal_events enable row level security;
revoke all on public.infochain_strategies,public.infochain_signal_events from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.infochain_strategies to service_role;
grant select,insert on public.infochain_signal_events to service_role;
-- A checkpoint and its signal event commit together, only if the worker still owns its claim.
create function public.infochain_finish_scan(p_wallet text,p_id uuid,p_claim timestamptz,p_next timestamptz,p_candle bigint,p_status text,p_close double precision)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  update public.infochain_strategies
  set next_check_at=p_next, last_status=p_status, checked_at=now(),
      last_checked_candle=coalesce(p_candle,last_checked_candle)
  where wallet=p_wallet and id=p_id and enabled and next_check_at=p_claim;
  if not found then return false; end if;
  if p_status='MATCH' and p_candle is not null then
    insert into public.infochain_signal_events(wallet,strategy_id,candle_open,close_price)
    values(p_wallet,p_id,p_candle,p_close) on conflict(strategy_id,candle_open) do nothing;
  end if;
  return true;
end;
$$;
revoke all on function public.infochain_finish_scan(text,uuid,timestamptz,timestamptz,bigint,text,double precision) from public,anon,authenticated,service_role;
grant execute on function public.infochain_finish_scan(text,uuid,timestamptz,timestamptz,bigint,text,double precision) to service_role;
commit;

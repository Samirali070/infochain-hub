-- Dedicated preview only; separate wallet-owned virtual state, no live trading grants.
begin;
create table public.infochain_paper_runs (
  id uuid primary key default gen_random_uuid(),
  wallet text not null check(wallet ~ '^0x[0-9a-f]{40}$'),
  slot smallint not null check(slot between 1 and 4),
  name text not null check(char_length(name) between 1 and 80),
  strategy jsonb not null,
  settings jsonb not null,
  history_limit int not null check(history_limit in (250,500,1000)),
  state jsonb not null,
  status text not null default 'RUNNING' check(status in ('RUNNING','DRAINING','STOPPED')),
  data_status text not null default 'WAIT' check(data_status in ('WAIT','OK','UNAVAILABLE')),
  revision int not null default 0 check(revision>=0),
  created_at timestamptz not null default now(),
  checked_at timestamptz,
  next_check_at timestamptz not null default now(),
  unique(wallet,slot)
);
alter table public.infochain_paper_runs enable row level security;
revoke all on public.infochain_paper_runs from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.infochain_paper_runs to service_role;
commit;

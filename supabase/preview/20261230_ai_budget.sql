begin;
create table public.infochain_ai_budget (
 wallet text primary key check(wallet ~ '^0x[0-9a-f]{40}$'),
 limits jsonb not null check(jsonb_typeof(limits)='object'),
 revision integer not null default 0 check(revision>=0),
 day text not null default '' check(day='' or day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
 spent_cents integer not null default 0 check(spent_cents between 0 and 100000000),
 last_attempt bigint not null default 0 check(last_attempt>=0),
 signals jsonb not null default '[]' check(jsonb_typeof(signals)='array' and jsonb_array_length(signals)<=1440)
);
alter table public.infochain_ai_budget enable row level security;
revoke all on public.infochain_ai_budget from public,anon,authenticated,service_role;
grant select,insert,update on public.infochain_ai_budget to service_role;
commit;

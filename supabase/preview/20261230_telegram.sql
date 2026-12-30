begin;
create table public.infochain_telegram_links (
 wallet text primary key check(wallet ~ '^0x[0-9a-f]{40}$'),
 revision integer not null default 0 check(revision>=0),
 challenge_hash text check(challenge_hash ~ '^[0-9a-f]{64}$'),
 issued_at bigint not null default 0 check(issued_at>=0),
 chat_id text unique check(chat_id ~ '^[1-9][0-9]{0,15}$'),
 linked_at bigint not null default 0 check(linked_at>=0),
 daily boolean not null default true,
 trades boolean not null default true,
 kill_alerts boolean not null default true,
 last_killed boolean,
 kill_changed_at bigint not null default 0 check(kill_changed_at>=0),
 last_worker_at bigint not null default 0 check(last_worker_at>=0),
 check(chat_id is null or (challenge_hash is null and linked_at>0))
);
create table public.infochain_telegram_outbox (
 wallet text not null references public.infochain_telegram_links(wallet),
 event_key text not null check(length(event_key) between 1 and 200),
 status text not null default 'claimed' check(status in ('claimed','sent','unconfirmed','skipped')),
 created_at timestamptz not null default now(),
 primary key(wallet,event_key)
);
alter table public.infochain_telegram_links enable row level security;
alter table public.infochain_telegram_outbox enable row level security;
revoke all on public.infochain_telegram_links,public.infochain_telegram_outbox from public,anon,authenticated,service_role;
grant select,insert,update on public.infochain_telegram_links,public.infochain_telegram_outbox to service_role;
commit;

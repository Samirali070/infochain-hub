-- PREVIEW ONLY. Apply after explicit approval of extensions and new grants.
-- No long-lived secret is passed through pg_net. Cron issues a one-use ticket.
begin;
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

create schema infochain_monitor_private;
revoke all on schema infochain_monitor_private from public,anon,authenticated,service_role;
grant usage on schema infochain_monitor_private to service_role;
create table infochain_monitor_private.config (
  singleton boolean primary key default true check(singleton),
  wallet text not null check(wallet ~ '^0x[0-9a-f]{40}$'),
  ticket_hash bytea,
  expiry timestamptz,
  last_queued_at timestamptz,
  last_request_id bigint
);
alter table infochain_monitor_private.config enable row level security;
revoke all on infochain_monitor_private.config from public,anon,authenticated,service_role;
grant select(wallet,ticket_hash,expiry), update(ticket_hash,expiry) on infochain_monitor_private.config to service_role;

-- The existing preview is owner-only; refuse to guess if this invariant fails.
do $$
begin
  if (select count(distinct wallet) from public.infochain_strategies) <> 1 then
    raise exception 'Expected exactly one existing preview strategy owner.';
  end if;
  insert into infochain_monitor_private.config(wallet)
    select distinct wallet from public.infochain_strategies;
end $$;

create function public.infochain_consume_monitor_ticket(p_ticket text)
returns text language plpgsql security invoker set search_path = '' as $$
declare matched_wallet text;
begin
  if p_ticket is null or p_ticket !~ '^[a-f0-9]{64}$' then return null; end if;
  update infochain_monitor_private.config
    set ticket_hash=null, expiry=null
    where ticket_hash=pg_catalog.sha256(pg_catalog.convert_to(p_ticket,'UTF8'))
      and expiry>pg_catalog.clock_timestamp()
    returning wallet into matched_wallet;
  return matched_wallet;
end;
$$;
revoke all on function public.infochain_consume_monitor_ticket(text) from public,anon,authenticated,service_role;
grant execute on function public.infochain_consume_monitor_ticket(text) to service_role;

-- Private cron helper. The argument is a PUBLIC legacy anon JWT, not a secret.
-- New requests invalidate unused previous tickets; consumed tickets cannot replay.
create function infochain_monitor_private.enqueue(p_anon_jwt text)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare ticket text; request_id bigint;
begin
  if p_anon_jwt is null or p_anon_jwt !~ '^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$' then
    raise exception 'Expected a public anon JWT.';
  end if;
  ticket:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  update infochain_monitor_private.config set
    ticket_hash=pg_catalog.sha256(pg_catalog.convert_to(ticket,'UTF8')),
    expiry=clock_timestamp()+interval '2 minutes',
    last_queued_at=clock_timestamp();
  if not found then raise exception 'Preview scheduler owner missing.'; end if;
  request_id:=net.http_post(
    url:='https://kgwfpqqltxfinkwfddil.supabase.co/functions/v1/infochain-preview-monitor',
    headers:=jsonb_build_object('Authorization','Bearer '||p_anon_jwt,'Content-Type','application/json','x-infochain-ticket',ticket),
    body:='{}'::jsonb,
    timeout_milliseconds:=45000
  );
  update infochain_monitor_private.config set last_request_id=request_id;
  return request_id;
end;
$$;
revoke all on function infochain_monitor_private.enqueue(text) from public,anon,authenticated,service_role;
commit;
-- Activate separately: cron.schedule('infochain-preview-monitor','*/5 * * * *',
--   format('select infochain_monitor_private.enqueue(%L)', <public anon JWT>)).
-- Stop: select cron.unschedule('infochain-preview-monitor');

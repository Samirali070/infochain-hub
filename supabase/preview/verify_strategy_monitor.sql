-- Run ONLY against the isolated preview database after the schema migration.
-- Transaction always rolls back; creates no durable synthetic data.
begin;
do $$
declare
  tbl text;
  db_role text;
  permission text;
  f text := 'public.infochain_finish_scan(text,uuid,timestamptz,timestamptz,bigint,text,double precision)';
begin
  foreach tbl in array array['public.infochain_strategies','public.infochain_signal_events'] loop
    if not exists (select 1 from pg_class where oid=tbl::regclass and relrowsecurity) then
      raise exception 'RLS missing for %',tbl;
    end if;
    foreach db_role in array array['anon','authenticated'] loop
      foreach permission in array array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN'] loop
        if has_table_privilege(db_role,tbl,permission) then
          raise exception 'Unexpected % grant on % to %',permission,tbl,db_role;
        end if;
      end loop;
      if has_function_privilege(db_role,f,'EXECUTE') then
        raise exception 'Public-facing role can execute monitor RPC';
      end if;
    end loop;
  end loop;
  if not has_function_privilege('service_role',f,'EXECUTE') or
     (select prosecdef from pg_proc where oid=f::regprocedure) then
    raise exception 'Monitor RPC privileges or invoker mode incorrect';
  end if;
end $$;

set local role service_role;
do $$
declare
  w1 text := '0x'||substr(replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-',''),1,40);
  w2 text := '0x'||substr(replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-',''),1,40);
  s uuid;
  claim timestamptz := now()+interval '5 minutes';
  next_due timestamptz := now()+interval '10 minutes';
  candle bigint := 1730000000000;
begin
  insert into public.infochain_strategies(wallet,slot,name,prompt,proposal,settings,history_limit,next_check_at)
    values(w1,1,'Synthetic verification','Test','{}','{}',250,claim) returning id into s;
  if (select enabled from public.infochain_strategies where id=s) then
    raise exception 'New strategy was not paused';
  end if;
  if public.infochain_finish_scan(w1,s,claim,next_due,candle,'MATCH',100) then
    raise exception 'Paused strategy accepted scan';
  end if;
  update public.infochain_strategies set enabled=true where wallet=w1 and id=s;
  if public.infochain_finish_scan(w2,s,claim,next_due,candle,'MATCH',100) then
    raise exception 'Wrong wallet accepted scan';
  end if;
  if public.infochain_finish_scan(w1,s,claim+interval '1 second',next_due,candle,'MATCH',100) then
    raise exception 'Wrong lease accepted scan';
  end if;
  if not public.infochain_finish_scan(w1,s,claim,next_due,candle,'MATCH',100) then
    raise exception 'Valid scan failed';
  end if;
  if public.infochain_finish_scan(w1,s,claim,next_due,candle,'MATCH',100) then
    raise exception 'Replayed lease accepted';
  end if;
  if not public.infochain_finish_scan(w1,s,next_due,next_due+interval '5 minutes',candle,'MATCH',100) then
    raise exception 'Second valid scan failed';
  end if;
  if (select count(*) from public.infochain_signal_events where strategy_id=s and wallet=w1)<>1 then
    raise exception 'Signal deduplication failed';
  end if;
  if not exists(select 1 from public.infochain_strategies where id=s and wallet=w1 and last_checked_candle=candle and last_status='MATCH') then
    raise exception 'Checkpoint not persisted';
  end if;
  begin
    insert into public.infochain_signal_events(wallet,strategy_id,candle_open,close_price) values(w2,s,candle+1,100);
    raise exception 'Wrong-wallet event accepted';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into public.infochain_strategies(wallet,slot,name,prompt,proposal,settings,history_limit)
      values(w1,1,'Duplicate slot','Test','{}','{}',250);
    raise exception 'Duplicate slot accepted';
  exception when unique_violation then null;
  end;
  delete from public.infochain_strategies where id=s and wallet=w1;
  if exists(select 1 from public.infochain_signal_events where strategy_id=s) then
    raise exception 'Signal cascade failed';
  end if;
end $$;
reset role;
select 'PASS: RLS, client grants, invoker RPC, paused default, wallet, lease, deduplication, checkpoint, FK, slot and cascade' as verification;
rollback;

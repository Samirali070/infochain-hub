-- Run only against the approved preview database after migration. Roll back fixtures.
begin;
do $$
declare
  w1 text := '0x'||repeat('1',40);
  w2 text := '0x'||repeat('2',40);
  a uuid;
  b uuid;
  n integer;
begin
  if not (select relrowsecurity from pg_class where oid='public.infochain_paper_runs'::regclass) then raise exception 'RLS missing'; end if;
  if has_table_privilege('anon','public.infochain_paper_runs','SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('authenticated','public.infochain_paper_runs','SELECT,INSERT,UPDATE,DELETE') then raise exception 'Unexpected client grants'; end if;
  if not has_table_privilege('service_role','public.infochain_paper_runs','SELECT') or not has_table_privilege('service_role','public.infochain_paper_runs','INSERT') or not has_table_privilege('service_role','public.infochain_paper_runs','UPDATE') or not has_table_privilege('service_role','public.infochain_paper_runs','DELETE') then raise exception 'Required server grants missing'; end if;
  insert into public.infochain_paper_runs(wallet,slot,name,strategy,settings,history_limit,state) values(w1,1,'fixture','{}','{}',250,'{}') returning id into a;
  insert into public.infochain_paper_runs(wallet,slot,name,strategy,settings,history_limit,state) values(w2,1,'fixture','{}','{}',250,'{}') returning id into b;
  update public.infochain_paper_runs set revision=1,status='STOPPED' where wallet=w1 and id=a and revision=0 and status='RUNNING';
  get diagnostics n=row_count;if n<>1 then raise exception 'CAS failed'; end if;
  update public.infochain_paper_runs set state='{"unexpected":true}' where wallet=w1 and id=a and revision=0 and status='RUNNING';
  get diagnostics n=row_count;if n<>0 then raise exception 'Stale worker allowed'; end if;
  update public.infochain_paper_runs set status='STOPPED' where wallet=w1 and id=b;
  get diagnostics n=row_count;if n<>0 then raise exception 'Incorrect wallet filter'; end if;
  begin
    insert into public.infochain_paper_runs(wallet,slot,name,strategy,settings,history_limit,state) values(w1,1,'duplicate','{}','{}',250,'{}');
    raise exception 'Duplicate slot allowed';
  exception when unique_violation then null;end;
end $$;
rollback;

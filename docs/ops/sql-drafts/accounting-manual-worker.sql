-- Review only; follows accounting-manual-queue.sql.
begin;
alter table jco_accounting_bridge.manual_commands
 add column attempts integer not null default 0 check(attempts>=0),
 add column next_attempt_at timestamptz not null default now(),
 add column lease_token uuid,
 add column lease_until timestamptz;
create index manual_commands_pending_idx on jco_accounting_bridge.manual_commands(next_attempt_at,created_at) where delivery_status='pending';
create function jco_accounting_bridge.claim_manual()
returns setof jco_accounting_bridge.manual_commands language sql security definer set search_path=pg_catalog as $$
 update jco_accounting_bridge.manual_commands q
 set lease_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '2 minutes',attempts=q.attempts+1
 where q.id=(select id from jco_accounting_bridge.manual_commands
 where delivery_status='pending' and next_attempt_at<=clock_timestamp()
 and (lease_until is null or lease_until<=clock_timestamp())
 order by next_attempt_at,created_at,id limit 1 for update skip locked)
 returning q.*;
$$;
create function jco_accounting_bridge.finish_manual(p_id uuid,p_token uuid,p_result text)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
begin
 if p_result is null or p_result not in ('delivered','retry','review') then raise invalid_parameter_value; end if;
 update jco_accounting_bridge.manual_commands
 set delivery_status=case when p_result='retry' and attempts<8 then 'pending' when p_result='retry' then 'review' else p_result end,
 next_attempt_at=clock_timestamp()+make_interval(secs=>least(3600,30*power(2,least(attempts,7))::integer)),
 lease_token=null,lease_until=null
 where id=p_id and lease_token=p_token and lease_until>clock_timestamp() and delivery_status='pending';
 return found;
end $$;
revoke all on function jco_accounting_bridge.claim_manual() from public,anon,authenticated,service_role;
revoke all on function jco_accounting_bridge.finish_manual(uuid,uuid,text) from public,anon,authenticated,service_role;
commit;

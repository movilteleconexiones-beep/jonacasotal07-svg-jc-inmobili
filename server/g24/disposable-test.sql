-- Disposable empty PostgreSQL only. Abort if an application schema exists.
\set ON_ERROR_STOP on
create schema private;
create role anon;
create role authenticated;
create role service_role;
create table public.payment_orders (
 id uuid primary key default gen_random_uuid(), organization_id uuid default gen_random_uuid(),
 plan_id uuid default gen_random_uuid(), provider_transaction_id text, amount_in_cents bigint,
 currency text default 'COP', approved_at timestamptz default now(), provider text default 'WOMPI',
 environment text default 'sandbox', billing_mode text default 'SAAS_MONTHLY',
 status text default 'APPROVED', fulfillment_status text default 'APPLIED'
);
\ir sandbox.sql
begin;
insert into public.payment_orders(provider_transaction_id,amount_in_cents,environment)
values ('a',14990000,'sandbox'),('b',34772000,'sandbox'),('c',16747000,'production');
do $$
declare r text;
begin
  foreach r in array array['anon','authenticated','service_role'] loop
    if has_function_privilege(r,'private.g24_collect_sandbox()', 'EXECUTE')
      or has_table_privilege(r,'private.g24_sandbox_queue','SELECT,INSERT,UPDATE,DELETE') then
      raise exception 'unexpected access for %', r;
    end if;
  end loop;
  if private.g24_collect_sandbox() <> 2 then raise exception 'count'; end if;
  if private.g24_collect_sandbox() <> 0 then raise exception 'replay'; end if;
  if (select sum(amount_in_cents) from private.g24_sandbox_queue) <> 49762000 then
    raise exception 'historical total';
  end if;
  begin
    update public.payment_orders set amount_in_cents=1 where provider_transaction_id='a';
    perform private.g24_collect_sandbox();
    raise exception 'mutation missed' using errcode='XX000';
  exception when raise_exception then
    if sqlerrm not like 'G24 sandbox payment changed%' then raise; end if;
  end;
  begin
    insert into public.payment_orders(provider_transaction_id,amount_in_cents) values ('a',100);
    perform private.g24_collect_sandbox();
    raise exception 'duplicate missed';
  exception when unique_violation then null;
  end;
end $$;
rollback;

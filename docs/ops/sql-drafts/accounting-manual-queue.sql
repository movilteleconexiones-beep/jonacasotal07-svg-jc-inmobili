-- Review-only draft. Do not deploy before company mapping and worker certification.
begin;
create schema if not exists jco_accounting_bridge;
revoke all on schema jco_accounting_bridge from public,anon,authenticated;
create table jco_accounting_bridge.manual_commands (
 id uuid primary key,
 actor_id uuid not null,
 company_id uuid not null,
 product text not null check(product in ('accounting','integrated')),
 license_status text not null check(license_status in ('active','suspended','revoked')),
 starts_at timestamptz not null,
 ends_at timestamptz,
 reason text not null check(length(btrim(reason)) between 10 and 500),
 created_at timestamptz not null default clock_timestamp(),
 delivery_status text not null default 'pending' check(delivery_status in ('pending','delivered','review')),
 check(ends_at is null or ends_at>starts_at)
);
alter table jco_accounting_bridge.manual_commands enable row level security;
revoke all on jco_accounting_bridge.manual_commands from public,anon,authenticated,service_role;
create function jco_accounting_bridge.enqueue_manual(p_id uuid,p_company uuid,p_product text,p_status text,p_start timestamptz,p_end timestamptz,p_reason text)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare actor uuid:=auth.uid(); prior jco_accounting_bridge.manual_commands%rowtype;
begin
 perform 1 from public.platform_admins where user_id=actor and active for share;
 if not found then raise insufficient_privilege; end if;
 insert into jco_accounting_bridge.manual_commands(id,actor_id,company_id,product,license_status,starts_at,ends_at,reason)
 values(p_id,actor,p_company,p_product,p_status,p_start,p_end,btrim(p_reason)) on conflict(id) do nothing;
 if not found then
 select * into strict prior from jco_accounting_bridge.manual_commands where id=p_id;
 if row(prior.actor_id,prior.company_id,prior.product,prior.license_status,prior.starts_at,prior.ends_at,prior.reason) is distinct from row(actor,p_company,p_product,p_status,p_start,p_end,btrim(p_reason)) then raise exception 'Conflicting authorization replay'; end if;
 end if;
 return p_id;
end $$;
revoke all on function jco_accounting_bridge.enqueue_manual(uuid,uuid,text,text,timestamptz,timestamptz,text) from public,anon,authenticated,service_role;
commit;

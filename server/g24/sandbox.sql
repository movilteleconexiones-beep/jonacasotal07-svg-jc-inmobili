-- G24 | QA only. Install once in a disposable clone, outside the migrations.
-- Run as database owner. No webhook, automatic jobs, public grants or outbound calls.
begin;
create table private.g24_sandbox_queue (
  order_id uuid primary key,
  transaction_id text not null unique check (length(trim(transaction_id)) > 0),
  organization_id uuid not null,
  plan_id uuid not null,
  amount_in_cents bigint not null check (amount_in_cents > 0),
  currency text not null check (currency = 'COP'),
  approved_at timestamptz not null,
  queued_at timestamptz not null default current_timestamp
);
alter table private.g24_sandbox_queue enable row level security;
revoke all on private.g24_sandbox_queue from public, anon, authenticated, service_role;

-- Poll separately after settlement. Only exact order replays may be skipped.
-- Conflicting transaction IDs fail the batch for investigation.
create function private.g24_collect_sandbox() returns bigint
language plpgsql security invoker set search_path = '' as $$
declare added bigint;
begin
  -- collect:start
  insert into private.g24_sandbox_queue
    (order_id, transaction_id, organization_id, plan_id, amount_in_cents, currency, approved_at)
  select id, trim(provider_transaction_id), organization_id, plan_id, amount_in_cents, currency, approved_at
    from public.payment_orders
   where provider = 'WOMPI' and environment = 'sandbox' and billing_mode = 'SAAS_MONTHLY'
     and status = 'APPROVED' and fulfillment_status = 'APPLIED'
     and currency = 'COP' and amount_in_cents > 0 and approved_at is not null
     and length(trim(provider_transaction_id)) > 0
  on conflict (order_id) do nothing;
  -- collect:end
  get diagnostics added = row_count;
  if exists (
    select 1 from private.g24_sandbox_queue q
    left join public.payment_orders p on p.id = q.order_id
    where (p.environment, p.provider, p.billing_mode, p.status, p.fulfillment_status,
           trim(p.provider_transaction_id), p.organization_id, p.plan_id, p.amount_in_cents, p.currency, p.approved_at)
       is distinct from ('sandbox', 'WOMPI', 'SAAS_MONTHLY', 'APPROVED', 'APPLIED',
                         q.transaction_id, q.organization_id, q.plan_id, q.amount_in_cents, q.currency, q.approved_at)
  ) then
    raise exception 'G24 sandbox payment changed; reconcile before continuing';
  end if;
  return added;
end;
$$;
revoke all on function private.g24_collect_sandbox() from public, anon, authenticated, service_role;
commit;

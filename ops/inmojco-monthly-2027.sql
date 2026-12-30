-- Ejecutar en INMOJCO solo después de revisar la configuración fiscal y de cobro.
begin;
do $$
declare basic_price numeric; pro_price numeric;
begin
  if (now() at time zone 'America/Bogota')::date < date '2027-01-01' then
    raise exception 'Tarifas vigentes desde enero de 2027';
  end if;
  select price into strict basic_price from public.plans
   where active and code='BASIC' and billing_cycle='MONTHLY' and currency='COP' for update;
  select price into strict pro_price from public.plans
   where active and code='PRO' and billing_cycle='MONTHLY' and currency='COP' for update;
  if basic_price is distinct from 167470 or pro_price is null or pro_price not in (347720,397720) then
    raise exception 'Verificar precios vigentes antes de continuar';
  end if;
  if pro_price=347720 then
    update public.plans set price=397720
     where active and code='PRO' and billing_cycle='MONTHLY' and currency='COP' and price=347720;
    if not found then raise exception 'No se actualizó PRO'; end if;
  end if;
end $$;
commit;

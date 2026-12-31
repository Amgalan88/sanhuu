-- Жилийн төлбөр. 60_isolation.sql-ийн A, B өрх үлдсэн байна.
reset role;
create temp table iso_hh as
select case user_id when 'a1111111-1111-4111-8111-111111111111' then 'A' else 'B' end as who, household_id as hid
from public.household_members
where user_id in ('a1111111-1111-4111-8111-111111111111', 'b2222222-2222-4222-8222-222222222222');
grant select on iso_hh to authenticated;
do $off$
begin
  if not (select private.household_active(hid) from iso_hh where who = 'A') then raise exception 'billing off must not lock anyone'; end if;
end
$off$;

-- Хэрэглэгч өөртөө эрх нээж, төлбөр асааж чадахгүй
set role authenticated;
select set_config('request.jwt.claim.sub', 'a1111111-1111-4111-8111-111111111111', false);
do $deny$
declare
  q text;
begin
  foreach q in array array[
    'insert into public.household_subscriptions (household_id, paid_until) values (private.current_household_id(), now() + interval ''9 years'')',
    'update public.household_subscriptions set paid_until = now() + interval ''9 years''',
    'select count(*) from public.payments',
    'select public.billing_confirm(gen_random_uuid(), 9999)',
    'select public.billing_start()',
    'select public.billing_stop()',
    'select * from private.billing_settings'
  ] loop
    begin
      execute q;
      raise exception 'a member could run: %', q;
    exception when insufficient_privilege then null;
    end;
  end loop;
end
$deny$;
reset role;

-- Асаахад байсан өрх 30 хоногтой, ажиллаж байна
select public.billing_start();
select public.billing_start(); -- хоёр дахь удаа хугацаа сунгахгүй
set role authenticated;
do $grace$
declare
  st jsonb := public.billing_status();
begin
  if not (st->>'enabled')::boolean or not (st->>'active')::boolean or (st->>'price')::int <> 9999 then raise exception 'bad status %', st; end if;
  if (st->>'paid_until')::timestamptz not between now() + interval '29 days' and now() + interval '31 days' then raise exception 'grace is not 30 days: %', st; end if;
  if (select count(*) from public.household_subscriptions) <> 1 then raise exception 'A sees the subscription of B'; end if;
  insert into public.expenses (amount, category, note, created_by) values (10, 'food', 'grace', auth.uid());
end
$grace$;
reset role;

-- Дууссан: уншина. Бичихгүй, засахгүй. B-д нөлөөгүй.
update public.household_subscriptions set paid_until = now() - interval '1 day' where household_id = (select hid from iso_hh where who = 'A');
set role authenticated;
do $expired$
declare
  q text;
begin
  if (public.billing_status()->>'active')::boolean then raise exception 'expired household is active'; end if;
  if (select count(*) from public.expenses) = 0 then raise exception 'expired household cannot read'; end if;
  foreach q in array array[
    'insert into public.expenses (amount, category, note, created_by) values (10, ''food'', ''x'', auth.uid())',
    'insert into public.incomes (amount, source, note, created_by) values (10, ''other'', ''x'', auth.uid())',
    'update public.expenses set deleted = true'
  ] loop
    begin
      execute q;
      raise exception 'expired household could write: %', q;
    exception when sqlstate 'P0402' then null;
    end;
  end loop;
end
$expired$;
select set_config('request.jwt.claim.sub', 'b2222222-2222-4222-8222-222222222222', false);
insert into public.expenses (amount, category, note, created_by) values (10, 'food', 'b-ok', auth.uid());
reset role;

-- Төлбөр: туршилт эрх нээхгүй, жинхэнэ нь яг нэг жил, давтагдсан мэдэгдэл дахин нэмэхгүй
insert into public.payments (id, household_id, amount, live, checkout_id, url)
select 'c0000000-0000-4000-8000-000000000001'::uuid, hid, 9999, false, 1, 'https://byl.mn/h/checkout/1/x' from iso_hh where who = 'A'
union all
select 'c0000000-0000-4000-8000-000000000002'::uuid, hid, 9999, true, 2, 'https://byl.mn/h/checkout/2/x' from iso_hh where who = 'A';
set role service_role;
select set_config('request.jwt.claim.sub', '', false);
select public.billing_confirm('c0000000-0000-4000-8000-000000000001', 100);
reset role;
do $test_mode$
begin
  if private.household_active((select hid from iso_hh where who = 'A')) then raise exception 'a 100₮ test payment opened access'; end if;
end
$test_mode$;
set role service_role;
select public.billing_confirm('c0000000-0000-4000-8000-000000000002', 9999);
select public.billing_confirm('c0000000-0000-4000-8000-000000000002', 9999);
reset role;
do $paid$
declare
  u timestamptz := (select paid_until from public.household_subscriptions where household_id = (select hid from iso_hh where who = 'A'));
begin
  if u not between now() + interval '364 days' and now() + interval '367 days' then raise exception 'one payment must give one year, got %', u; end if;
end
$paid$;

-- Шинэ өрх төлөхөөс нааш бичихгүй, гэхдээ өрх үүснэ. Өрх устсан ч төлбөрийн түүх үлдэнэ.
insert into auth.users (id, email) values ('c3333333-3333-4333-8333-333333333333', 'c@example.com');
set role authenticated;
select set_config('request.jwt.claim.sub', 'c3333333-3333-4333-8333-333333333333', false);
select public.create_household('Өрх C', 'В', '🙂');
do $fresh$
begin
  if (public.billing_status()->>'active')::boolean or public.billing_status()->>'paid_until' is not null then raise exception 'a new household must pay first'; end if;
  begin
    insert into public.incomes (amount, source, note, created_by) values (10, 'other', 'x', auth.uid());
    raise exception 'an unpaid household could write';
  exception when sqlstate 'P0402' then null;
  end;
end
$fresh$;
reset role;
select public.billing_stop();
do $stop$
begin
  if exists (select 1 from public.households h where not private.household_active(h.id)) then raise exception 'billing_stop must unlock everyone'; end if;
end
$stop$;

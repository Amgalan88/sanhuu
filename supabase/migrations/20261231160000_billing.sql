-- ============================================================
-- НООРОГ: төлбөрийг Byl.mn руу шилжүүлж байгаа тул хүснэгт өөрчлөгдөнө. Supabase дээр ХАРААХАН БҮҮ АЖИЛЛУУЛ.
-- Жилийн төлбөр: нэг өрх 1 жил 9,999₮ (QPay). Урилгаар нэгдсэн гишүүн нэмж төлөхгүй.
--
-- Энэ миграци дангаараа юу ч ХААХГҮЙ: төлбөр унтраалттай (enabled = false) үүснэ.
-- QPay түлхүүр, функц бэлэн болсны дараа эзэн SQL Editor дээр нэг удаа:
--     select public.billing_start();      -- төлбөр авч эхэлнэ
--     select public.billing_stop();       -- буцааж унтраана (хэн ч түгжигдэхгүй)
-- billing_start хийх үед байсан өрх бүр 30 хоногийн хугацаатай үлдэнэ
-- (Үйлчилгээний нөхцөлд «30 хоногийн өмнө мэдэгдэнэ» гэсэн амлалт).
--
-- Хугацаа дууссан өрх: унших, татах, устгах боломжтой. Шинээр бичих, засах боломжгүй.
-- Дахин ажиллуулж болно. Одоо байгаа мөр, дүн өөрчлөгдөхгүй.
-- ============================================================

create table if not exists private.billing_settings (
  id      boolean primary key default true check (id),
  enabled boolean not null default false,
  price   integer not null default 9999 check (price between 100 and 10000000)
);
insert into private.billing_settings (id) values (true) on conflict (id) do nothing;
revoke all on table private.billing_settings from public, anon, authenticated;

create table if not exists public.household_subscriptions (
  household_id uuid primary key references public.households(id) on delete cascade,
  paid_until   timestamptz not null,
  updated_at   timestamptz not null default now()
);
comment on table public.household_subscriptions is
  'Өрхийн эрх хүртэл. Хөтөчөөс бичигдэхгүй — зөвхөн billing_confirm (service_role) сунгана.';

alter table public.household_subscriptions enable row level security;
drop policy if exists household_subscriptions_select on public.household_subscriptions;
create policy household_subscriptions_select on public.household_subscriptions
  for select to authenticated
  using (household_id = (select private.current_household_id()));
revoke all on table public.household_subscriptions from anon, authenticated;
grant select on table public.household_subscriptions to authenticated;
grant all on table public.household_subscriptions to service_role;

-- Нэхэмжлэл бүр. Өрх, хэрэглэгч устсан ч төлбөрийн түүх үлдэнэ.
create table if not exists public.payments (
  id           uuid primary key,
  household_id uuid references public.households(id) on delete set null,
  user_id      uuid references auth.users(id) on delete set null,
  amount       integer not null check (amount > 0),
  status       text not null default 'pending' check (status in ('pending', 'paid')),
  invoice_id   text not null unique,
  invoice      jsonb not null default '{}'::jsonb,
  paid_amount  numeric,
  created_at   timestamptz not null default now(),
  checked_at   timestamptz,
  paid_at      timestamptz
);
comment on table public.payments is 'QPay нэхэмжлэл. Зөвхөн service_role (qpay функц) харж, бичнэ.';
create index if not exists payments_household_idx on public.payments (household_id, created_at desc);
create index if not exists payments_user_idx on public.payments (user_id);
alter table public.payments enable row level security;
revoke all on table public.payments from anon, authenticated;
grant all on table public.payments to service_role;

-- ---------- Эрх ----------
create or replace function private.household_active(hid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not coalesce((select s.enabled from private.billing_settings s), false)
    or exists (
      select 1 from public.household_subscriptions b
      where b.household_id = hid and b.paid_until > now()
    );
$$;
revoke all on function private.household_active(uuid) from public, anon, authenticated;

create or replace function private.require_active_household()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- auth.uid() хоосон = сервер, миграци. Хэрэглэгчийн бичилтийг л шалгана.
  if auth.uid() is not null and not private.household_active(private.current_household_id()) then
    raise exception 'Жилийн эрхийн хугацаа дууссан байна. Бусад хэсгээс сунгана уу.' using errcode = 'P0402';
  end if;
  return new;
end;
$$;
revoke all on function private.require_active_household() from public, anon, authenticated;

do $trg$
declare
  t text;
begin
  foreach t in array array['incomes', 'expenses', 'transfers', 'income_types', 'household_items', 'achievements', 'messages']
  loop
    execute format('drop trigger if exists require_active_household on public.%I', t);
    execute format('create trigger require_active_household before insert or update on public.%I
      for each row execute function private.require_active_household()', t);
  end loop;
end
$trg$;

-- ---------- Аппын уншдаг хоёр функц ----------
-- Нэвтрэхээс өмнө үнийг харуулна. Нууц мэдээлэл байхгүй.
create or replace function public.billing_info()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('enabled', s.enabled, 'price', s.price) from private.billing_settings s;
$$;
revoke all on function public.billing_info() from public;
grant execute on function public.billing_info() to anon, authenticated, service_role;

create or replace function public.billing_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'enabled', s.enabled,
    'price', s.price,
    'paid_until', b.paid_until,
    'active', private.household_active(h.hid)
  )
  from private.billing_settings s
  cross join (select private.current_household_id() as hid) h
  left join public.household_subscriptions b on b.household_id = h.hid;
$$;
revoke all on function public.billing_status() from public, anon;
grant execute on function public.billing_status() to authenticated;

-- ---------- Төлбөр баталгаажуулах (зөвхөн qpay функц) ----------
-- Нэг нэхэмжлэл хэдэн ч удаа баталгаажсан ганц жил л нэмнэ.
create or replace function public.billing_confirm(p_payment_id uuid, p_amount numeric)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  pay public.payments;
  until timestamptz;
begin
  select * into pay from public.payments where id = p_payment_id for update;
  if not found then
    raise exception 'payment not found';
  end if;
  if pay.status <> 'paid' then
    if p_amount is null or p_amount < pay.amount then
      raise exception 'paid amount is less than the invoice';
    end if;
    update public.payments
      set status = 'paid', paid_at = now(), paid_amount = p_amount
      where id = pay.id;
    if pay.household_id is not null then
      insert into public.household_subscriptions as b (household_id, paid_until)
      values (pay.household_id, now() + interval '1 year')
      on conflict (household_id) do update
        set paid_until = greatest(b.paid_until, now()) + interval '1 year', updated_at = now();
    end if;
  end if;
  select b.paid_until into until from public.household_subscriptions b where b.household_id = pay.household_id;
  return jsonb_build_object('paid', true, 'paid_until', until);
end;
$$;
revoke all on function public.billing_confirm(uuid, numeric) from public, anon, authenticated;
grant execute on function public.billing_confirm(uuid, numeric) to service_role;

-- ---------- Асаах, унтраах (зөвхөн эзэн, SQL Editor) ----------
create or replace function public.billing_start(p_grace_days integer default 30)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer := 0;
begin
  if p_grace_days is null or p_grace_days < 0 then
    raise exception 'p_grace_days must be 0 or more';
  end if;
  if (select s.enabled from private.billing_settings s) then
    return 'Төлбөр аль хэдийн асаалттай байна';
  end if;
  insert into public.household_subscriptions (household_id, paid_until)
  select h.id, now() + make_interval(days => p_grace_days) from public.households h
  on conflict (household_id) do nothing;
  get diagnostics n = row_count;
  update private.billing_settings set enabled = true;
  return format('Төлбөр аслаа. %s өрх %s хоногийн хугацаатай', n, p_grace_days);
end;
$$;
revoke all on function public.billing_start(integer) from public, anon, authenticated, service_role;

create or replace function public.billing_stop()
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  update private.billing_settings set enabled = false;
  return 'Төлбөр унтарлаа';
end;
$$;
revoke all on function public.billing_stop() from public, anon, authenticated, service_role;

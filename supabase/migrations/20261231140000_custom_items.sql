-- ============================================================
-- Өрх өөрөө данс, зарлагын төрөл, орлогын төрөл нэмнэ (нэр, icon).
-- household_items: kind = 'account' (данс) эсвэл 'category' (зарлагын төрөл).
-- Орлогын шинэ төрөл нь одоо байгаа income_types хүснэгтэд орно.
-- Нэмсэн зүйлийн түлхүүр c_ + 8 тэмдэгт. Устгадаггүй, нууна (archived) — хуучин гүйлгээ нэрээ алдахгүй.
-- Одоо байгаа мөр, дүн өөрчлөгдөхгүй. Дахин ажиллуулж болно.
-- ============================================================

create table if not exists public.household_items (
  household_id uuid not null references public.households(id) on delete cascade,
  kind       text not null check (kind in ('account', 'category')),
  key        text not null check (key ~ '^c_[a-z0-9]{8}$'),
  name       text not null check (char_length(btrim(name)) between 1 and 40),
  emoji      text not null check (char_length(emoji) between 1 and 16),
  archived   boolean not null default false,
  created_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (household_id, key)
);

comment on table public.household_items is
  'Өрхийн өөрөө нэмсэн данс, зарлагын төрөл. Мөр устгахгүй, archived болгож нууна.';

drop trigger if exists household_items_household_id on public.household_items;
create trigger household_items_household_id
  before insert or update on public.household_items
  for each row execute function private.assign_household_id();

alter table public.household_items enable row level security;

drop policy if exists household_items_select on public.household_items;
create policy household_items_select on public.household_items
  for select to authenticated
  using (household_id = (select private.current_household_id()));

drop policy if exists household_items_insert on public.household_items;
create policy household_items_insert on public.household_items
  for insert to authenticated
  with check (
    household_id = (select private.current_household_id())
    and updated_by = (select auth.uid())
  );

drop policy if exists household_items_update on public.household_items;
create policy household_items_update on public.household_items
  for update to authenticated
  using (household_id = (select private.current_household_id()))
  with check (
    household_id = (select private.current_household_id())
    and updated_by = (select auth.uid())
  );

-- Түлхүүр, төрөл солигдохгүй; мөр устгагдахгүй.
revoke all on table public.household_items from anon, authenticated;
grant select on table public.household_items to authenticated;
grant insert (household_id, kind, key, name, emoji, archived, updated_by, updated_at)
  on table public.household_items to authenticated;
grant update (name, emoji, archived, updated_by, updated_at)
  on table public.household_items to authenticated;

-- Орлогын төрлийг нуух, нэмсэн дарааллаар харуулах
alter table public.income_types
  add column if not exists archived boolean not null default false,
  add column if not exists created_at timestamptz not null default now();

-- Зөвшөөрөгдсөн түлхүүрүүд: анхных + өрхийн нэмсэн (c_…)
do $chk$
declare
  spec record;
  con record;
begin
  for spec in
    select * from (values
      ('expenses',     'category', $q$category in ('food','housing','transport','health','kids','comm','other') or category ~ '^c_[a-z0-9]{8}$'$q$),
      ('expenses',     'account',  $q$account in ('household','savings','travel','goal','risk') or account ~ '^c_[a-z0-9]{8}$'$q$),
      ('transfers',    'account',  $q$account in ('household','savings','travel','goal','risk') or account ~ '^c_[a-z0-9]{8}$'$q$),
      ('incomes',      'source',   $q$source in ('salary','bonus','side','other') or source ~ '^c_[a-z0-9]{8}$'$q$),
      ('income_types', 'key',      $q$key in ('salary','bonus','side','other') or key ~ '^c_[a-z0-9]{8}$'$q$)
    ) as t(tbl, col, expr)
  loop
    -- Зөвхөн энэ ганц баганын CHECK
    for con in
      select c.conname
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attname = spec.col
      where c.conrelid = format('public.%I', spec.tbl)::regclass
        and c.contype = 'c'
        and c.conkey = array[a.attnum]
    loop
      execute format('alter table public.%I drop constraint %I', spec.tbl, con.conname);
    end loop;
    execute format('alter table public.%I add constraint %I check (%s)',
      spec.tbl, spec.tbl || '_' || spec.col || '_check', spec.expr);
  end loop;
end
$chk$;

-- Нөгөө хүний утсанд шууд шинэчлэгдэнэ
do $pub$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter table public.household_items replica identity full;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'household_items'
    ) then
      alter publication supabase_realtime add table public.household_items;
    end if;
  end if;
end
$pub$;

-- Өрхийн мэдээллийг түгжих. Дүн, төрөл, тайлбар, чат, түүх, амжилтын бичвэр `enc` баганад шифртэй хадгалагдана.
-- Түлхүүр энд байхгүй: household_keys доторх утга Vercel дээрх DATA_KEY-гүйгээр тайлагдахгүй.
-- Энэ миграци байгаа мөрийг өөрчлөхгүй. Дахин ажиллуулж болно.

create table if not exists public.household_keys (
  household_id uuid primary key references public.households(id) on delete cascade,
  wrapped      text not null check (wrapped like 'v1.%'),
  created_at   timestamptz not null default now()
);
comment on table public.household_keys is 'Өрхийн түлхүүр, DATA_KEY-ээр боогдсон. Зөвхөн service_role (Vercel дээрх /api/key). Мөр устгавал тухайн өрхийн мэдээлэл буцаж ирэхгүй.';
alter table public.household_keys enable row level security;
revoke all on table public.household_keys from public, anon, authenticated;
grant select, insert on table public.household_keys to service_role;

alter table public.incomes      add column if not exists enc text;
alter table public.expenses     add column if not exists enc text;
alter table public.transfers    add column if not exists enc text;
alter table public.messages     add column if not exists enc text;
alter table public.audit_log    add column if not exists enc text;
alter table public.achievements add column if not exists enc text;

alter table public.incomes
  alter column amount drop not null, alter column source drop not null, alter column note drop not null, alter column alloc drop not null;
alter table public.expenses
  alter column amount drop not null, alter column category drop not null, alter column account drop not null, alter column note drop not null;
alter table public.transfers    alter column amount drop not null;
alter table public.messages     alter column body drop not null;
alter table public.audit_log    alter column text drop not null;
alter table public.achievements
  alter column title drop not null, alter column emoji drop not null, alter column note drop not null;

-- Мөр бүр нэг л хэлбэртэй: эсвэл энгийн, эсвэл түгжсэн. Хоёулаа, эсвэл аль нь ч биш байж болохгүй.
alter table public.incomes drop constraint if exists incomes_sealed_check;
alter table public.incomes add constraint incomes_sealed_check check (
  (enc is null and amount is not null and source is not null)
  or (enc is not null and amount is null and source is null and note is null and alloc is null));
alter table public.expenses drop constraint if exists expenses_sealed_check;
alter table public.expenses add constraint expenses_sealed_check check (
  (enc is null and amount is not null and category is not null and account is not null)
  or (enc is not null and amount is null and category is null and account is null and note is null));
alter table public.transfers drop constraint if exists transfers_sealed_check;
alter table public.transfers add constraint transfers_sealed_check check ((enc is null) <> (amount is null));
alter table public.messages drop constraint if exists messages_sealed_check;
alter table public.messages add constraint messages_sealed_check check ((enc is null) <> (body is null));
alter table public.audit_log drop constraint if exists audit_log_sealed_check;
alter table public.audit_log add constraint audit_log_sealed_check check ((enc is null) <> (text is null));
alter table public.achievements drop constraint if exists achievements_sealed_check;
alter table public.achievements add constraint achievements_sealed_check check (
  (enc is null and title is not null)
  or (enc is not null and title is null and emoji is null and note is null));

do $c$
declare
  t text;
begin
  foreach t in array array['incomes', 'expenses', 'transfers', 'messages', 'audit_log', 'achievements']
  loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_enc_check');
    execute format('alter table public.%I add constraint %I check (enc is null or (enc like ''v1.%%'' and char_length(enc) <= 40000))', t, t || '_enc_check');
  end loop;
end
$c$;

-- Хуучин мөрийг түгжих: /api/key шифрлэж өгнө, энд нэг дор солино.
create or replace function public.seal_rows(p_table text, p_household uuid, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  cols text[];
  n integer;
begin
  cols := case p_table
    when 'incomes' then array['amount', 'source', 'note', 'alloc']
    when 'expenses' then array['amount', 'category', 'account', 'note']
    when 'transfers' then array['amount']
    when 'messages' then array['body']
    when 'audit_log' then array['text']
    when 'achievements' then array['title', 'emoji', 'note']
  end;
  if cols is null then
    raise exception 'unknown table' using errcode = '22023';
  end if;
  execute format(
    'update public.%I t set enc = r.enc, %s from jsonb_to_recordset($1) as r(id uuid, enc text)
      where t.id = r.id and t.household_id = $2 and t.enc is null and r.enc is not null',
    p_table, (select string_agg(format('%I = null', c), ', ') from unnest(cols) c)
  ) using p_rows, p_household;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function public.seal_rows(text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.seal_rows(text, uuid, jsonb) to service_role;
